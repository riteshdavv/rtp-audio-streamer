#ifndef RTP_H
#define RTP_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define RTP_HEADER_SIZE 12
#define RTP_VERSION 2
#define RTP_PAYLOAD_TYPE_L16 96
#define RTP_SAMPLE_RATE 8000
#define RTP_FRAME_MS 20
#define RTP_FRAME_SAMPLES 160
#define RTP_FRAME_BYTES 320
#define RTP_MAX_PACKET_SIZE (RTP_HEADER_SIZE + RTP_FRAME_BYTES)

/* RFC 3550 Appendix A.1 outlier thresholds for sequence jumps */
#define RTP_MAX_DROPOUT 3000
#define RTP_MAX_MISORDER 100

typedef struct {
    uint8_t version;
    uint8_t padding;
    uint8_t extension;
    uint8_t csrc_count;
    uint8_t marker;
    uint8_t payload_type;
    uint16_t seq;
    uint32_t timestamp;
    uint32_t ssrc;
} rtp_header_t;

typedef struct {
    bool initialized;
    uint16_t max_seq;
    int64_t ext_max;
    uint64_t bad_seq;
} rtp_seq_tracker_t;

/* Pack a 12-byte RTP header in network byte order. Returns 12 on success, -1 on error. */
int rtp_pack_header(uint8_t *buf, size_t buf_len, const rtp_header_t *hdr);

/* Parse a 12-byte RTP header from network byte order. Rejects buf_len < 12 or version != 2. */
int rtp_parse_header(const uint8_t *buf, size_t buf_len, rtp_header_t *hdr);

/* Parse and validate an L16/8000/1 audio RTP packet (version==2, PT==96, even payload). */
int rtp_validate_packet(const uint8_t *buf, size_t buf_len, rtp_header_t *hdr);

/* Initialize or reset extended sequence number tracker. */
void rtp_seq_tracker_init(rtp_seq_tracker_t *tracker);

/*
 * Map a 16-bit RTP sequence number to a 64-bit extended sequence number using
 * signed 16-bit delta from max_seq. Rejects jumps > 3000 forward or > 100 backward.
 * Returns 0 on success (writing *ext_out), -1 on outlier (incrementing bad_seq).
 */
int rtp_seq_tracker_update(rtp_seq_tracker_t *tracker, uint16_t seq, int64_t *ext_out);

/* Signed 32-bit timestamp difference (a - b) handling 2^32 wraparound. */
int32_t rtp_ts_diff(uint32_t a, uint32_t b);

/* Advance timestamp by samples, wrapping modulo 2^32. */
uint32_t rtp_ts_advance(uint32_t ts, uint32_t samples);

/* Convert host-order int16_t PCM samples to big-endian (network order) L16 bytes. */
void rtp_pcm_to_be(const int16_t *in, uint8_t *out, size_t num_samples);

/* Convert big-endian (network order) L16 bytes to host-order int16_t PCM samples. */
void rtp_be_to_pcm(const uint8_t *in, int16_t *out, size_t num_samples);

#endif /* RTP_H */
