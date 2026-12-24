#include "rtp.h"
#include "stats.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

static void test_jitter_constant_transit(void) {
    stats_t s;
    stats_init(&s);

    for (int i = 0; i < 50; i++) {
        stats_on_packet(&s, i, (uint32_t)(i * 160), i * 0.020);
    }
    assert(fabs(s.jitter) < 1e-9);
    assert(fabs(stats_jitter_ms(&s)) < 1e-9);
}

static void test_jitter_alternating_10ms(void) {
    stats_t s;
    stats_init(&s);

    /*
     * Even packets arrive on schedule (i * 20 ms);
     * odd packets arrive +10 ms late (i * 20 ms + 10 ms).
     * |D| = 80 timestamp units (10 ms at 8000 Hz) on every step.
     */
    for (int i = 0; i < 200; i++) {
        double arrival = i * 0.020 + ((i % 2 == 1) ? 0.010 : 0.0);
        stats_on_packet(&s, i, (uint32_t)(i * 160), arrival);
    }

    assert(fabs(s.jitter - 80.0) < 0.01);
    assert(fabs(stats_jitter_ms(&s) - 10.0) < 0.002);
}

static void test_jitter_single_outlier(void) {
    stats_t s;
    stats_init(&s);

    stats_on_packet(&s, 0, 0, 0.000);
    stats_on_packet(&s, 1, 160, 0.020);
    assert(fabs(s.jitter) < 1e-9);

    /* Packet 2 arrives 16 ms late -> D = 128 units -> J moves by 128/16 = 8.0 units (1.0 ms). */
    stats_on_packet(&s, 2, 320, 0.056);
    assert(fabs(s.jitter - 8.0) < 1e-9);
    assert(fabs(stats_jitter_ms(&s) - 1.0) < 1e-9);
}

static void test_loss_and_duplicates_and_wrap(void) {
    /* 0, 1, 2, 4, 5 -> expected 6, received 5, lost 1 */
    stats_t s;
    stats_init(&s);
    const int64_t seqs[] = {0, 1, 2, 4, 5};
    for (size_t i = 0; i < 5; i++) {
        stats_on_packet(&s, seqs[i], (uint32_t)(seqs[i] * 160), i * 0.020);
    }
    assert(stats_expected(&s) == 6);
    assert(s.received == 5);
    assert(stats_cumulative_lost(&s) == 1);

    stats_snapshot_t snap;
    stats_snapshot_interval(&s, &snap);
    assert(fabs(snap.interval_loss_fraction - (1.0 / 6.0)) < 1e-9);

    /* Feed a duplicate -> received 6, lost 0 */
    stats_on_packet(&s, 2, 320, 0.100);
    assert(s.received == 6);
    assert(stats_cumulative_lost(&s) == 0);
    assert(s.reordered == 1);

    /* Feed another duplicate -> cumulative_lost becomes -1, interval fraction clamps to 0 */
    stats_on_packet(&s, 2, 320, 0.120);
    stats_snapshot_interval(&s, &snap);
    assert(snap.cumulative_lost == -1);
    assert(fabs(snap.interval_loss_fraction) < 1e-9);

    /* Wrap: 65534, 65535, 0, 1 -> expected 4 */
    rtp_seq_tracker_t tracker;
    rtp_seq_tracker_init(&tracker);
    stats_t sw;
    stats_init(&sw);
    const uint16_t wrap_seqs[] = {65534, 65535, 0, 1};
    for (size_t i = 0; i < 4; i++) {
        int64_t ext = 0;
        assert(rtp_seq_tracker_update(&tracker, wrap_seqs[i], &ext) == 0);
        stats_on_packet(&sw, ext, (uint32_t)(i * 160), i * 0.020);
    }
    assert(stats_expected(&sw) == 4);
    assert(sw.received == 4);
    assert(stats_cumulative_lost(&sw) == 0);
}

int main(void) {
    test_jitter_constant_transit();
    test_jitter_alternating_10ms();
    test_jitter_single_outlier();
    test_loss_and_duplicates_and_wrap();
    printf("test_stats: all tests passed\n");
    return 0;
}
