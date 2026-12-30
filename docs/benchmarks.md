# Benchmarks

## Speed

Microseconds for 20 ms of sound, on an Apple M1 with 8 GB. Each number is a median. Both sides copy samples in and out, into arrays that are used again. Run `bun run bench` to get them.

The first number is Speex or `alawmulaw`, and the second is this package.

| Phone rates, kHz | Quality | workerd | Node 26 | Bun 1.5 | Gain in workerd |
| --- | ---: | ---: | ---: | ---: | ---: |
| 24 to 8 | 3 | 4.00, **1.25** | 2.94, **1.18** | 2.90, **1.01** | 3.2x |
| 24 to 8 | 5 | 7.14, **1.85** | 5.16, **1.69** | 5.16, **1.38** | 3.9x |
| 24 to 8 | 8 | 14.28, **3.90** | 12.18, **3.51** | 12.15, **2.87** | 3.7x |
| 24 to 16 | 3 | 4.08, **1.43** | 2.91, **1.33** | 2.85, **1.23** | 2.9x |
| 24 to 16 | 5 | 6.25, **1.91** | 4.70, **1.81** | 4.63, **1.65** | 3.3x |
| 24 to 16 | 8 | 13.72, **3.71** | 10.04, **3.32** | 10.03, **2.78** | 3.7x |
| 8 to 16 | 3 | 3.00, **0.96** | 2.24, **0.97** | 2.14, **0.87** | 3.1x |
| 8 to 16 | 5 | 4.25, **1.31** | 3.08, **1.34** | 3.02, **1.31** | 3.2x |
| 8 to 16 | 8 | 8.32, **2.12** | 6.53, **2.23** | 6.40, **2.02** | 3.9x |
| 16 to 24 | 3 | 4.50, **1.44** | 3.34, **1.38** | 3.19, **1.27** | 3.1x |
| 16 to 24 | 5 | 7.50, **1.99** | 6.23, **1.90** | 6.15, **1.76** | 3.8x |
| 16 to 24 | 8 | 12.50, **3.31** | 9.76, **3.22** | 9.65, **2.68** | 3.8x |
| 24 to 8, then mu-law | 5 | 7.50, **1.87** | 5.52, **1.72** | 5.44, **1.43** | 4.0x |

| Codecs | workerd | Node 26 | Bun 1.5 | Gain in workerd |
| --- | ---: | ---: | ---: | ---: |
| mu-law encode, a frame of 160 | 0.33, **0.08** | 0.31, **0.07** | 0.25, **0.06** | 4.1x |
| mu-law decode, a frame of 160 | 0.24, **0.06** | 0.24, **0.06** | 0.27, **0.05** | 4.0x |
| A-law encode, a frame of 160 | 0.35, **0.08** | 0.40, **0.07** | 0.31, **0.05** | 4.4x |
| A-law decode, a frame of 160 | 0.35, **0.06** | 0.34, **0.06** | 0.33, **0.04** | 5.8x |
| mu-law encode, 8,000 samples | 18.01, **2.04** | 17.59, **1.96** | 14.41, **1.84** | 8.8x |
| mu-law decode, 8,000 samples | 13.00, **1.30** | 12.51, **1.32** | 16.33, **1.23** | 10.0x |
| A-law encode, 8,000 samples | 19.76, **2.00** | 22.12, **1.96** | 17.53, **1.84** | 9.9x |
| A-law decode, 8,000 samples | 19.38, **1.30** | 18.98, **1.31** | 18.67, **1.21** | 14.9x |

| Other rates in `workerd`, kHz | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 to 16 | 2.3, **1.9** | 9.2, **2.4** | 14.1, **3.6** | 28.6, **7.5** | 99.3, **12.0** |
| 48 to 8 | 2.1, **1.0** | 9.0, **2.9** | 14.8, **4.2** | 33.9, **7.3** | 109.9, **24.0** |
| 16 to 48 | 4.2, **3.0** | 8.8, **3.9** | 12.8, **4.9** | 25.0, **7.5** | 76.0, **11.5** |
| 44.1 to 8 | 6.5, **1.0** | 38.8, **3.3** | 66.6, **4.8** | 138.6, **8.6** | 219.3, **22.0** |
| 44.1 to 48 | 10.6, **3.8** | 36.7, **4.5** | 61.1, **6.1** | 128.5, **10.2** | 233.6, **15.6** |
| 48 to 44.1 | 9.4, **3.6** | 39.5, **6.0** | 62.0, **7.1** | 132.5, **10.8** | 238.3, **16.0** |

| ARM Linux in Docker, kHz | Quality | workerd | Node 26 | Bun 1.5 | Gain in workerd |
| --- | ---: | ---: | ---: | ---: | ---: |
| 24 to 8 | 5 | 7.36, **1.89** | 5.34, **1.79** | 5.18, **1.46** | 3.9x |
| 24 to 16 | 5 | 6.45, **1.95** | 4.83, **1.92** | 4.68, **1.70** | 3.3x |
| 8 to 16 | 5 | 4.32, **1.32** | 3.18, **1.45** | 3.08, **1.36** | 3.3x |
| 16 to 24 | 5 | 7.60, **2.08** | 6.34, **2.03** | 6.14, **1.80** | 3.7x |

- **Quiet sound is faster than loud sound**, because it needs half the multiplications. These numbers are for a loud voice, with peaks at -2.5 dB. In a run of the 24 to 8 kHz filter alone, in Node at quality 5, that voice took 1.54, the other test voice 1.45 and quiet noise 1.31. Noise at full scale took 1.85.
- **The gain comes from the design, not from Blood.** In the experiment, the same algorithm in C was as fast.
- **Give the codecs an array to fill.** Without one they make a new array, which costs about 0.2 us in V8. That is more than the conversion.
- **Tried, and not worth it:** Binaryen's optimizer changes nothing that can be measured. Two half-width multiplications for each eight taps, which ARM can join with the sum, are a little slower than the one instruction here. So is rounding four outputs at once. A finer check for loud samples, pair by pair, lets more sound go the fast way, but costs more than that saves.

## Other resamplers

The same job for each: 16-bit samples in and out, in frames of 20 ms. The times are microseconds for a frame. "Loss" is the level at 3,400 Hz, the edge of the phone band. "Added" is the loudest thing that was not in the input, such as aliases. About -91 dB is the rounding to 16 bits. "Delay" is the longest that sound stays inside.

| 24 to 8 kHz | workerd | Node 26 | Loss | Added | Delay |
| --- | ---: | ---: | ---: | ---: | ---: |
| **bloodsample, quality 5** | **2.0** | **1.8** | 0.00 dB | -91 dB | 5.0 ms |
| Speex, quality 5 | 7.1 | 5.2 | 0.00 dB | -93 dB | 5.0 ms |
| rubato, MQ | 151.6 | 89.2 | 0.00 dB | -91 dB | 10.0 ms |
| rubato, HQ | 218.0 | 132.9 | 0.00 dB | -91 dB | 15.0 ms |
| Blood's audio package | 64.8 | 62.3 | 0.00 dB | -94 dB | 6.0 ms |
| @audio/resample-polyphase | 20.8 | 20.4 | 0.01 dB | -55 dB | 2.0 ms |
| wave-resampler, cubic | 77.9 | 74.2 | 0.93 dB | -10 dB | 0.0 ms |
| libsamplerate, fastest | cannot run | 33.7 | 8.79 dB | -92 dB | 2.4 ms |
| libsamplerate, medium | cannot run | 76.6 | 0.01 dB | -93 dB | 5.8 ms |
| SoXR, MQ | cannot run | 5.2 | 0.00 dB | -89 dB | 73.4 ms |
| SoXR, HQ | cannot run | 5.5 | 0.00 dB | -89 dB | 72.7 ms |
| speex-resampler, quality 5 | cannot run | 30.7 | 0.00 dB | -93 dB | 5.0 ms |

| 8 to 16 kHz | workerd | Node 26 | Loss | Added | Delay |
| --- | ---: | ---: | ---: | ---: | ---: |
| **bloodsample, quality 5** | **1.4** | **1.4** | 0.00 dB | -92 dB | 5.0 ms |
| Speex, quality 5 | 4.3 | 3.1 | 0.00 dB | -92 dB | 5.0 ms |
| rubato, MQ | 108.0 | 66.5 | 0.00 dB | -89 dB | 10.2 ms |
| rubato, HQ | 155.0 | 95.1 | 0.00 dB | -89 dB | 15.2 ms |
| Blood's audio package | 27.6 | 25.4 | 0.00 dB | -81 dB | 4.0 ms |
| @audio/resample-polyphase | 14.7 | 14.4 | 0.01 dB | -56 dB | 2.0 ms |
| wave-resampler, cubic | 65.2 | 62.3 | 6.57 dB | -7 dB | 0.1 ms |
| libsamplerate, fastest | cannot run | 25.9 | 8.79 dB | -90 dB | 2.5 ms |
| libsamplerate, medium | cannot run | 54.3 | 0.01 dB | -91 dB | 5.9 ms |
| SoXR, MQ | cannot run | 3.3 | 0.00 dB | -88 dB | 117.3 ms |
| SoXR, HQ | cannot run | 3.4 | 0.00 dB | -88 dB | 115.0 ms |
| speex-resampler, quality 5 | cannot run | 16.7 | 0.00 dB | -92 dB | 5.0 ms |

| 44.1 to 48 kHz | workerd | Node 26 |
| --- | ---: | ---: |
| **bloodsample, quality 5** | **6.4** | **5.8** |
| Speex, quality 5 | 62.0 | 55.7 |
| rubato, MQ | 323.0 | 207.9 |
| rubato, HQ | 464.3 | 293.1 |
| Blood's audio package | 83.2 | 76.2 |
| @audio/resample-polyphase | 39.2 | 38.3 |
| wave-resampler, cubic | 192.0 | 184.9 |
| libsamplerate, fastest | cannot run | 83.6 |
| libsamplerate, medium | cannot run | 171.6 |
| SoXR, MQ | cannot run | 16.9 |
| SoXR, HQ | cannot run | 21.7 |
| speex-resampler, quality 5 | cannot run | 76.8 |

- Those that cannot run in `workerd` compile their WASM from bytes, which Workers do not allow. With a build step of your own some of them could.
- rubato and SoXR have sharper filters than Speex at quality 5. From 24 to 8 kHz, a tone at 3,800 Hz loses 3 dB in SoXR, 6 to 9 dB in rubato and 18 dB here. A phone line does not carry that part.
- `wave-resampler` has no streams, so each frame starts from nothing. On a whole file it does better: a tone at 1,000 Hz then has -36 dB added to it from 24 to 8 kHz, and -14 dB in frames.
- Libraries that work in floats get a plain loop on each side to convert the samples.
- rubato is `@pipedog/resampler-wasm`. "Blood's audio package" is `MonoResampler` from `audio` 0.0.27.

Run `SET=libraries bun run bench` for the times, and `node bench/quality.ts` for the rest.
