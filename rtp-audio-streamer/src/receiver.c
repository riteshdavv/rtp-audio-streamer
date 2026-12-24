#define _POSIX_C_SOURCE 200809L

#include "jitter.h"
#include "rtp.h"
#include "stats.h"
#include "time_util.h"
#include "wav.h"

#include <arpa/inet.h>
#include <errno.h>
#include <netinet/in.h>
#include <poll.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#define IDLE_TIMEOUT_MS 2000
#define RECV_BUF_SIZE 2048

typedef struct {
    uint16_t port;
    const char *out_path;
    uint32_t delay_ms;
    uint32_t stats_interval;
} receiver_opts_t;

static void print_usage(const char *prog) {
    fprintf(stderr,
            "Usage: %s --port <port> --out <out.wav> [--delay-ms N] [--stats-interval N]\n",
            prog);
}

static int parse_u32(const char *s, uint32_t *out) {
    if (s == NULL || *s == '\0') {
        return -1;
    }
    char *end = NULL;
    errno = 0;
    unsigned long v = strtoul(s, &end, 10);
    if (errno != 0 || end == s || *end != '\0' || v > UINT32_MAX) {
        return -1;
    }
    *out = (uint32_t)v;
    return 0;
}

static int parse_args(int argc, char **argv, receiver_opts_t *opts) {
    memset(opts, 0, sizeof(*opts));
    opts->delay_ms = 80;
    opts->stats_interval = 1;

    bool has_port = false;
    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--port") == 0 && i + 1 < argc) {
            uint32_t p = 0;
            if (parse_u32(argv[++i], &p) != 0 || p == 0 || p > UINT16_MAX) {
                fprintf(stderr, "Invalid --port value (must be 1..65535)\n");
                return -1;
            }
            opts->port = (uint16_t)p;
            has_port = true;
        } else if (strcmp(argv[i], "--out") == 0 && i + 1 < argc) {
            opts->out_path = argv[++i];
        } else if (strcmp(argv[i], "--delay-ms") == 0 && i + 1 < argc) {
            if (parse_u32(argv[++i], &opts->delay_ms) != 0) {
                fprintf(stderr, "Invalid --delay-ms value\n");
                return -1;
            }
        } else if (strcmp(argv[i], "--stats-interval") == 0 && i + 1 < argc) {
            if (parse_u32(argv[++i], &opts->stats_interval) != 0) {
                fprintf(stderr, "Invalid --stats-interval value\n");
                return -1;
            }
        } else {
            print_usage(argv[0]);
            return -1;
        }
    }

    if (!has_port || opts->out_path == NULL) {
        print_usage(argv[0]);
        return -1;
    }
    return 0;
}

static int bind_udp_port(uint16_t port) {
    int sock = socket(AF_INET, SOCK_DGRAM, 0);
    if (sock < 0) {
        perror("socket");
        return -1;
    }

    int optval = 1;
    if (setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, &optval, sizeof(optval)) < 0) {
        perror("setsockopt(SO_REUSEADDR)");
        close(sock);
        return -1;
    }

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons(port);

    if (bind(sock, (const struct sockaddr *)&addr, sizeof(addr)) < 0) {
        perror("bind");
        close(sock);
        return -1;
    }

    return sock;
}

static void print_stats_line(const char *prefix, const stats_snapshot_t *snap) {
    printf("%s: expected=%lld received=%llu lost=%lld loss_frac=%.4f "
           "jitter_ms=%.3f late=%llu dup=%llu reordered=%llu concealed=%llu "
           "malformed=%llu overflow=%llu\n",
           prefix,
           (long long)snap->expected,
           (unsigned long long)snap->received,
           (long long)snap->cumulative_lost,
           snap->interval_loss_fraction,
           snap->jitter_ms,
           (unsigned long long)snap->late,
           (unsigned long long)snap->duplicates,
           (unsigned long long)snap->reordered,
           (unsigned long long)snap->concealed,
           (unsigned long long)snap->malformed,
           (unsigned long long)snap->overflow);
}

int main(int argc, char **argv) {
    receiver_opts_t opts;
    if (parse_args(argc, argv, &opts) != 0) {
        return 1;
    }

    int sock = bind_udp_port(opts.port);
    if (sock < 0) {
        return 1;
    }

    wav_writer_t wav;
    if (wav_writer_open(&wav, opts.out_path) != 0) {
        close(sock);
        return 1;
    }

    rtp_seq_tracker_t seq_tracker;
    rtp_seq_tracker_init(&seq_tracker);

    stats_t stats;
    stats_init(&stats);

    jitter_buffer_t jb;
    jb_init(&jb);

    struct timespec start_time;
    if (time_now_monotonic(&start_time) != 0) {
        perror("clock_gettime");
        wav_writer_close(&wav);
        close(sock);
        return 1;
    }

    struct timespec last_pkt_time = start_time;
    struct timespec next_tick = start_time;
    struct timespec next_stats = start_time;
    if (opts.stats_interval > 0U) {
        timespec_add_ms(&next_stats, (int64_t)opts.stats_interval * 1000);
    }

    bool started = false;
    bool done = false;
    int exit_code = 0;

    uint8_t buf[RECV_BUF_SIZE];
    int16_t pcm[RTP_FRAME_SAMPLES];

    while (!done) {
        struct timespec now;
        if (time_now_monotonic(&now) != 0) {
            perror("clock_gettime");
            exit_code = 1;
            break;
        }

        int timeout_ms = IDLE_TIMEOUT_MS;
        if (started) {
            int64_t idle_rem = IDLE_TIMEOUT_MS - timespec_diff_ms(&now, &last_pkt_time);
            if (idle_rem <= 0) {
                break;
            }
            int64_t tick_rem = timespec_diff_ms(&next_tick, &now);
            if (tick_rem < 0) {
                tick_rem = 0;
            }
            int64_t min_rem = tick_rem < idle_rem ? tick_rem : idle_rem;
            timeout_ms = (int)min_rem;
        } else {
            int64_t idle_rem = IDLE_TIMEOUT_MS - timespec_diff_ms(&now, &start_time);
            if (idle_rem <= 0) {
                break;
            }
            timeout_ms = (int)idle_rem;
        }

        struct pollfd pfd = {
            .fd = sock,
            .events = POLLIN,
            .revents = 0,
        };

        int prc = poll(&pfd, 1, timeout_ms);
        if (prc < 0) {
            if (errno == EINTR) {
                continue;
            }
            perror("poll");
            exit_code = 1;
            break;
        }

        if (time_now_monotonic(&now) != 0) {
            perror("clock_gettime");
            exit_code = 1;
            break;
        }

        if (prc > 0 && (pfd.revents & POLLIN) != 0) {
            ssize_t n = recvfrom(sock, buf, sizeof(buf), 0, NULL, NULL);
            if (n < 0) {
                if (errno == EINTR) {
                    continue;
                }
                perror("recvfrom");
                exit_code = 1;
                break;
            }

            rtp_header_t hdr;
            if (rtp_validate_packet(buf, (size_t)n, &hdr) != 0) {
                stats.malformed++;
            } else {
                size_t payload_bytes = (size_t)n - RTP_HEADER_SIZE;
                size_t num_samples = payload_bytes / 2U;
                if (num_samples > RTP_FRAME_SAMPLES) {
                    stats.malformed++;
                } else {
                    int64_t ext_seq = 0;
                    if (rtp_seq_tracker_update(&seq_tracker, hdr.seq, &ext_seq) != 0) {
                        stats.bad_seq = seq_tracker.bad_seq;
                    } else {
                        double arrival_sec = timespec_diff_sec(&now, &start_time);
                        stats_on_packet(&stats, ext_seq, hdr.timestamp, arrival_sec);
                        if (!jb.started_playout && ext_seq < stats.base_seq) {
                            stats.base_seq = ext_seq;
                        }
                        last_pkt_time = now;

                        if (!started) {
                            started = true;
                            next_tick = now;
                            timespec_add_ms(&next_tick, (int64_t)opts.delay_ms);
                        }

                        rtp_be_to_pcm(buf + RTP_HEADER_SIZE, pcm, num_samples);
                        jb_insert_result_t res = jb_insert(&jb, ext_seq, hdr.timestamp,
                                                           hdr.marker, pcm, num_samples);
                        if (res == JB_LATE) {
                            stats.late++;
                        } else if (res == JB_DUPLICATE) {
                            stats.duplicates++;
                        } else if (res == JB_OVERFLOW) {
                            stats.overflow++;
                        }
                    }
                }
            }
        }

        if (started) {
            /* Drain all playout ticks due by 'now'. */
            while (!done && timespec_diff_ms(&now, &next_tick) >= 0) {
                int16_t out_pcm[RTP_FRAME_SAMPLES];
                size_t out_count = 0;
                uint8_t out_marker = 0;
                bool concealed = false;

                if (!jb_pop(&jb, out_pcm, &out_count, &out_marker, &concealed)) {
                    break;
                }
                if (concealed) {
                    stats.concealed++;
                }
                if (wav_writer_write_samples(&wav, out_pcm, out_count) != 0) {
                    fprintf(stderr, "Failed writing WAV samples\n");
                    exit_code = 1;
                    done = true;
                    break;
                }
                if (out_marker != 0U) {
                    done = true;
                    break;
                }
                timespec_add_ms(&next_tick, RTP_FRAME_MS);
            }

            if (!done && opts.stats_interval > 0U &&
                timespec_diff_ms(&now, &next_stats) >= 0) {
                stats_snapshot_t snap;
                stats_snapshot_interval(&stats, &snap);
                print_stats_line("stats", &snap);
                timespec_add_ms(&next_stats, (int64_t)opts.stats_interval * 1000);
            }

            if (!done && timespec_diff_ms(&now, &last_pkt_time) >= IDLE_TIMEOUT_MS) {
                done = true;
            }
        }
    }

    if (wav_writer_close(&wav) != 0) {
        fprintf(stderr, "Failed closing WAV writer\n");
        exit_code = 1;
    }
    close(sock);

    stats_snapshot_t final_snap;
    stats_snapshot_interval(&stats, &final_snap);
    print_stats_line("receiver summary", &final_snap);

    return exit_code;
}
