#include "jitter.h"

#include <string.h>

static size_t slot_index(int64_t ext_seq) {
    /* Bitmask works for non-negative and negative int64_t in two's complement. */
    return (size_t)((uint64_t)ext_seq & (JITTER_BUF_SLOTS - 1U));
}

void jb_init(jitter_buffer_t *jb) {
    if (jb == NULL) {
        return;
    }
    memset(jb, 0, sizeof(*jb));
}

jb_insert_result_t jb_insert(jitter_buffer_t *jb,
                             int64_t ext_seq,
                             uint32_t timestamp,
                             uint8_t marker,
                             const int16_t *samples,
                             size_t num_samples) {
    if (jb == NULL || samples == NULL || num_samples > RTP_FRAME_SAMPLES) {
        return JB_INVALID;
    }

    if (!jb->initialized) {
        jb->initialized = true;
        jb->started_playout = false;
        jb->next_play_seq = ext_seq;
        jb->max_buffered_seq = ext_seq;
    }

    if (ext_seq < jb->next_play_seq) {
        /* Before the first playout tick, allow earlier reordered packets to shift the start seq back. */
        if (!jb->started_playout && (jb->max_buffered_seq - ext_seq) < JITTER_BUF_SLOTS) {
            jb->next_play_seq = ext_seq;
        } else {
            return JB_LATE;
        }
    }

    if (ext_seq >= jb->next_play_seq + JITTER_BUF_SLOTS) {
        return JB_OVERFLOW;
    }

    if (ext_seq > jb->max_buffered_seq) {
        jb->max_buffered_seq = ext_seq;
    }

    size_t idx = slot_index(ext_seq);
    jb_slot_t *slot = &jb->slots[idx];

    if (slot->valid && slot->ext_seq == ext_seq) {
        return JB_DUPLICATE;
    }

    slot->valid = true;
    slot->ext_seq = ext_seq;
    slot->timestamp = timestamp;
    slot->marker = marker;
    slot->num_samples = num_samples;
    if (num_samples > 0U) {
        memcpy(slot->samples, samples, num_samples * sizeof(int16_t));
    }

    return JB_OK;
}

bool jb_pop(jitter_buffer_t *jb,
            int16_t *out_samples,
            size_t *out_count,
            uint8_t *out_marker,
            bool *was_concealed) {
    if (jb == NULL || !jb->initialized || out_samples == NULL ||
        out_count == NULL || out_marker == NULL || was_concealed == NULL) {
        return false;
    }

    jb->started_playout = true;
    size_t idx = slot_index(jb->next_play_seq);
    jb_slot_t *slot = &jb->slots[idx];

    if (slot->valid && slot->ext_seq == jb->next_play_seq) {
        *out_count = slot->num_samples;
        *out_marker = slot->marker;
        *was_concealed = false;
        if (slot->num_samples > 0U) {
            memcpy(out_samples, slot->samples, slot->num_samples * sizeof(int16_t));
        }
        slot->valid = false;
    } else {
        memset(out_samples, 0, RTP_FRAME_SAMPLES * sizeof(int16_t));
        *out_count = RTP_FRAME_SAMPLES;
        *out_marker = 0;
        *was_concealed = true;
    }

    jb->next_play_seq++;
    return true;
}
