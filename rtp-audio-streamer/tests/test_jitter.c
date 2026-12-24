#include "jitter.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static void fill_frame(int16_t *buf, int16_t val) {
    for (size_t i = 0; i < RTP_FRAME_SAMPLES; i++) {
        buf[i] = val;
    }
}

static void assert_frame_eq(const int16_t *buf, int16_t expected_val) {
    for (size_t i = 0; i < RTP_FRAME_SAMPLES; i++) {
        assert(buf[i] == expected_val);
    }
}

static void test_in_order(void) {
    jitter_buffer_t jb;
    jb_init(&jb);

    int16_t in[RTP_FRAME_SAMPLES];
    int16_t out[RTP_FRAME_SAMPLES];
    size_t count = 0;
    uint8_t marker = 0;
    bool concealed = false;

    for (int64_t seq = 100; seq < 105; seq++) {
        fill_frame(in, (int16_t)seq);
        uint8_t m = (seq == 104) ? 1U : 0U;
        assert(jb_insert(&jb, seq, (uint32_t)(seq * 160), m, in, RTP_FRAME_SAMPLES) == JB_OK);
    }

    for (int64_t seq = 100; seq < 105; seq++) {
        assert(jb_pop(&jb, out, &count, &marker, &concealed));
        assert(!concealed);
        assert(count == RTP_FRAME_SAMPLES);
        assert(marker == ((seq == 104) ? 1U : 0U));
        assert_frame_eq(out, (int16_t)seq);
    }
}

static void test_reversed_pairs_and_wrap(void) {
    jitter_buffer_t jb;
    jb_init(&jb);

    int16_t in[RTP_FRAME_SAMPLES];
    int16_t out[RTP_FRAME_SAMPLES];
    size_t count = 0;
    uint8_t marker = 0;
    bool concealed = false;

    /* Insert 65534, then reversed pair 65536 (seq 0) before 65535, then 65537 (seq 1). */
    const int64_t order[] = {65534, 65536, 65535, 65537};
    for (size_t i = 0; i < 4; i++) {
        fill_frame(in, (int16_t)(order[i] & 0x7FFF));
        assert(jb_insert(&jb, order[i], (uint32_t)(order[i] * 160), 0, in, RTP_FRAME_SAMPLES) == JB_OK);
    }

    for (int64_t seq = 65534; seq <= 65537; seq++) {
        assert(jb_pop(&jb, out, &count, &marker, &concealed));
        assert(!concealed);
        assert_frame_eq(out, (int16_t)(seq & 0x7FFF));
    }
}

static void test_duplicate_late_gap_overflow(void) {
    jitter_buffer_t jb;
    jb_init(&jb);

    int16_t in[RTP_FRAME_SAMPLES];
    int16_t out[RTP_FRAME_SAMPLES];
    size_t count = 0;
    uint8_t marker = 0;
    bool concealed = false;

    /* Insert seq 10 */
    fill_frame(in, 10);
    assert(jb_insert(&jb, 10, 1600, 0, in, RTP_FRAME_SAMPLES) == JB_OK);

    /* Duplicate seq 10 */
    assert(jb_insert(&jb, 10, 1600, 0, in, RTP_FRAME_SAMPLES) == JB_DUPLICATE);

    /* Overflow: 10 + 256 = 266 is outside [10, 265] */
    fill_frame(in, 266);
    assert(jb_insert(&jb, 266, 266 * 160, 0, in, RTP_FRAME_SAMPLES) == JB_OVERFLOW);

    /* Max valid in window: 10 + 255 = 265 */
    fill_frame(in, 265);
    assert(jb_insert(&jb, 265, 265 * 160, 0, in, RTP_FRAME_SAMPLES) == JB_OK);

    /* Insert seq 12 (leaving seq 11 as a gap) */
    fill_frame(in, 12);
    assert(jb_insert(&jb, 12, 1920, 0, in, RTP_FRAME_SAMPLES) == JB_OK);

    /* Pop 10 -> present */
    assert(jb_pop(&jb, out, &count, &marker, &concealed));
    assert(!concealed);
    assert_frame_eq(out, 10);

    /* Pop 11 -> gap -> concealed with zeros */
    assert(jb_pop(&jb, out, &count, &marker, &concealed));
    assert(concealed);
    assert(count == RTP_FRAME_SAMPLES);
    assert_frame_eq(out, 0);

    /* Now seq 11 arrives late (after its tick) */
    fill_frame(in, 11);
    assert(jb_insert(&jb, 11, 1760, 0, in, RTP_FRAME_SAMPLES) == JB_LATE);

    /* Pop 12 -> present */
    assert(jb_pop(&jb, out, &count, &marker, &concealed));
    assert(!concealed);
    assert_frame_eq(out, 12);
}

static void test_initial_reorder_before_first_pop(void) {
    jitter_buffer_t jb;
    jb_init(&jb);

    int16_t in[RTP_FRAME_SAMPLES];
    int16_t out[RTP_FRAME_SAMPLES];
    size_t count = 0;
    uint8_t marker = 0;
    bool concealed = false;

    /* Packet 1 arrives first, then packet 0 arrives before first pop */
    fill_frame(in, 1);
    assert(jb_insert(&jb, 1, 160, 0, in, RTP_FRAME_SAMPLES) == JB_OK);
    fill_frame(in, 0);
    assert(jb_insert(&jb, 0, 0, 0, in, RTP_FRAME_SAMPLES) == JB_OK);

    assert(jb_pop(&jb, out, &count, &marker, &concealed));
    assert(!concealed);
    assert_frame_eq(out, 0);

    assert(jb_pop(&jb, out, &count, &marker, &concealed));
    assert(!concealed);
    assert_frame_eq(out, 1);
}

int main(void) {
    test_in_order();
    test_reversed_pairs_and_wrap();
    test_duplicate_late_gap_overflow();
    test_initial_reorder_before_first_pop();
    printf("test_jitter: all tests passed\n");
    return 0;
}
