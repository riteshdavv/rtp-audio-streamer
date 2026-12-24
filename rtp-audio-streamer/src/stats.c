#include "stats.h"
#include "rtp.h"

#include <math.h>
#include <string.h>

void stats_init(stats_t *s) {
    if (s == NULL) {
        return;
    }
    memset(s, 0, sizeof(*s));
}

void stats_on_packet(stats_t *s, int64_t ext_seq, uint32_t rtp_ts, double arrival_sec) {
    if (s == NULL) {
        return;
    }

    if (!s->initialized) {
        s->initialized = true;
        s->base_seq = ext_seq;
        s->max_ext_seq = ext_seq;
        s->expected_prior = 0;
        s->received_prior = 0;
    } else {
        if (ext_seq < s->max_ext_seq) {
            s->reordered++;
        } else if (ext_seq > s->max_ext_seq) {
            s->max_ext_seq = ext_seq;
        }
    }

    s->received++;

    /* RFC 3550 Section 6.4.1 / A.8 interarrival jitter in RTP timestamp units. */
    double r_now = arrival_sec * (double)RTP_SAMPLE_RATE;
    if (!s->has_prev_arrival) {
        s->has_prev_arrival = true;
        s->prev_arrival_ts_units = r_now;
        s->prev_rtp_ts = rtp_ts;
    } else {
        double d_r = r_now - s->prev_arrival_ts_units;
        double d_s = (double)rtp_ts_diff(rtp_ts, s->prev_rtp_ts);
        double d = fabs(d_r - d_s);
        s->jitter += (d - s->jitter) / 16.0;
        s->prev_arrival_ts_units = r_now;
        s->prev_rtp_ts = rtp_ts;
    }
}

int64_t stats_expected(const stats_t *s) {
    if (s == NULL || !s->initialized) {
        return 0;
    }
    return s->max_ext_seq - s->base_seq + 1;
}

int64_t stats_cumulative_lost(const stats_t *s) {
    if (s == NULL || !s->initialized) {
        return 0;
    }
    return stats_expected(s) - (int64_t)s->received;
}

double stats_jitter_ms(const stats_t *s) {
    if (s == NULL) {
        return 0.0;
    }
    return (s->jitter / (double)RTP_SAMPLE_RATE) * 1000.0;
}

void stats_snapshot_interval(stats_t *s, stats_snapshot_t *out) {
    if (s == NULL || out == NULL) {
        return;
    }
    int64_t expected = stats_expected(s);
    int64_t received = (int64_t)s->received;
    int64_t expected_interval = expected - s->expected_prior;
    int64_t received_interval = received - (int64_t)s->received_prior;
    int64_t lost_interval = expected_interval - received_interval;

    double frac = 0.0;
    if (expected_interval > 0 && lost_interval > 0) {
        frac = (double)lost_interval / (double)expected_interval;
    }

    s->expected_prior = expected;
    s->received_prior = s->received;

    out->expected = expected;
    out->received = s->received;
    out->cumulative_lost = expected - received;
    out->interval_loss_fraction = frac;
    out->jitter_ms = stats_jitter_ms(s);
    out->late = s->late;
    out->duplicates = s->duplicates;
    out->reordered = s->reordered;
    out->concealed = s->concealed;
    out->malformed = s->malformed;
    out->overflow = s->overflow;
}
