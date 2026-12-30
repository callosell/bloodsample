# bloodsample

The resampler of [SpeexDSP](https://github.com/xiph/speexdsp), rewritten in [Blood](https://github.com/anomalyco/blood), and G.711 A-law and mu-law. It is a Blood package, and a WebAssembly package for Cloudflare Workers, Node and Bun.

> **Not for production yet.** Blood is pre-alpha: the language and its compiler change every few days. No real call has used this, and no person has listened to it.

- Speex's whole resampler API: any rates, qualities 0 to 10, 16-bit and float samples, more than one channel, and new rates in the middle of a stream.
- Speex's quality: at most 1 step of 32,768 away from Speex, on voices and on loud noise. [One extreme input](#compared-with-speex) can go 2 steps.
- Faster than Speex and every other resampler we tried, for phone rates and for others.
- A-law and mu-law, sixteen samples at a time.

| Folder | What is in it |
| --- | --- |
| `src/` | The Blood code. Each file has its tests beside it, in `*_tests.blood`. |
| `packages/bloodsample/` | The WebAssembly package for JavaScript. [Its README](packages/bloodsample/README.md) says how to use it. |
| `tests/` | The package against Speex and `alawmulaw`, in Node, Bun and `workerd`. |
| `bench/` | The speed, against Speex, `alawmulaw` and other resamplers. |

## Use it in Blood

The names are those of `speex_resampler.h`.

```blood
fn to_phone(pcm: [i16], mut codes: [u8]) -> u64 fails { bloodsample.Error } {
    let r = bloodsample.Resampler.init(1, 24_000, 8000, 5)?
    let out: Vec<i16> = Vec.filled(pcm.len() / 3 + 1, 0)
    let count = r.process_int(0, pcm, mut out)?
    bloodsample.g711.encode_mulaw(out[0..count.written], mut codes)
    count.written
}
```

## How it works

- **Integers.** One instruction multiplies eight samples, where floats do four. Each tap has 19 bits, or 20 in a filter of 256 taps or more, where more rounding adds up. The taps in the middle are too large for that, so their upper parts have a small table of their own.
- **Overflow is checked for each filter.** A sum of 32 bits has room for some taps and not for others. When a filter is made, its taps are added up as the worst input would. If a sum could overflow, the filter uses floats. A test shows that the phone filters fit at every quality.
- **One row of taps for each output.** For ratios such as 44.1 to 48 kHz, Speex goes through four rows and blends the sums with a cubic. The blend is the same each time a phase comes back, so here it is made once, with the filter. The sound is the same for a quarter of the work.
- **Up to eight outputs at a time.** Four outputs that use the same row go side by side, and load it once. When the rate goes up, two neighbours can need the same samples, and then they share those too. This helps most in `workerd`, which checks the bounds of memory in code for each load.
- **The phone rates have code of their own** at quality 3 and 5. The compiler knows every length there, and unrolls the loops.
- **Floats for the rest:** filters of more than 1,024 taps, such as 48 to 8 kHz at quality 10, and ratios with too many phases for a table of their own. These work as in Speex.
- **A-law and mu-law are one kernel.** They differ in small tables. The highest bit of a sample comes from two lookups, and no code branches.

## Compared with Speex

The reference is `@echogarden/speex-resampler-wasm` 0.3.0, the float SIMD build. Each cell is the largest difference, in steps of 32,768, and how far the difference is below the sound. Run `bun run compare` to get them.

| kHz, voice | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 24 to 8, a | 1, 92 dB | 1, 90 dB | 1, 90 dB | 1, 90 dB | 1, 89 dB |
| 24 to 8, b | 1, 91 dB | 1, 89 dB | 1, 88 dB | 1, 89 dB | 1, 87 dB |
| 24 to 16, a | 1, 97 dB | 1, 93 dB | 1, 92 dB | 1, 88 dB | 1, 92 dB |
| 24 to 16, b | 1, 96 dB | 1, 92 dB | 1, 90 dB | 1, 87 dB | 1, 90 dB |
| 8 to 16, a | 1, 97 dB | 1, 94 dB | 1, 93 dB | 1, 93 dB | 1, 93 dB |
| 8 to 16, b | 1, 97 dB | 1, 91 dB | 1, 92 dB | 1, 90 dB | 1, 91 dB |
| 16 to 24, a | 1, 99 dB | 1, 95 dB | 1, 94 dB | 1, 92 dB | 1, 94 dB |
| 16 to 24, b | 1, 98 dB | 1, 92 dB | 1, 92 dB | 1, 91 dB | 1, 93 dB |

| kHz, sound | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 to 16, voice | 1, 92 dB | 1, 90 dB | 1, 90 dB | 1, 90 dB | 1, 89 dB |
| 48 to 16, noise | 1, 93 dB | 1, 90 dB | 1, 89 dB | 1, 91 dB | 1, 90 dB |
| 48 to 8, voice | 1, 95 dB | 1, 91 dB | 1, 88 dB | 1, 90 dB | 1, 110 dB |
| 48 to 8, noise | 1, 89 dB | 1, 89 dB | 1, 88 dB | 1, 87 dB | 1, 106 dB |
| 16 to 48, voice | 1, 99 dB | 1, 97 dB | 1, 95 dB | 1, 93 dB | 1, 95 dB |
| 16 to 48, noise | 1, 102 dB | 1, 97 dB | 1, 96 dB | 1, 95 dB | 1, 97 dB |
| 44.1 to 8, voice | 1, 93 dB | 1, 92 dB | 1, 91 dB | 1, 89 dB | 1, 110 dB |
| 44.1 to 8, noise | 1, 89 dB | 1, 89 dB | 1, 88 dB | 1, 87 dB | 1, 107 dB |
| 44.1 to 48, voice | 1, 97 dB | 1, 93 dB | 1, 92 dB | 1, 91 dB | 1, 93 dB |
| 44.1 to 48, noise | 1, 101 dB | 1, 97 dB | 1, 96 dB | 1, 95 dB | 1, 97 dB |
| 48 to 44.1, voice | 1, 97 dB | 1, 93 dB | 1, 92 dB | 1, 90 dB | 1, 93 dB |
| 48 to 44.1, noise | 1, 100 dB | 1, 97 dB | 1, 96 dB | 1, 94 dB | 1, 97 dB |

- A difference of 1 step is the last bit of a sample, which rounded the other way.
- **The limit of 1 step is measured, not proven.** In 64 million samples of loud noise, none was further away. The hardest input is noise with every sample at full scale and a random sign. There, about 1 sample in 50,000 is 2 steps away at worst, and none is further. A test checks this too.
- 300 random sequences of calls do the same to both: samples and floats, one channel and three, strides, new rates, new qualities, resets. Counts, latencies and sound are the same.
- A-law and mu-law are the same as `alawmulaw` for all 256 codes and all 65,536 samples.

What differs from Speex, and why:

- **The integer taps are rounded to 19 or 20 bits.** For sound, the error is smaller than that of the 16-bit output.
- **Float sums are added in another order**, so their last bits differ. Quality 9 and 10 use 32-bit sums, where Speex uses 64-bit ones.
- **A reset clears every channel.** Speex clears only the first part of its memory, so with two channels some old sound stays in the second one.
- **When the output is full, `in_len` can be a few samples off.** Speex works in blocks of 160 samples. The sound is the same if you go on from where it stopped.
- **Speex's fixed-point build is not a reference.** It can overflow.

For a negative sample exactly between two codes, `alawmulaw` and this package take the larger one. The [ITU's own code](https://github.com/openitu/STL/blob/dev/src/g711/g711.c) takes the smaller one. Both are as close.

## Speed

Microseconds for 20 ms of sound, on an Apple M1 with 8 GB. Each number is a median. Both sides copy samples in and out, into arrays that are used again. Run `bun run bench` to get them.

The first number is Speex or `alawmulaw`, and the second is this package.

| Phone rates, kHz | Quality | workerd | Node 26 | Bun 1.5 | Gain in workerd |
| --- | ---: | ---: | ---: | ---: | ---: |
| 24 to 8 | 3 | 3.97, **1.52** | 2.94, **1.54** | 2.90, **1.35** | 2.6x |
| 24 to 8 | 5 | 7.00, **1.99** | 5.21, **1.96** | 5.12, **1.50** | 3.5x |
| 24 to 8 | 8 | 14.28, **4.08** | 12.39, **4.20** | 12.19, **3.05** | 3.5x |
| 24 to 16 | 3 | 4.00, **1.59** | 2.92, **1.62** | 2.92, **1.48** | 2.5x |
| 24 to 16 | 5 | 6.25, **2.47** | 4.70, **2.63** | 4.76, **2.36** | 2.5x |
| 24 to 16 | 8 | 13.78, **4.59** | 10.04, **4.34** | 10.12, **3.49** | 3.0x |
| 8 to 16 | 3 | 2.99, **1.06** | 2.24, **1.15** | 2.17, **0.98** | 2.8x |
| 8 to 16 | 5 | 4.24, **1.49** | 3.11, **1.68** | 3.03, **1.63** | 2.8x |
| 8 to 16 | 8 | 8.32, **2.70** | 6.53, **3.00** | 6.42, **2.35** | 3.1x |
| 16 to 24 | 3 | 4.50, **1.56** | 3.34, **1.66** | 3.19, **1.46** | 2.9x |
| 16 to 24 | 5 | 7.50, **2.28** | 6.25, **2.47** | 6.11, **2.45** | 3.3x |
| 16 to 24 | 8 | 12.48, **4.24** | 9.82, **4.46** | 9.69, **3.51** | 2.9x |
| 24 to 8, then mu-law | 5 | 7.35, **2.00** | 5.51, **1.96** | 5.43, **1.52** | 3.7x |

| Codecs | workerd | Node 26 | Bun 1.5 | Gain in workerd |
| --- | ---: | ---: | ---: | ---: |
| mu-law encode, a frame of 160 | 0.33, **0.07** | 0.31, **0.07** | 0.26, **0.06** | 4.7x |
| mu-law decode, a frame of 160 | 0.24, **0.06** | 0.24, **0.06** | 0.27, **0.05** | 4.0x |
| A-law encode, a frame of 160 | 0.35, **0.07** | 0.40, **0.07** | 0.31, **0.05** | 5.0x |
| A-law decode, a frame of 160 | 0.34, **0.06** | 0.34, **0.06** | 0.33, **0.04** | 5.7x |
| mu-law encode, 8,000 samples | 17.64, **2.00** | 17.51, **1.96** | 14.43, **1.83** | 8.8x |
| mu-law decode, 8,000 samples | 12.48, **1.30** | 12.46, **1.32** | 15.24, **1.26** | 9.6x |
| A-law encode, 8,000 samples | 19.76, **2.00** | 22.11, **1.99** | 17.97, **1.84** | 9.9x |
| A-law decode, 8,000 samples | 19.38, **1.30** | 19.16, **1.33** | 18.77, **1.21** | 14.9x |

| Other rates in `workerd`, kHz | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 to 16 | 2.3, **1.9** | 9.0, **2.9** | 14.0, **3.8** | 28.2, **8.2** | 97.8, **12.7** |
| 48 to 8 | 2.1, **1.0** | 8.8, **2.9** | 14.7, **4.2** | 34.0, **7.8** | 109.6, **24.0** |
| 16 to 48 | 4.2, **3.1** | 8.8, **3.8** | 12.7, **5.2** | 25.0, **8.3** | 74.8, **12.7** |
| 44.1 to 8 | 6.5, **1.0** | 38.0, **3.4** | 67.3, **4.8** | 137.7, **8.5** | 220.7, **22.9** |
| 44.1 to 48 | 10.1, **3.9** | 36.7, **4.4** | 60.7, **6.1** | 125.9, **10.2** | 231.5, **15.7** |
| 48 to 44.1 | 9.3, **3.6** | 39.2, **6.1** | 62.0, **7.3** | 130.4, **10.7** | 233.6, **16.0** |

- **The gain comes from the design, not from Blood.** In the experiment, the same algorithm in C was as fast.
- **Give the codecs an array to fill.** Without one they make a new array, which costs about 0.2 us in V8. That is more than the conversion.
- **Tried, and not worth it:** Binaryen's optimizer changes nothing that can be measured. Two half-width multiplications for each eight taps, which ARM can join with the sum, are a little slower than the one instruction here. So is rounding four outputs at once.

## Other resamplers

The same job for each: 16-bit samples in and out, in frames of 20 ms. The times are microseconds for a frame. "Loss" is the level at 3,400 Hz, the edge of the phone band. "Added" is the loudest thing that was not in the input, such as aliases. About -91 dB is the rounding to 16 bits. "Delay" is the longest that sound stays inside.

| 24 to 8 kHz | workerd | Node 26 | Loss | Added | Delay |
| --- | ---: | ---: | ---: | ---: | ---: |
| **bloodsample, quality 5** | **2.0** | **2.0** | 0.00 dB | -91 dB | 5.0 ms |
| Speex, quality 5 | 7.0 | 5.2 | 0.00 dB | -93 dB | 5.0 ms |
| rubato, MQ | 144.0 | 88.8 | 0.00 dB | -91 dB | 10.0 ms |
| rubato, HQ | 211.7 | 132.9 | 0.00 dB | -91 dB | 15.0 ms |
| Blood's audio package | 62.0 | 62.1 | 0.00 dB | -94 dB | 6.0 ms |
| @audio/resample-polyphase | 19.6 | 19.9 | 0.01 dB | -55 dB | 2.0 ms |
| wave-resampler, cubic | 77.0 | 73.8 | 0.93 dB | -10 dB | 0.0 ms |
| libsamplerate, fastest | cannot run | 33.5 | 8.79 dB | -92 dB | 2.4 ms |
| libsamplerate, medium | cannot run | 76.3 | 0.01 dB | -93 dB | 5.8 ms |
| SoXR, MQ | cannot run | 5.2 | 0.00 dB | -89 dB | 73.4 ms |
| SoXR, HQ | cannot run | 5.4 | 0.00 dB | -89 dB | 72.7 ms |
| speex-resampler, quality 5 | cannot run | 30.4 | 0.00 dB | -93 dB | 5.0 ms |

| 8 to 16 kHz | workerd | Node 26 | Loss | Added | Delay |
| --- | ---: | ---: | ---: | ---: | ---: |
| **bloodsample, quality 5** | **1.5** | **1.7** | 0.00 dB | -92 dB | 5.0 ms |
| Speex, quality 5 | 4.2 | 3.1 | 0.00 dB | -92 dB | 5.0 ms |
| rubato, MQ | 105.8 | 66.4 | 0.00 dB | -89 dB | 10.2 ms |
| rubato, HQ | 150.8 | 93.8 | 0.00 dB | -89 dB | 15.2 ms |
| Blood's audio package | 26.9 | 25.1 | 0.00 dB | -81 dB | 4.0 ms |
| @audio/resample-polyphase | 14.4 | 14.4 | 0.01 dB | -56 dB | 2.0 ms |
| wave-resampler, cubic | 63.3 | 61.7 | 6.57 dB | -7 dB | 0.1 ms |
| libsamplerate, fastest | cannot run | 25.8 | 8.79 dB | -90 dB | 2.5 ms |
| libsamplerate, medium | cannot run | 54.2 | 0.01 dB | -91 dB | 5.9 ms |
| SoXR, MQ | cannot run | 3.2 | 0.00 dB | -88 dB | 117.3 ms |
| SoXR, HQ | cannot run | 3.3 | 0.00 dB | -88 dB | 115.0 ms |
| speex-resampler, quality 5 | cannot run | 16.6 | 0.00 dB | -92 dB | 5.0 ms |

| 44.1 to 48 kHz | workerd | Node 26 |
| --- | ---: | ---: |
| **bloodsample, quality 5** | **6.0** | **5.8** |
| Speex, quality 5 | 60.7 | 55.4 |
| rubato, MQ | 310.6 | 205.4 |
| rubato, HQ | 446.4 | 290.8 |
| Blood's audio package | 80.3 | 76.0 |
| @audio/resample-polyphase | 37.2 | 38.1 |
| wave-resampler, cubic | 185.9 | 183.7 |
| libsamplerate, fastest | cannot run | 83.3 |
| libsamplerate, medium | cannot run | 171.0 |
| SoXR, MQ | cannot run | 16.9 |
| SoXR, HQ | cannot run | 21.4 |
| speex-resampler, quality 5 | cannot run | 76.5 |

- Those that cannot run in `workerd` compile their WASM from bytes, which Workers do not allow. With a build step of your own some of them could.
- rubato and SoXR have sharper filters than Speex at quality 5. From 24 to 8 kHz, a tone at 3,800 Hz loses 3 dB in SoXR, 6 to 9 dB in rubato and 18 dB here. A phone line does not carry that part.
- `wave-resampler` has no streams, so each frame starts from nothing. On a whole file it does better: a tone at 1,000 Hz then has -36 dB added to it from 24 to 8 kHz, and -14 dB in frames.
- Libraries that work in floats get a plain loop on each side to convert the samples.
- rubato is `@pipedog/resampler-wasm`. "Blood's audio package" is `MonoResampler` from `audio` 0.0.27.

Run `SET=libraries bun run bench` for the times, and `node bench/quality.ts` for the rest.

## Not tested

- No real phone call has used it.
- No person has listened to it. All judgements are from numbers.
- **The speed on x86.** All tests pass on x86-64 Linux in Node, Bun and `workerd`, but in an emulation on this Mac, where times mean nothing. Cloudflare's servers are x86. On a real x86 machine with Docker, `tools/x86.sh tools/bench.sh` gives the numbers.
- The Blood package was tested on ARM only. On x86 only the WebAssembly was.
- The two voices are from macOS, not from callers.
- It ran in `workerd` on this Mac, not on Cloudflare itself.

## Work on it

You need [Blood](https://github.com/anomalyco/blood) and [Bun](https://bun.sh). `package.blood` pins Blood 0.0.27. To build the WASM you also need [wasi-sdk 35](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35), in `.toolchain/wasi-sdk` or in the folder that `WASI_SDK` names. A built `bloodsample.wasm` is in the repository, so the tests do not need it.

```sh
bun run test         # every test: Blood, Node, Bun and workerd
bun run test:x86     # the same on x86-64 Linux, without Blood's own. Needs Docker
bun run build:wasm   # packages/bloodsample/bloodsample.wasm
bun install && bun run build   # the JavaScript of the package
bun run compare      # the tables against Speex
bun run bench        # the phone rates and codecs. SET=other and SET=libraries for the rest
node bench/quality.ts   # what other resamplers do to the sound
```

The first experiment was written for Blood 0.0.25. Its code needed no change for 0.0.27. The build did: 0.0.27 warns that the Clang in wasi-sdk 35 can miscompile loops that it turns into SIMD by itself. `tools/clang` switches that off, and the loops that matter are written as SIMD by hand. The warning still shows, because it looks only at the version.

The tests on x86 found two mistakes in the code that Bun 1.5 makes there. One is in a minimum or maximum of floats: 26,900 came out as 8,192. The build refuses a module that has one. The other is in the blend of the float method, which is kept in a function of its own for that reason.

## License

BSD, the license of SpeexDSP. The resampler is derived from `libspeexdsp/resample.c` by Jean-Marc Valin and Thorvald Natvig. [LICENSE](LICENSE) has their notice, and the one of Blood's standard library, parts of which are in the WASM file.
