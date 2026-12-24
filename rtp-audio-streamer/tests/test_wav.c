#include "wav.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static void test_write_and_read_roundtrip(void) {
    const char *path = "/tmp/test_roundtrip.wav";
    const int16_t in_samples[5] = {0, 1000, -1000, 32767, -32768};

    wav_writer_t w;
    assert(wav_writer_open(&w, path) == 0);
    assert(wav_writer_write_samples(&w, in_samples, 5) == 0);
    assert(wav_writer_close(&w) == 0);

    wav_reader_t r;
    assert(wav_reader_open(&r, path) == 0);
    assert(r.data_bytes == 10U);
    assert(r.sample_rate == 8000U);
    assert(r.num_channels == 1U);
    assert(r.bits_per_sample == 16U);

    int16_t out_samples[8];
    int n = wav_reader_read_samples(&r, out_samples, 8);
    assert(n == 5);
    assert(memcmp(in_samples, out_samples, sizeof(in_samples)) == 0);
    assert(wav_reader_read_samples(&r, out_samples, 8) == 0);

    wav_reader_close(&r);
    remove(path);
}

static void test_non_44_byte_chunks_and_odd_padding(void) {
    const char *path = "/tmp/test_chunks.wav";
    /*
     * Build a WAV with:
     * - JUNK chunk of 5 bytes (+ 1 pad byte) before fmt
     * - fmt chunk of 18 bytes (2 extra bytes)
     * - data chunk of 4 bytes (2 samples: 0x0102, -300)
     * - trailing INFO chunk of 4 bytes (must not be read as audio)
     */
    const uint8_t bytes[] = {
        'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E',
        'J', 'U', 'N', 'K', 5, 0, 0, 0, 1, 2, 3, 4, 5, 0, /* 5 bytes + 1 pad */
        'f', 'm', 't', ' ', 18, 0, 0, 0,
        1, 0,             /* PCM */
        1, 0,             /* mono */
        0x40, 0x1F, 0, 0, /* 8000 Hz */
        0x80, 0x3E, 0, 0, /* 16000 B/s */
        2, 0,             /* block align */
        16, 0,            /* 16-bit */
        0, 0,             /* 2 extra fmt bytes */
        'd', 'a', 't', 'a', 4, 0, 0, 0,
        0x02, 0x01,       /* sample 0: 0x0102 (258) */
        0xD4, 0xFE,       /* sample 1: -300 */
        'I', 'N', 'F', 'O', 4, 0, 0, 0, 'T', 'E', 'S', 'T'
    };

    FILE *fp = fopen(path, "wb");
    assert(fp != NULL);
    assert(fwrite(bytes, 1, sizeof(bytes), fp) == sizeof(bytes));
    fclose(fp);

    wav_reader_t r;
    assert(wav_reader_open(&r, path) == 0);
    assert(r.data_bytes == 4U);

    int16_t out[4] = {0};
    assert(wav_reader_read_samples(&r, out, 4) == 2);
    assert(out[0] == 258);
    assert(out[1] == -300);
    assert(wav_reader_read_samples(&r, out, 4) == 0);

    wav_reader_close(&r);
    remove(path);
}

static void test_reject_wrong_format(void) {
    const char *path = "/tmp/test_bad.wav";
    /* Stereo 8000 Hz 16-bit PCM -> must be rejected */
    const uint8_t bytes[] = {
        'R', 'I', 'F', 'F', 36, 0, 0, 0, 'W', 'A', 'V', 'E',
        'f', 'm', 't', ' ', 16, 0, 0, 0,
        1, 0,             /* PCM */
        2, 0,             /* stereo (invalid) */
        0x40, 0x1F, 0, 0, /* 8000 Hz */
        0x00, 0x7D, 0, 0,
        4, 0,
        16, 0,
        'd', 'a', 't', 'a', 0, 0, 0, 0
    };

    FILE *fp = fopen(path, "wb");
    assert(fp != NULL);
    assert(fwrite(bytes, 1, sizeof(bytes), fp) == sizeof(bytes));
    fclose(fp);

    wav_reader_t r;
    assert(wav_reader_open(&r, path) == -1);
    remove(path);
}

int main(void) {
    test_write_and_read_roundtrip();
    test_non_44_byte_chunks_and_odd_padding();
    test_reject_wrong_format();
    printf("test_wav: all tests passed\n");
    return 0;
}
