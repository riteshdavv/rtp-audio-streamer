#ifndef TIME_UTIL_H
#define TIME_UTIL_H

#include <stdint.h>
#include <time.h>

/* Read CLOCK_MONOTONIC into ts. Returns 0 on success, -1 on error. */
int time_now_monotonic(struct timespec *ts);

/* Add ms milliseconds to ts. */
void timespec_add_ms(struct timespec *ts, int64_t ms);

/* Return (a - b) in milliseconds (can be negative). */
int64_t timespec_diff_ms(const struct timespec *a, const struct timespec *b);

/* Return (a - b) in seconds as double. */
double timespec_diff_sec(const struct timespec *a, const struct timespec *b);

/*
 * Sleep until the absolute CLOCK_MONOTONIC deadline.
 * Uses clock_nanosleep(TIMER_ABSTIME) on Linux and a CLOCK_MONOTONIC loop on macOS.
 * Handles EINTR. Returns 0 on success, -1 on error.
 */
int sleep_until(const struct timespec *deadline);

#endif /* TIME_UTIL_H */
