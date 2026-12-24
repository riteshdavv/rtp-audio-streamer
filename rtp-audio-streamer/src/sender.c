#define _POSIX_C_SOURCE 200809L

#include "rtp.h"
#include "time_util.h"
#include "wav.h"

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <unistd.h>

typedef struct {
    const char *file_path;
    const char *dest_str;
    bool has_ssrc;
    uint32_t ssrc;
    bool has_start_seq;
    uint16_t start_seq;
    bool has_start_ts;
    uint32_t start_ts;
} sender_opts_t;

static void print_usage(const char *prog) {
    fprintf(stderr,
            "Usage: %s --file <in.wav> --dest <ip:port> [--ssrc N] [--start-seq N] [--start-ts N]\n",
            prog);
}

static uint32_t random_u32(void) {
    uint32_t val = 0;
    int fd = open("/dev/urandom", O_RDONLY);
    if (fd >= 0) {
        ssize_t n = read(fd, &val, sizeof(val));
        close(fd);
        if (n == (ssize_t)sizeof(val)) {
            return val;
        }
    }
    struct timespec ts;
    if (time_now_monotonic(&ts) == 0) {
        return (uint32_t)(ts.tv_nsec ^ ((uint32_t)getpid() << 16));
    }
    return 0x12345678U;
}

static int parse_u32(const char *s, uint32_t *out) {
    if (s == NULL || *s == '\0') {
        return -1;
    }
    char *end = NULL;
    errno = 0;
    unsigned long v = strtoul(s, &end, 0);
    if (errno != 0 || end == s || *end != '\0' || v > UINT32_MAX) {
        return -1;
    }
    *out = (uint32_t)v;
    return 0;
}

static int parse_args(int argc, char **argv, sender_opts_t *opts) {
    memset(opts, 0, sizeof(*opts));
    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--file") == 0 && i + 1 < argc) {
            opts->file_path = argv[++i];
        } else if (strcmp(argv[i], "--dest") == 0 && i + 1 < argc) {
            opts->dest_str = argv[++i];
        } else if (strcmp(argv[i], "--ssrc") == 0 && i + 1 < argc) {
            if (parse_u32(argv[++i], &opts->ssrc) != 0) {
                fprintf(stderr, "Invalid --ssrc value\n");
                return -1;
            }
            opts->has_ssrc = true;
        } else if (strcmp(argv[i], "--start-seq") == 0 && i + 1 < argc) {
            uint32_t seq32 = 0;
            if (parse_u32(argv[++i], &seq32) != 0 || seq32 > UINT16_MAX) {
                fprintf(stderr, "Invalid --start-seq value (must be 0..65535)\n");
                return -1;
            }
            opts->start_seq = (uint16_t)seq32;
            opts->has_start_seq = true;
        } else if (strcmp(argv[i], "--start-ts") == 0 && i + 1 < argc) {
            if (parse_u32(argv[++i], &opts->start_ts) != 0) {
                fprintf(stderr, "Invalid --start-ts value\n");
                return -1;
            }
            opts->has_start_ts = true;
        } else {
            print_usage(argv[0]);
            return -1;
        }
    }

    if (opts->file_path == NULL || opts->dest_str == NULL) {
        print_usage(argv[0]);
        return -1;
    }
    return 0;
}

static int connect_udp_dest(const char *dest_str, struct sockaddr_storage *addr, socklen_t *addr_len) {
    const char *colon = strrchr(dest_str, ':');
    if (colon == NULL || colon == dest_str || *(colon + 1) == '\0') {
        fprintf(stderr, "Invalid --dest '%s' (expected host:port)\n", dest_str);
        return -1;
    }

    size_t host_len = (size_t)(colon - dest_str);
    if (host_len >= 256U) {
        fprintf(stderr, "Host name too long\n");
        return -1;
    }
    char host[256];
    memcpy(host, dest_str, host_len);
    host[host_len] = '\0';
    const char *port = colon + 1;

    struct addrinfo hints;
    memset(&hints, 0, sizeof(hints));
    hints.ai_family = AF_INET;
    hints.ai_socktype = SOCK_DGRAM;

    struct addrinfo *res = NULL;
    int gai_err = getaddrinfo(host, port, &hints, &res);
    if (gai_err != 0 || res == NULL) {
        fprintf(stderr, "getaddrinfo(%s:%s): %s\n", host, port, gai_strerror(gai_err));
        return -1;
    }

    int sock = socket(res->ai_family, res->ai_socktype, res->ai_protocol);
    if (sock < 0) {
        perror("socket");
        freeaddrinfo(res);
        return -1;
    }

    memcpy(addr, res->ai_addr, res->ai_addrlen);
    *addr_len = res->ai_addrlen;
    freeaddrinfo(res);
    return sock;
}

static int send_all_dgram(int sock, const uint8_t *buf, size_t len,
                          const struct sockaddr *addr, socklen_t addr_len) {
    for (;;) {
        ssize_t sent = sendto(sock, buf, len, 0, addr, addr_len);
        if (sent < 0) {
            if (errno == EINTR) {
                continue;
            }
            perror("sendto");
            return -1;
        }
        if ((size_t)sent != len) {
            fprintf(stderr, "sendto: short datagram (%zd of %zu bytes)\n", sent, len);
            return -1;
        }
        return 0;
    }
}

int main(int argc, char **argv) {
    sender_opts_t opts;
    if (parse_args(argc, argv, &opts) != 0) {
        return 1;
    }

    wav_reader_t wav;
    if (wav_reader_open(&wav, opts.file_path) != 0) {
        return 1;
    }

    struct sockaddr_storage dest_addr;
    socklen_t dest_len = 0;
    int sock = connect_udp_dest(opts.dest_str, &dest_addr, &dest_len);
    if (sock < 0) {
        wav_reader_close(&wav);
        return 1;
    }

    uint32_t ssrc = opts.has_ssrc ? opts.ssrc : random_u32();
    uint16_t seq = opts.has_start_seq ? opts.start_seq : (uint16_t)(random_u32() & 0xFFFFU);
    uint32_t ts = opts.has_start_ts ? opts.start_ts : random_u32();

    struct timespec start_time;
    struct timespec next_deadline;
    if (time_now_monotonic(&start_time) != 0) {
        perror("clock_gettime");
        close(sock);
        wav_reader_close(&wav);
        return 1;
    }
    next_deadline = start_time;

    int16_t pcm[RTP_FRAME_SAMPLES];
    uint8_t pkt[RTP_MAX_PACKET_SIZE];
    uint64_t packets_sent = 0;
    uint64_t bytes_sent = 0;
    bool first_packet = true;
    int exit_code = 0;

    for (;;) {
        int n = wav_reader_read_samples(&wav, pcm, RTP_FRAME_SAMPLES);
        if (n < 0) {
            fprintf(stderr, "Error reading WAV samples\n");
            exit_code = 1;
            break;
        }
        if (n == 0) {
            break;
        }

        /* Pad final partial frame with zeros. */
        if (n < RTP_FRAME_SAMPLES) {
            memset(&pcm[n], 0, (size_t)(RTP_FRAME_SAMPLES - n) * sizeof(int16_t));
        }

        if (!first_packet) {
            timespec_add_ms(&next_deadline, RTP_FRAME_MS);
            if (sleep_until(&next_deadline) != 0) {
                perror("sleep_until");
                exit_code = 1;
                break;
            }
        }
        first_packet = false;

        bool is_last = (wav.bytes_remaining == 0U);
        rtp_header_t hdr = {
            .version = RTP_VERSION,
            .padding = 0,
            .extension = 0,
            .csrc_count = 0,
            .marker = is_last ? 1U : 0U,
            .payload_type = RTP_PAYLOAD_TYPE_L16,
            .seq = seq,
            .timestamp = ts,
            .ssrc = ssrc,
        };

        if (rtp_pack_header(pkt, sizeof(pkt), &hdr) != RTP_HEADER_SIZE) {
            fprintf(stderr, "rtp_pack_header failed\n");
            exit_code = 1;
            break;
        }
        rtp_pcm_to_be(pcm, pkt + RTP_HEADER_SIZE, RTP_FRAME_SAMPLES);

        if (send_all_dgram(sock, pkt, RTP_MAX_PACKET_SIZE,
                           (const struct sockaddr *)&dest_addr, dest_len) != 0) {
            exit_code = 1;
            break;
        }

        packets_sent++;
        bytes_sent += RTP_MAX_PACKET_SIZE;
        seq++;
        ts = rtp_ts_advance(ts, RTP_FRAME_SAMPLES);

        if (is_last) {
            break;
        }
    }

    struct timespec end_time;
    double elapsed_sec = 0.0;
    if (time_now_monotonic(&end_time) == 0) {
        elapsed_sec = timespec_diff_sec(&end_time, &start_time);
    }

    printf("sender: packets=%llu bytes=%llu duration=%.3fs ssrc=0x%08x\n",
           (unsigned long long)packets_sent,
           (unsigned long long)bytes_sent,
           elapsed_sec,
           ssrc);

    close(sock);
    wav_reader_close(&wav);
    return exit_code;
}
