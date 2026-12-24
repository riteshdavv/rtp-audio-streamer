#include "rtp.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static void test_known_byte_vector(void) {
    rtp_header_t hdr = {
        .version = 2,
        .padding = 0,
        .extension = 0,
        .csrc_count = 0,
        .marker = 1,
        .payload_type = 96,
        .seq = 0x1234,
        .timestamp = 0xABCDEF01U,
        .ssrc = 0xDEADBEEFU,
    };
    const uint8_t expected[12] = {
        0x80, 0xE0, 0x12, 0x34,
        0xAB, 0xCD, 0xEF, 0x01,
        0xDE, 0xAD, 0xBE, 0xEF,
    };

    uint8_t buf[12];
    assert(rtp_pack_header(buf, sizeof(buf), &hdr) == 12);
    assert(memcmp(buf, expected, 12) == 0);

    rtp_header_t parsed;
    memset(&parsed, 0, sizeof(parsed));
    assert(rtp_parse_header(buf, sizeof(buf), &parsed) == 0);
    assert(parsed.version == 2);
    assert(parsed.padding == 0);
    assert(parsed.extension == 0);
    assert(parsed.csrc_count == 0);
    assert(parsed.marker == 1);
    assert(parsed.payload_type == 96);
    assert(parsed.seq == 0x1234);
    assert(parsed.timestamp == 0xABCDEF01U);
    assert(parsed.ssrc == 0xDEADBEEFU);
}

static void test_round_trip_and_masking(void) {
    rtp_header_t hdr = {
        .version = 2,
        .padding = 1,
        .extension = 1,
        .csrc_count = 3,
        .marker = 0,
        .payload_type = 0xFF, /* should mask to 7 bits (127) */
        .seq = 65535,
        .timestamp = 0xFFFFFFFFU,
        .ssrc = 0x01020304U,
    };
    uint8_t buf[12];
    assert(rtp_pack_header(buf, sizeof(buf), &hdr) == 12);

    rtp_header_t out;
    assert(rtp_parse_header(buf, sizeof(buf), &out) == 0);
    assert(out.version == 2);
    assert(out.padding == 1);
    assert(out.extension == 1);
    assert(out.csrc_count == 3);
    assert(out.marker == 0);
    assert(out.payload_type == 127);
    assert(out.seq == 65535);
    assert(out.timestamp == 0xFFFFFFFFU);
    assert(out.ssrc == 0x01020304U);
}

static void test_reject_invalid_headers(void) {
    uint8_t buf[14];
    memset(buf, 0, sizeof(buf));
    buf[0] = 0x80; /* V=2 */
    buf[1] = 96;   /* PT=96 */

    rtp_header_t hdr;
    /* Too short (< 12) */
    assert(rtp_parse_header(buf, 11, &hdr) == -1);
    assert(rtp_parse_header(buf, 0, &hdr) == -1);
    assert(rtp_pack_header(buf, 11, &hdr) == -1);

    /* Wrong version (0, 1, 3) */
    buf[0] = 0x00;
    assert(rtp_parse_header(buf, 12, &hdr) == -1);
    buf[0] = 0x40;
    assert(rtp_parse_header(buf, 12, &hdr) == -1);
    buf[0] = 0xC0;
    assert(rtp_parse_header(buf, 12, &hdr) == -1);

    /* Valid header, wrong PT for audio validation */
    buf[0] = 0x80;
    buf[1] = 0; /* PT=0 */
    assert(rtp_parse_header(buf, 12, &hdr) == 0);
    assert(rtp_validate_packet(buf, 12, &hdr) == -1);

    /* Valid PT=96, odd payload length (13 bytes = 12 hdr + 1 payload) */
    buf[1] = 96;
    assert(rtp_validate_packet(buf, 13, &hdr) == -1);
    /* Valid PT=96, even payload length (14 bytes = 12 hdr + 2 payload) */
    assert(rtp_validate_packet(buf, 14, &hdr) == 0);
}

static void test_seq_wrap_and_reorder(void) {
    /* Case 1: 65534, 65535, 1, 0, 2 */
    rtp_seq_tracker_t t1;
    rtp_seq_tracker_init(&t1);
    const uint16_t seqs1[] = {65534, 65535, 1, 0, 2};
    const int64_t exp1[] = {65534, 65535, 65537, 65536, 65538};
    for (size_t i = 0; i < 5; i++) {
        int64_t ext = -1;
        assert(rtp_seq_tracker_update(&t1, seqs1[i], &ext) == 0);
        assert(ext == exp1[i]);
    }
    assert(t1.bad_seq == 0);

    /* Case 2: 65534, 0, 65535, 1 */
    rtp_seq_tracker_t t2;
    rtp_seq_tracker_init(&t2);
    const uint16_t seqs2[] = {65534, 0, 65535, 1};
    const int64_t exp2[] = {65534, 65536, 65535, 65537};
    for (size_t i = 0; i < 4; i++) {
        int64_t ext = -1;
        assert(rtp_seq_tracker_update(&t2, seqs2[i], &ext) == 0);
        assert(ext == exp2[i]);
    }
    assert(t2.bad_seq == 0);

    /* Outliers: > 3000 forward or > 100 backward */
    rtp_seq_tracker_t t3;
    rtp_seq_tracker_init(&t3);
    int64_t ext = 0;
    assert(rtp_seq_tracker_update(&t3, 1000, &ext) == 0);
    assert(rtp_seq_tracker_update(&t3, 4001, &ext) == -1); /* +3001 */
    assert(rtp_seq_tracker_update(&t3, 899, &ext) == -1);  /* -101 */
    assert(t3.bad_seq == 2);
    assert(rtp_seq_tracker_update(&t3, 4000, &ext) == 0);  /* +3000 allowed */
    assert(ext == 4000);
}

static void test_timestamp_wrap_and_l16_swap(void) {
    uint32_t ts = 0xFFFFFF60U; /* 2^32 - 160 */
    ts = rtp_ts_advance(ts, 160U);
    assert(ts == 0U);
    assert(rtp_ts_diff(0U, 0xFFFFFF60U) == 160);
    assert(rtp_ts_diff(0xFFFFFF60U, 0U) == -160);

    const int16_t samples[4] = {0x1234, -32768, 32767, -1};
    uint8_t wire[8];
    int16_t roundtrip[4];
    rtp_pcm_to_be(samples, wire, 4);
    assert(wire[0] == 0x12 && wire[1] == 0x34);
    assert(wire[2] == 0x80 && wire[3] == 0x00);
    assert(wire[4] == 0x7F && wire[5] == 0xFF);
    assert(wire[6] == 0xFF && wire[7] == 0xFF);

    rtp_be_to_pcm(wire, roundtrip, 4);
    assert(memcmp(samples, roundtrip, sizeof(samples)) == 0);
}

int main(void) {
    test_known_byte_vector();
    test_round_trip_and_masking();
    test_reject_invalid_headers();
    test_seq_wrap_and_reorder();
    test_timestamp_wrap_and_l16_swap();
    printf("test_rtp: all tests passed\n");
    return 0;
}
