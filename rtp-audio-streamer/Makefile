CC := cc
CFLAGS := -std=c11 -Wall -Wextra -Wpedantic -O2 -g
LDFLAGS := -lm

BUILD_DIR := build
SRC_DIR := src
TEST_DIR := tests

COMMON_SRCS := $(SRC_DIR)/rtp.c $(SRC_DIR)/wav.c $(SRC_DIR)/time_util.c $(SRC_DIR)/stats.c $(SRC_DIR)/jitter.c
COMMON_OBJS := $(patsubst $(SRC_DIR)/%.c,$(BUILD_DIR)/%.o,$(COMMON_SRCS))

TEST_BINS := $(BUILD_DIR)/test_rtp $(BUILD_DIR)/test_wav $(BUILD_DIR)/test_stats $(BUILD_DIR)/test_jitter
BINS := sender receiver

.PHONY: all test asan clean demo

all: $(BINS)

sender: $(SRC_DIR)/sender.c $(BUILD_DIR)/rtp.o $(BUILD_DIR)/wav.o $(BUILD_DIR)/time_util.o
	$(CC) $(CFLAGS) -I$(SRC_DIR) $^ -o $@ $(LDFLAGS)

receiver: $(SRC_DIR)/receiver.c $(BUILD_DIR)/rtp.o $(BUILD_DIR)/wav.o $(BUILD_DIR)/time_util.o $(BUILD_DIR)/stats.o $(BUILD_DIR)/jitter.o
	$(CC) $(CFLAGS) -I$(SRC_DIR) $^ -o $@ $(LDFLAGS)

$(BUILD_DIR):
	mkdir -p $(BUILD_DIR)

$(BUILD_DIR)/%.o: $(SRC_DIR)/%.c | $(BUILD_DIR)
	$(CC) $(CFLAGS) -c $< -o $@

$(BUILD_DIR)/test_rtp: $(TEST_DIR)/test_rtp.c $(BUILD_DIR)/rtp.o | $(BUILD_DIR)
	$(CC) $(CFLAGS) -I$(SRC_DIR) $^ -o $@ $(LDFLAGS)

$(BUILD_DIR)/test_wav: $(TEST_DIR)/test_wav.c $(BUILD_DIR)/wav.o | $(BUILD_DIR)
	$(CC) $(CFLAGS) -I$(SRC_DIR) $^ -o $@ $(LDFLAGS)

$(BUILD_DIR)/test_stats: $(TEST_DIR)/test_stats.c $(BUILD_DIR)/stats.o $(BUILD_DIR)/rtp.o | $(BUILD_DIR)
	$(CC) $(CFLAGS) -I$(SRC_DIR) $^ -o $@ $(LDFLAGS)

$(BUILD_DIR)/test_jitter: $(TEST_DIR)/test_jitter.c $(BUILD_DIR)/jitter.o | $(BUILD_DIR)
	$(CC) $(CFLAGS) -I$(SRC_DIR) $^ -o $@ $(LDFLAGS)

test: $(TEST_BINS)
	./$(BUILD_DIR)/test_rtp
	./$(BUILD_DIR)/test_wav
	./$(BUILD_DIR)/test_stats
	./$(BUILD_DIR)/test_jitter

asan:
	$(MAKE) BUILD_DIR=$(BUILD_DIR)/asan CFLAGS="-std=c11 -Wall -Wextra -Wpedantic -O1 -g -fsanitize=address,undefined -fno-omit-frame-pointer" LDFLAGS="-fsanitize=address,undefined -lm" test

clean:
	rm -rf $(BUILD_DIR) $(BINS)

demo: all
	bash scripts/run_demo.sh
