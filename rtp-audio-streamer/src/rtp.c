#include "rtp.h"

int rtp_pack_header(uint8_t *buf, size_t buf_len, const rtp_header_t *hdr) {
    if (buf == NULL || hdr == NULL || buf_len < RTP_HEADER_SIZE) {
        return -1;
    }

    /* Pack byte by byte in network byte order (big-endian) to avoid struct padding/bitfield UB. */
    buf[0] = (uint8_t)(((hdr->version & 0x03U) << 6) |
                       ((hdr->padding & 0x01U) << 5) |
                       ((hdr->extension & 0x01U) << 4) |
                       (hdr->csrc_count & 0x0FU));
    buf[1] = (uint8_t)(((hdr->marker & 0x01U) << 7) |
                       (hdr->payload_type & 0x7FU));

    buf[2] = (uint8_t)((hdr->seq >> 8) & 0xFFU);
    buf[3] = (uint8_t)(hdr->seq & 0xFFU);

    buf[4] = (uint8_t)((hdr->timestamp >> 24) & 0xFFU);
    buf[5] = (uint8_t)((hdr->timestamp >> 16) & 0xFFU);
    buf[6] = (uint8_t)((hdr->timestamp >> 8) & 0xFFU);
    buf[7] = (uint8_t)(hdr->timestamp & 0xFFU);

    buf[8] = (uint8_t)((hdr->ssrc >> 24) & 0xFFU);
    buf[9] = (uint8_t)((hdr->ssrc >> 16) & 0xFFU);
    buf[10] = (uint8_t)((hdr->ssrc >> 8) & 0xFFU);
    buf[11] = (uint8_t)(hdr->ssrc & 0xFFU);

    return RTP_HEADER_SIZE;
}

int rtp_parse_header(const uint8_t *buf, size_t buf_len, rtp_header_t *hdr) {
    if (buf == NULL || hdr == NULL || buf_len < RTP_HEADER_SIZE) {
        return -1;
    }

    uint8_t version = (uint8_t)((buf[0] >> 6) & 0x03U);
    if (version != RTP_VERSION) {
        return -1;
    }

    hdr->version = version;
    hdr->padding = (uint8_t)((buf[0] >> 5) & 0x01U);
    hdr->extension = (uint8_t)((buf[0] >> 4) & 0x01U);
    hdr->csrc_count = (uint8_t)(buf[0] & 0x0FU);
    hdr->marker = (uint8_t)((buf[1] >> 7) & 0x01U);
    hdr->payload_type = (uint8_t)(buf[1] & 0x7FU);

    hdr->seq = (uint16_t)(((uint16_t)buf[2] << 8) | (uint16_t)buf[3]);

    hdr->timestamp = ((uint32_t)buf[4] << 24) |
                     ((uint32_t)buf[5] << 16) |
                     ((uint32_t)buf[6] << 8) |
                     (uint32_t)buf[7];

    hdr->ssrc = ((uint32_t)buf[8] << 24) |
                ((uint32_t)buf[9] << 16) |
                ((uint32_t)buf[10] << 8) |
                (uint32_t)buf[11];

    return 0;
}

int rtp_validate_packet(const uint8_t *buf, size_t buf_len, rtp_header_t *hdr) {
    if (rtp_parse_header(buf, buf_len, hdr) != 0) {
        return -1;
    }
    if (hdr->payload_type != RTP_PAYLOAD_TYPE_L16) {
        return -1;
    }
    /* L16 samples are 16-bit (2 bytes each), so payload byte length must be even. */
    size_t payload_len = buf_len - RTP_HEADER_SIZE;
    if ((payload_len % 2U) != 0U) {
        return -1;
    }
    return 0;
}

void rtp_seq_tracker_init(rtp_seq_tracker_t *tracker) {
    if (tracker == NULL) {
        return;
    }
    tracker->initialized = false;
    tracker->max_seq = 0;
    tracker->ext_max = 0;
    tracker->bad_seq = 0;
}

int rtp_seq_tracker_update(rtp_seq_tracker_t *tracker, uint16_t seq, int64_t *ext_out) {
    if (tracker == NULL || ext_out == NULL) {
        return -1;
    }

    if (!tracker->initialized) {
        tracker->initialized = true;
        tracker->max_seq = seq;
        tracker->ext_max = (int64_t)seq;
        *ext_out = tracker->ext_max;
        return 0;
    }

    /* Signed 16-bit delta handles 65535 -> 0 wrap and cross-boundary reordering. */
    int16_t delta = (int16_t)(seq - tracker->max_seq);
    if (delta > RTP_MAX_DROPOUT || delta < -RTP_MAX_MISORDER) {
        tracker->bad_seq++;
        return -1;
    }

    int64_t ext = tracker->ext_max + (int64_t)delta;
    if (delta > 0) {
        tracker->max_seq = seq;
        tracker->ext_max = ext;
    }
    *ext_out = ext;
    return 0;
}

int32_t rtp_ts_diff(uint32_t a, uint32_t b) {
    return (int32_t)(a - b);
}

uint32_t rtp_ts_advance(uint32_t ts, uint32_t samples) {
    return ts + samples;
}

void rtp_pcm_to_be(const int16_t *in, uint8_t *out, size_t num_samples) {
    if (in == NULL || out == NULL) {
        return;
    }
    /* RFC 3551 L16 is big-endian; WAV PCM is little-endian. */
    for (size_t i = 0; i < num_samples; i++) {
        uint16_t u = (uint16_t)in[i];
        out[2U * i] = (uint8_t)((u >> 8) & 0xFFU);
        out[2U * i + 1U] = (uint8_t)(u & 0xFFU);
    }
}

void rtp_be_to_pcm(const uint8_t *in, int16_t *out, size_t num_samples) {
    if (in == NULL || out == NULL) {
        return;
    }
    for (size_t i = 0; i < num_samples; i++) {
        uint16_t u = (uint16_t)(((uint16_t)in[2U * i] << 8) | (uint16_t)in[2U * i + 1U]);
        out[i] = (int16_t)u;
    }
}
