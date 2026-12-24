#define _POSIX_C_SOURCE 200809L

#include "time_util.h"

#include <errno.h>

#define NS_PER_SEC 1000000000L
#define NS_PER_MS 1000000L

int time_now_monotonic(struct timespec *ts) {
    if (ts == NULL) {
        return -1;
    }
    return clock_gettime(CLOCK_MONOTONIC, ts);
}

void timespec_add_ms(struct timespec *ts, int64_t ms) {
    if (ts == NULL) {
        return;
    }
    int64_t total_ns = (int64_t)ts->tv_nsec + ms * NS_PER_MS;
    int64_t carry_sec = total_ns / NS_PER_SEC;
    int64_t rem_ns = total_ns % NS_PER_SEC;
    if (rem_ns < 0) {
        rem_ns += NS_PER_SEC;
        carry_sec -= 1;
    }
    ts->tv_sec += (time_t)carry_sec;
    ts->tv_nsec = (long)rem_ns;
}

int64_t timespec_diff_ms(const struct timespec *a, const struct timespec *b) {
    int64_t sec = (int64_t)(a->tv_sec - b->tv_sec);
    int64_t nsec = (int64_t)(a->tv_nsec - b->tv_nsec);
    return sec * 1000 + nsec / NS_PER_MS;
}

double timespec_diff_sec(const struct timespec *a, const struct timespec *b) {
    double sec = (double)(a->tv_sec - b->tv_sec);
    double nsec = (double)(a->tv_nsec - b->tv_nsec) / 1e9;
    return sec + nsec;
}

int sleep_until(const struct timespec *deadline) {
    if (deadline == NULL) {
        return -1;
    }

#ifdef __linux__
    int rc;
    do {
        rc = clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, deadline, NULL);
    } while (rc == EINTR);
    if (rc != 0) {
        errno = rc;
        return -1;
    }
    return 0;
#else
    /* macOS lacks clock_nanosleep; loop against CLOCK_MONOTONIC to hit the absolute deadline. */
    for (;;) {
        struct timespec now;
        if (clock_gettime(CLOCK_MONOTONIC, &now) != 0) {
            return -1;
        }
        long sec_diff = (long)(deadline->tv_sec - now.tv_sec);
        long nsec_diff = deadline->tv_nsec - now.tv_nsec;
        if (nsec_diff < 0) {
            sec_diff -= 1;
            nsec_diff += NS_PER_SEC;
        }
        if (sec_diff < 0 || (sec_diff == 0 && nsec_diff == 0)) {
            return 0;
        }
        struct timespec req;
        req.tv_sec = (time_t)sec_diff;
        req.tv_nsec = nsec_diff;
        if (nanosleep(&req, NULL) != 0) {
            if (errno == EINTR) {
                continue;
            }
            return -1;
        }
    }
#endif
}
