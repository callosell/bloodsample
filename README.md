# bloodsample

The resampler of [SpeexDSP](https://github.com/xiph/speexdsp), rewritten in [Blood](https://github.com/anomalyco/blood), and G.711 A-law and mu-law. It is a Blood package, and a WebAssembly package for Cloudflare Workers, Node and Bun.

> **Not for production yet.** Blood is pre-alpha: the language and its compiler change every few days. No real call has used this, and no person has listened to it.

- Speex's whole resampler API: any rates, qualities 0 to 10, 16-bit and float samples, more than one channel, and new rates in the middle of a stream.
- Speex's samples: every one is the same number as in the Speex build that it was made from, at every quality, on ARM and on x86.
- About twice as fast as Speex for phone rates, on an Apple M1.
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

Floats give another last bit when they are added in another order. So this does every multiplication and every addition of Speex, in Speex's order. It is faster because of what it does at the same time.

- **Eight outputs side by side.** Speex adds up one output in one chain, where each addition waits for the one before. Here eight chains run next to each other. They keep the processor busy, and none of them changes.
- **Shared loads.** Outputs that have the same taps, or need the same samples, load them once. This helps most in `workerd`, which checks the bounds of memory in code for each load.
- **Zeros around each row of taps.** The eight outputs start at different samples. With the zeros they can all run over the same ones, because a product with zero leaves a sum as it was.
- **The numbers of a table in the order in which they are used.** For ratios such as 44.1 to 48 kHz, Speex jumps through its table.
- **A-law and mu-law are one kernel.** They differ in small tables. The highest bit of a sample comes from two lookups, and no code branches.

An earlier version used 16-bit integers. It was a little faster for phone rates and much faster from 44.1 to 48 kHz, but up to 1 step of 32,768 away from Speex. It is in the history of this repository, at commit `a0e0c10`.

## Compared with Speex

The reference is `@echogarden/speex-resampler-wasm` 0.3.0, the float SIMD build. This counts two voices and loud noise, at all eleven qualities. Run `bun run compare` to do it again.

| kHz | Samples compared | Different |
| --- | ---: | ---: |
| 24 to 8 | 528,000 | 0 |
| 24 to 16 | 1,056,000 | 0 |
| 8 to 16 | 3,168,000 | 0 |
| 16 to 24 | 2,376,000 | 0 |
| 48 to 24 | 792,000 | 0 |
| 24 to 48 | 3,168,000 | 0 |
| 48 to 16 | 528,000 | 0 |
| 16 to 48 | 4,752,000 | 0 |
| 48 to 8 | 264,000 | 0 |
| 8 to 48 | 9,504,000 | 0 |
| 44.1 to 8 | 287,364 | 0 |
| 44.1 to 16 | 574,695 | 0 |
| 44.1 to 48 | 1,724,085 | 0 |
| 48 to 44.1 | 1,455,300 | 0 |
| **All** | **30,177,444** | **0** |

- 300 random sequences of calls do the same to both: samples and floats, one channel to three, strides, new rates, new qualities, resets. Every count, every latency and every sample is the same.
- A-law and mu-law are the same as `alawmulaw` for all 256 codes and all 65,536 samples.
- Another build of Speex can have other last bits. Its code for ARM adds in another order, for example.

What still differs from Speex, and why:

- **A reset clears every channel.** Speex clears only the first part of its memory, so with two channels some old sound stays in the second one.
- **When the output is full, `in_len` can be a few samples off.** Speex works in blocks of 160 samples. The sound is the same if you go on from where it stopped.
- **Input that is infinite or not a number** can spoil a few more outputs than in Speex.

For a negative sample exactly between two codes, `alawmulaw` and this package take the larger one. The [ITU's own code](https://github.com/openitu/STL/blob/dev/src/g711/g711.c) takes the smaller one. Both are as close.

## Speed

Microseconds for 20 ms of sound, on an Apple M1 with 8 GB. Each number is a median. Both sides copy samples in and out, into arrays that are used again. Run `bun run bench` to get them.

The first number is Speex or `alawmulaw`, and the second is this package.

| Phone rates, kHz | Quality | workerd | Node 26 | Bun 1.5 | Gain in workerd |
| --- | ---: | ---: | ---: | ---: | ---: |
| 24 to 8 | 3 | 4.08, **2.17** | 2.98, **1.68** | 2.99, **1.57** | 1.9x |
| 24 to 8 | 5 | 7.14, **3.18** | 5.16, **2.39** | 5.24, **2.30** | 2.2x |
| 24 to 8 | 8 | 14.70, **5.76** | 12.26, **4.37** | 12.34, **4.32** | 2.6x |
| 24 to 16 | 3 | 4.16, **2.66** | 2.91, **2.03** | 2.87, **1.87** | 1.6x |
| 24 to 16 | 5 | 6.50, **3.57** | 4.74, **2.76** | 4.74, **2.58** | 1.8x |
| 24 to 16 | 8 | 14.40, **6.13** | 10.19, **4.84** | 10.44, **4.65** | 2.3x |
| 8 to 16 | 3 | 3.06, **1.84** | 2.24, **1.51** | 2.15, **1.34** | 1.7x |
| 8 to 16 | 5 | 4.41, **2.50** | 3.09, **1.97** | 3.11, **1.82** | 1.8x |
| 8 to 16 | 8 | 8.48, **4.16** | 6.52, **3.14** | 6.42, **2.99** | 2.0x |
| 16 to 24 | 3 | 4.68, **2.86** | 3.35, **2.26** | 3.26, **2.11** | 1.6x |
| 16 to 24 | 5 | 8.00, **3.75** | 6.24, **2.97** | 6.25, **2.78** | 2.1x |
| 16 to 24 | 8 | 12.69, **6.37** | 9.77, **4.89** | 9.71, **4.55** | 2.0x |
| 24 to 8, then mu-law | 5 | 7.80, **3.29** | 5.55, **2.45** | 5.55, **2.36** | 2.4x |

| Codecs | workerd | Node 26 | Bun 1.5 | Gain in workerd |
| --- | ---: | ---: | ---: | ---: |
| mu-law encode, a frame of 160 | 0.34, **0.07** | 0.31, **0.07** | 0.26, **0.06** | 4.9x |
| mu-law decode, a frame of 160 | 0.25, **0.06** | 0.24, **0.06** | 0.28, **0.05** | 4.2x |
| A-law encode, a frame of 160 | 0.37, **0.07** | 0.40, **0.07** | 0.32, **0.06** | 5.3x |
| A-law decode, a frame of 160 | 0.36, **0.06** | 0.34, **0.06** | 0.34, **0.04** | 6.0x |
| mu-law encode, 8,000 samples | 18.36, **2.04** | 17.54, **1.98** | 15.50, **1.94** | 9.0x |
| mu-law decode, 8,000 samples | 13.00, **1.35** | 12.76, **1.32** | 16.22, **1.28** | 9.6x |
| A-law encode, 8,000 samples | 20.00, **2.16** | 22.12, **1.98** | 19.06, **1.90** | 9.3x |
| A-law decode, 8,000 samples | 19.76, **1.34** | 19.16, **1.33** | 18.88, **1.26** | 14.7x |

| Other rates in `workerd`, kHz | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 to 16 | 2.3, **1.8** | 9.4, **4.2** | 14.4, **6.1** | 28.8, **11.0** | 98.0, **33.3** |
| 48 to 8 | 2.2, **1.4** | 9.0, **3.8** | 14.8, **5.9** | 34.0, **10.7** | 112.1, **33.3** |
| 16 to 48 | 4.2, **2.7** | 9.0, **5.1** | 13.0, **7.1** | 25.0, **12.2** | 76.0, **36.7** |
| 44.1 to 8 | 6.6, **4.0** | 38.0, **13.5** | 68.6, **21.8** | 138.6, **40.8** | 223.7, **125.9** |
| 44.1 to 48 | 10.4, **7.8** | 37.4, **18.7** | 62.0, **27.6** | 128.5, **49.9** | 245.4, **147.3** |
| 48 to 44.1 | 9.7, **7.6** | 40.3, **19.4** | 63.2, **27.0** | 133.0, **48.9** | 239.2, **145.0** |

- **The gain comes from the design, not from Blood.** The same could be written in C.
- **Give the codecs an array to fill.** Without one they make a new array, which costs about 0.2 us in V8. That is more than the conversion.
- **Near the limit for equal samples.** On this M1 a step of the eight chains takes about 4.4 cycles from 24 to 8 kHz, and its sixteen operations need at least 4.
- **Tried, and not worth it:** rounding four outputs at a time was slower than one by one. On the version with integers, Binaryen's optimizer changed nothing that can be measured.

## Other resamplers

The same job for each: 16-bit samples in and out, in frames of 20 ms. The times are microseconds for a frame. "Loss" is the level at 3,400 Hz, the edge of the phone band. "Added" is the loudest thing that was not in the input, such as aliases. About -91 dB is the rounding to 16 bits. "Delay" is the longest that sound stays inside.

| 24 to 8 kHz | workerd | Node 26 | Loss | Added | Delay |
| --- | ---: | ---: | ---: | ---: | ---: |
| **bloodsample, quality 5** | **3.4** | **2.6** | 0.00 dB | -93 dB | 5.0 ms |
| Speex, quality 5 | 7.3 | 5.3 | 0.00 dB | -93 dB | 5.0 ms |
| rubato, MQ | 150.9 | 89.2 | 0.00 dB | -91 dB | 10.0 ms |
| rubato, HQ | 222.2 | 133.2 | 0.00 dB | -91 dB | 15.0 ms |
| Blood's audio package | 62.0 | 62.4 | 0.00 dB | -94 dB | 6.0 ms |
| @audio/resample-polyphase | 20.8 | 20.3 | 0.01 dB | -55 dB | 2.0 ms |
| wave-resampler, cubic | 82.1 | 74.6 | 0.93 dB | -10 dB | 0.0 ms |
| libsamplerate, fastest | cannot run | 33.7 | 8.79 dB | -92 dB | 2.4 ms |
| libsamplerate, medium | cannot run | 77.4 | 0.01 dB | -93 dB | 5.8 ms |
| SoXR, MQ | cannot run | 5.2 | 0.00 dB | -89 dB | 73.2 ms |
| SoXR, HQ | cannot run | 5.5 | 0.00 dB | -89 dB | 72.6 ms |
| speex-resampler, quality 5 | cannot run | 30.6 | 0.00 dB | -93 dB | 5.0 ms |

| 8 to 16 kHz | workerd | Node 26 | Loss | Added | Delay |
| --- | ---: | ---: | ---: | ---: | ---: |
| **bloodsample, quality 5** | **2.8** | **2.0** | 0.00 dB | -92 dB | 5.0 ms |
| Speex, quality 5 | 4.8 | 3.1 | 0.00 dB | -92 dB | 5.0 ms |
| rubato, MQ | 116.1 | 66.6 | 0.00 dB | -89 dB | 10.2 ms |
| rubato, HQ | 156.6 | 94.1 | 0.00 dB | -89 dB | 15.2 ms |
| Blood's audio package | 27.4 | 25.2 | 0.00 dB | -81 dB | 4.0 ms |
| @audio/resample-polyphase | 15.4 | 14.2 | 0.01 dB | -56 dB | 2.0 ms |
| wave-resampler, cubic | 67.3 | 62.4 | 6.57 dB | -7 dB | 0.1 ms |
| libsamplerate, fastest | cannot run | 25.9 | 8.79 dB | -90 dB | 2.5 ms |
| libsamplerate, medium | cannot run | 54.5 | 0.01 dB | -91 dB | 5.9 ms |
| SoXR, MQ | cannot run | 3.3 | 0.00 dB | -88 dB | 117.0 ms |
| SoXR, HQ | cannot run | 3.4 | 0.00 dB | -88 dB | 114.8 ms |
| speex-resampler, quality 5 | cannot run | 16.7 | 0.00 dB | -92 dB | 5.0 ms |

| 44.1 to 48 kHz | workerd | Node 26 |
| --- | ---: | ---: |
| **bloodsample, quality 5** | **26.9** | **19.9** |
| Speex, quality 5 | 62.0 | 55.7 |
| rubato, MQ | 371.1 | 206.1 |
| rubato, HQ | 467.9 | 291.6 |
| Blood's audio package | 83.6 | 76.1 |
| @audio/resample-polyphase | 40.3 | 38.4 |
| wave-resampler, cubic | 204.6 | 186.2 |
| libsamplerate, fastest | cannot run | 83.3 |
| libsamplerate, medium | cannot run | 171.6 |
| SoXR, MQ | cannot run | 16.9 |
| SoXR, HQ | cannot run | 21.5 |
| speex-resampler, quality 5 | cannot run | 77.6 |

- It is the fastest here for the phone rates. From 44.1 to 48 kHz SoXR at MQ is faster.
- Those that cannot run in `workerd` compile their WASM from bytes, which Workers do not allow. With a build step of your own some of them could.
- rubato and SoXR have sharper filters than Speex at quality 5. From 24 to 8 kHz, a tone at 3,800 Hz loses 3 dB in SoXR, 6 to 9 dB in rubato and 18 dB here. A phone line does not carry that part.
- `wave-resampler` has no streams, so each frame starts from nothing. On a whole file it does better: a tone at 1,000 Hz then has -36 dB added to it from 24 to 8 kHz, and -14 dB in frames.
- Libraries that work in floats get a plain loop on each side to convert the samples.
- rubato is `@pipedog/resampler-wasm`. "Blood's audio package" is `MonoResampler` from `audio` 0.0.27.

Run `SET=libraries bun run bench` for the times, and `node bench/quality.ts` for the rest.

## Not tested

- **The speed on x86.** All tests pass on x86-64 Linux in Node, Bun and `workerd`, but in an emulation on this Mac, where times mean nothing. Cloudflare's servers are x86. On a real x86 machine with Docker, `tools/x86.sh tools/bench.sh` gives the numbers.
- No real phone call has used it.
- No person has listened to it. The samples are Speex's, but the A-law and mu-law around them are only checked by numbers.
- It ran in `workerd` on this Mac, not on Cloudflare itself.
- The Blood package was tested on ARM only. On x86 only the WebAssembly was.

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

The build refuses a module with a minimum or maximum of floats. Bun 1.5 compiled one of them wrongly on x86, so that 26,900 came out as 8,192. The tests on x86 found it.

## License

BSD, the license of SpeexDSP. The resampler is derived from `libspeexdsp/resample.c` by Jean-Marc Valin and Thorvald Natvig. [LICENSE](LICENSE) has their notice, and the one of Blood's standard library, parts of which are in the WASM file.
