# Compared with Speex

The reference is `@echogarden/speex-resampler-wasm` 0.3.0, the float SIMD build. Each cell is the largest difference, in steps of 32,768, and how far the difference is below the sound. Run `bun run compare` to get them.

| kHz, voice | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 24 to 8, a | 1, 92 dB | 1, 91 dB | 1, 90 dB | 1, 90 dB | 1, 89 dB |
| 24 to 8, b | 1, 91 dB | 1, 88 dB | 1, 88 dB | 1, 89 dB | 1, 88 dB |
| 24 to 16, a | 1, 97 dB | 1, 94 dB | 1, 92 dB | 1, 88 dB | 1, 92 dB |
| 24 to 16, b | 1, 96 dB | 1, 91 dB | 1, 90 dB | 1, 87 dB | 1, 90 dB |
| 8 to 16, a | 1, 97 dB | 1, 94 dB | 1, 94 dB | 1, 93 dB | 1, 93 dB |
| 8 to 16, b | 1, 97 dB | 1, 91 dB | 1, 92 dB | 1, 90 dB | 1, 91 dB |
| 16 to 24, a | 1, 99 dB | 1, 95 dB | 1, 93 dB | 1, 93 dB | 1, 95 dB |
| 16 to 24, b | 1, 98 dB | 1, 92 dB | 1, 92 dB | 1, 91 dB | 1, 94 dB |

| kHz, sound | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 to 16, voice | 1, 92 dB | 1, 91 dB | 1, 90 dB | 1, 90 dB | 1, 89 dB |
| 48 to 16, noise | 1, 93 dB | 1, 90 dB | 1, 89 dB | 1, 91 dB | 1, 90 dB |
| 48 to 8, voice | 1, 95 dB | 1, 91 dB | 1, 88 dB | 1, 90 dB | 1, 110 dB |
| 48 to 8, noise | 1, 89 dB | 1, 89 dB | 1, 88 dB | 1, 87 dB | 1, 106 dB |
| 16 to 48, voice | 1, 99 dB | 1, 98 dB | 1, 96 dB | 1, 93 dB | 1, 95 dB |
| 16 to 48, noise | 1, 102 dB | 1, 97 dB | 1, 96 dB | 1, 95 dB | 1, 97 dB |
| 44.1 to 8, voice | 1, 93 dB | 1, 92 dB | 1, 91 dB | 1, 89 dB | 1, 110 dB |
| 44.1 to 8, noise | 1, 89 dB | 1, 89 dB | 1, 88 dB | 1, 87 dB | 1, 107 dB |
| 44.1 to 48, voice | 1, 97 dB | 1, 93 dB | 1, 92 dB | 1, 91 dB | 1, 93 dB |
| 44.1 to 48, noise | 1, 101 dB | 1, 97 dB | 1, 96 dB | 1, 95 dB | 1, 97 dB |
| 48 to 44.1, voice | 1, 97 dB | 1, 93 dB | 1, 92 dB | 1, 90 dB | 1, 93 dB |
| 48 to 44.1, noise | 1, 100 dB | 1, 97 dB | 1, 96 dB | 1, 94 dB | 1, 97 dB |

- A difference of 1 step is the last bit of a sample, which rounded the other way.
- **The limit of 1 step is measured, not proven.** In 216 million samples of loud and quiet noise, none was further away. The hardest input is noise with every sample at full scale and a random sign. There, about 1 sample in 50,000 is 2 steps away at worst, and none is further. A test checks this too.
- 300 random sequences of calls do the same to both: samples and floats, one channel and three, strides, new rates, new qualities, resets. Counts, latencies and sound are the same.
- A-law and mu-law are the same as `alawmulaw` for all 256 codes and all 65,536 samples.

What differs from Speex, and why:

- **The integer taps are rounded to 19 or 20 bits.** For sound, the error is smaller than that of the 16-bit output.
- **Float sums are added in another order**, so their last bits differ. Quality 9 and 10 use 32-bit sums, where Speex uses 64-bit ones.
- **A reset clears every channel.** Speex clears only the first part of its memory, so with two channels some old sound stays in the second one.
- **Frames of another size can change the last bit of a sample.** What is loud and what is quiet then falls into other blocks, and the two ways round differently. In the tests that was at most 1 step, in up to 0.5% of the samples.
- **When the output is full, `in_len` can be a few samples off.** Speex works in blocks of 160 samples. The sound is the same if you go on from where it stopped.
- **Speex's fixed-point build is not a reference.** It can overflow.

For a negative sample exactly between two codes, `alawmulaw` and this package take the larger one. The [ITU's own code](https://github.com/openitu/STL/blob/dev/src/g711/g711.c) takes the smaller one. Both are as close.
