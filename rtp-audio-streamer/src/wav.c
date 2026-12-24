#include "wav.h"

#include <limits.h>
#include <string.h>

static uint16_t read_le16(const uint8_t *b) {
    return (uint16_t)((uint16_t)b[0] | ((uint16_t)b[1] << 8));
}

static uint32_t read_le32(const uint8_t *b) {
    return (uint32_t)b[0] |
           ((uint32_t)b[1] << 8) |
           ((uint32_t)b[2] << 16) |
           ((uint32_t)b[3] << 24);
}

static void write_le16(uint8_t *b, uint16_t v) {
    b[0] = (uint8_t)(v & 0xFFU);
    b[1] = (uint8_t)((v >> 8) & 0xFFU);
}

static void write_le32(uint8_t *b, uint32_t v) {
    b[0] = (uint8_t)(v & 0xFFU);
    b[1] = (uint8_t)((v >> 8) & 0xFFU);
    b[2] = (uint8_t)((v >> 16) & 0xFFU);
    b[3] = (uint8_t)((v >> 24) & 0xFFU);
}

static int skip_bytes(FILE *fp, uint32_t count) {
    if (count == 0U) {
        return 0;
    }
    if (count > (uint32_t)LONG_MAX) {
        return -1;
    }
    if (fseek(fp, (long)count, SEEK_CUR) != 0) {
        return -1;
    }
    return 0;
}

int wav_reader_open(wav_reader_t *reader, const char *path) {
    if (reader == NULL || path == NULL) {
        return -1;
    }
    memset(reader, 0, sizeof(*reader));

    FILE *fp = fopen(path, "rb");
    if (fp == NULL) {
        fprintf(stderr, "wav: failed to open '%s'\n", path);
        return -1;
    }

    uint8_t riff_hdr[12];
    if (fread(riff_hdr, 1, sizeof(riff_hdr), fp) != sizeof(riff_hdr)) {
        fprintf(stderr, "wav: file too short for RIFF header\n");
        fclose(fp);
        return -1;
    }
    if (memcmp(riff_hdr, "RIFF", 4) != 0 || memcmp(riff_hdr + 8, "WAVE", 4) != 0) {
        fprintf(stderr, "wav: not a RIFF/WAVE file\n");
        fclose(fp);
        return -1;
    }

    bool found_fmt = false;
    bool found_data = false;
    long data_offset = 0;

    uint8_t chunk_hdr[8];
    while (fread(chunk_hdr, 1, sizeof(chunk_hdr), fp) == sizeof(chunk_hdr)) {
        uint32_t chunk_size = read_le32(chunk_hdr + 4);
        /* RIFF chunks are word-aligned; odd-sized chunks have 1 pad byte. */
        uint32_t pad = chunk_size & 1U;

        if (memcmp(chunk_hdr, "fmt ", 4) == 0) {
            if (chunk_size < 16U) {
                fprintf(stderr, "wav: fmt chunk too small (%u bytes)\n", chunk_size);
                fclose(fp);
                return -1;
            }
            uint8_t fmt[16];
            if (fread(fmt, 1, sizeof(fmt), fp) != sizeof(fmt)) {
                fprintf(stderr, "wav: truncated fmt chunk\n");
                fclose(fp);
                return -1;
            }
            uint16_t audio_format = read_le16(fmt + 0);
            uint16_t num_channels = read_le16(fmt + 2);
            uint32_t sample_rate = read_le32(fmt + 4);
            uint16_t bits_per_sample = read_le16(fmt + 14);

            if (audio_format != WAV_REQUIRED_FORMAT_PCM ||
                num_channels != WAV_REQUIRED_CHANNELS ||
                sample_rate != WAV_REQUIRED_SAMPLE_RATE ||
                bits_per_sample != WAV_REQUIRED_BITS_PER_SAMPLE) {
                fprintf(stderr,
                        "wav: unsupported format (fmt=%u, ch=%u, rate=%u, bits=%u); "
                        "expected PCM mono 8000 Hz 16-bit\n",
                        audio_format, num_channels, sample_rate, bits_per_sample);
                fclose(fp);
                return -1;
            }

            reader->num_channels = num_channels;
            reader->sample_rate = sample_rate;
            reader->bits_per_sample = bits_per_sample;
            found_fmt = true;

            if (skip_bytes(fp, (chunk_size - 16U) + pad) != 0) {
                fclose(fp);
                return -1;
            }
        } else if (memcmp(chunk_hdr, "data", 4) == 0) {
            long pos = ftell(fp);
            if (pos < 0) {
                fclose(fp);
                return -1;
            }
            data_offset = pos;
            reader->data_bytes = chunk_size;
            reader->bytes_remaining = chunk_size;
            found_data = true;

            if (found_fmt) {
                break;
            }
            /* fmt chunk may follow data in non-standard files; keep walking. */
            if (skip_bytes(fp, chunk_size + pad) != 0) {
                fclose(fp);
                return -1;
            }
        } else {
            if (skip_bytes(fp, chunk_size + pad) != 0) {
                fclose(fp);
                return -1;
            }
        }
    }

    if (!found_fmt || !found_data) {
        fprintf(stderr, "wav: missing required chunk (fmt=%d, data=%d)\n",
                found_fmt, found_data);
        fclose(fp);
        return -1;
    }

    if ((reader->data_bytes % 2U) != 0U) {
        fprintf(stderr, "wav: data chunk size (%u) is not a multiple of 2 bytes\n",
                reader->data_bytes);
        fclose(fp);
        return -1;
    }

    if (fseek(fp, data_offset, SEEK_SET) != 0) {
        fclose(fp);
        return -1;
    }

    reader->fp = fp;
    return 0;
}

int wav_reader_read_samples(wav_reader_t *reader, int16_t *buf, size_t max_samples) {
    if (reader == NULL || reader->fp == NULL || buf == NULL) {
        return -1;
    }
    if (reader->bytes_remaining == 0U || max_samples == 0U) {
        return 0;
    }

    size_t samples_left = reader->bytes_remaining / 2U;
    size_t to_read = max_samples < samples_left ? max_samples : samples_left;

    for (size_t i = 0; i < to_read; i++) {
        uint8_t raw[2];
        if (fread(raw, 1, 2, reader->fp) != 2) {
            return -1;
        }
        buf[i] = (int16_t)read_le16(raw);
    }

    reader->bytes_remaining -= (uint32_t)(to_read * 2U);
    return (int)to_read;
}

void wav_reader_close(wav_reader_t *reader) {
    if (reader != NULL && reader->fp != NULL) {
        fclose(reader->fp);
        reader->fp = NULL;
    }
}

int wav_writer_open(wav_writer_t *writer, const char *path) {
    if (writer == NULL || path == NULL) {
        return -1;
    }
    memset(writer, 0, sizeof(*writer));

    FILE *fp = fopen(path, "wb");
    if (fp == NULL) {
        fprintf(stderr, "wav: failed to open '%s' for writing\n", path);
        return -1;
    }

    /* Write standard 44-byte WAV header; sizes at offsets 4 and 40 are patched on close. */
    uint8_t hdr[44];
    memset(hdr, 0, sizeof(hdr));
    memcpy(hdr + 0, "RIFF", 4);
    write_le32(hdr + 4, 36U);
    memcpy(hdr + 8, "WAVE", 4);
    memcpy(hdr + 12, "fmt ", 4);
    write_le32(hdr + 16, 16U);
    write_le16(hdr + 20, WAV_REQUIRED_FORMAT_PCM);
    write_le16(hdr + 22, WAV_REQUIRED_CHANNELS);
    write_le32(hdr + 24, WAV_REQUIRED_SAMPLE_RATE);
    write_le32(hdr + 28, WAV_REQUIRED_SAMPLE_RATE * WAV_REQUIRED_CHANNELS * 2U);
    write_le16(hdr + 32, WAV_REQUIRED_CHANNELS * 2U);
    write_le16(hdr + 34, WAV_REQUIRED_BITS_PER_SAMPLE);
    memcpy(hdr + 36, "data", 4);
    write_le32(hdr + 40, 0U);

    if (fwrite(hdr, 1, sizeof(hdr), fp) != sizeof(hdr)) {
        fclose(fp);
        return -1;
    }

    writer->fp = fp;
    return 0;
}

int wav_writer_write_samples(wav_writer_t *writer, const int16_t *buf, size_t num_samples) {
    if (writer == NULL || writer->fp == NULL || writer->closed) {
        return -1;
    }
    if (num_samples == 0U) {
        return 0;
    }
    if (buf == NULL) {
        return -1;
    }

    uint8_t raw[2];
    for (size_t i = 0; i < num_samples; i++) {
        write_le16(raw, (uint16_t)buf[i]);
        if (fwrite(raw, 1, 2, writer->fp) != 2) {
            return -1;
        }
    }

    writer->data_bytes += (uint32_t)(num_samples * 2U);
    return 0;
}

int wav_writer_close(wav_writer_t *writer) {
    if (writer == NULL || writer->fp == NULL || writer->closed) {
        return -1;
    }

    int rc = 0;
    uint8_t size_buf[4];

    if (fseek(writer->fp, 4L, SEEK_SET) != 0) {
        rc = -1;
    } else {
        write_le32(size_buf, 36U + writer->data_bytes);
        if (fwrite(size_buf, 1, 4, writer->fp) != 4) {
            rc = -1;
        }
    }

    if (rc == 0 && fseek(writer->fp, 40L, SEEK_SET) != 0) {
        rc = -1;
    } else if (rc == 0) {
        write_le32(size_buf, writer->data_bytes);
        if (fwrite(size_buf, 1, 4, writer->fp) != 4) {
            rc = -1;
        }
    }

    if (fclose(writer->fp) != 0) {
        rc = -1;
    }
    writer->fp = NULL;
    writer->closed = true;
    return rc;
}
