#ifndef JITTER_H
#define JITTER_H

#include "rtp.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define JITTER_BUF_SLOTS 256

typedef enum {
    JB_OK = 0,
    JB_LATE,
    JB_DUPLICATE,
    JB_OVERFLOW,
    JB_INVALID
} jb_insert_result_t;

typedef struct {
    bool valid;
    int64_t ext_seq;
    uint32_t timestamp;
    uint8_t marker;
    size_t num_samples;
    int16_t samples[RTP_FRAME_SAMPLES];
} jb_slot_t;

typedef struct {
    bool initialized;
    bool started_playout;
    int64_t next_play_seq;
    int64_t max_buffered_seq;
    jb_slot_t slots[JITTER_BUF_SLOTS];
} jitter_buffer_t;

/* Initialize/reset the jitter buffer. */
void jb_init(jitter_buffer_t *jb);

/*
 * Insert a decoded audio frame into the jitter buffer.
 * Sets next_play_seq to ext_seq on the first inserted packet.
 */
jb_insert_result_t jb_insert(jitter_buffer_t *jb,
                             int64_t ext_seq,
                             uint32_t timestamp,
                             uint8_t marker,
                             const int16_t *samples,
                             size_t num_samples);

/*
 * Pop the next frame due at next_play_seq and advance next_play_seq.
 * If present, copies samples into out_samples, sets *out_count, *out_marker, *was_concealed = false,
 * and returns true.
 * If absent, fills out_samples with RTP_FRAME_SAMPLES zeros, sets *out_count = RTP_FRAME_SAMPLES,
 * *out_marker = 0, *was_concealed = true, and returns true.
 * Returns false only if jb is NULL, uninitialized, or out_samples is NULL.
 */
bool jb_pop(jitter_buffer_t *jb,
            int16_t *out_samples,
            size_t *out_count,
            uint8_t *out_marker,
            bool *was_concealed);

#endif /* JITTER_H */
