#ifndef STATS_H
#define STATS_H

#include <stdbool.h>
#include <stdint.h>

typedef struct {
    bool initialized;
    int64_t base_seq;
    int64_t max_ext_seq;
    uint64_t received;

    int64_t expected_prior;
    uint64_t received_prior;

    bool has_prev_arrival;
    double prev_arrival_ts_units;
    uint32_t prev_rtp_ts;
    double jitter; /* In RTP timestamp units (1/8000 s) */

    uint64_t late;
    uint64_t duplicates;
    uint64_t reordered;
    uint64_t concealed;
    uint64_t malformed;
    uint64_t overflow;
    uint64_t bad_seq;
} stats_t;

typedef struct {
    int64_t expected;
    uint64_t received;
    int64_t cumulative_lost;
    double interval_loss_fraction;
    double jitter_ms;
    uint64_t late;
    uint64_t duplicates;
    uint64_t reordered;
    uint64_t concealed;
    uint64_t malformed;
    uint64_t overflow;
} stats_snapshot_t;

/* Initialize all statistics counters to zero. */
void stats_init(stats_t *s);

/*
 * Record a valid incoming RTP packet (in order of arrival).
 * arrival_sec is the monotonic arrival timestamp in seconds.
 */
void stats_on_packet(stats_t *s, int64_t ext_seq, uint32_t rtp_ts, double arrival_sec);

/* Return expected packet count (max_ext_seq - base_seq + 1), or 0 if uninitialized. */
int64_t stats_expected(const stats_t *s);

/* Return cumulative lost packets (expected - received; negative if duplicates exceed loss). */
int64_t stats_cumulative_lost(const stats_t *s);

/* Return interarrival jitter in milliseconds. */
double stats_jitter_ms(const stats_t *s);

/*
 * Compute a snapshot including interval loss fraction since the last snapshot,
 * and advance expected_prior / received_prior.
 */
void stats_snapshot_interval(stats_t *s, stats_snapshot_t *out);

#endif /* STATS_H */
