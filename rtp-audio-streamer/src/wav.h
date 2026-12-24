#ifndef WAV_H
#define WAV_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

#define WAV_REQUIRED_FORMAT_PCM 1
#define WAV_REQUIRED_CHANNELS 1
#define WAV_REQUIRED_SAMPLE_RATE 8000
#define WAV_REQUIRED_BITS_PER_SAMPLE 16

typedef struct {
    FILE *fp;
    uint32_t data_bytes;
    uint32_t bytes_remaining;
    uint32_t sample_rate;
    uint16_t num_channels;
    uint16_t bits_per_sample;
} wav_reader_t;

typedef struct {
    FILE *fp;
    uint32_t data_bytes;
    bool closed;
} wav_writer_t;

/*
 * Open a WAV file and walk its RIFF chunks to locate "fmt " and "data".
 * Validates PCM, mono, 8000 Hz, 16-bit. Returns 0 on success, -1 on error.
 */
int wav_reader_open(wav_reader_t *reader, const char *path);

/*
 * Read up to max_samples into buf (host-order int16_t).
 * Returns number of samples read, 0 on EOF, or -1 on read error.
 */
int wav_reader_read_samples(wav_reader_t *reader, int16_t *buf, size_t max_samples);

/* Close the WAV reader. */
void wav_reader_close(wav_reader_t *reader);

/* Open a WAV file for writing 16-bit mono 8000 Hz PCM. Returns 0 on success, -1 on error. */
int wav_writer_open(wav_writer_t *writer, const char *path);

/* Write num_samples from buf (host-order int16_t) as little-endian PCM. Returns 0 or -1. */
int wav_writer_write_samples(wav_writer_t *writer, const int16_t *buf, size_t num_samples);

/* Patch RIFF and data chunk sizes in the header and close the file. Returns 0 or -1. */
int wav_writer_close(wav_writer_t *writer);

#endif /* WAV_H */
