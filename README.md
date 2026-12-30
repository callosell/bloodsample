# bloodsample

The resampler of [SpeexDSP](https://github.com/xiph/speexdsp), rewritten in [Blood](https://github.com/anomalyco/blood), and G.711 A-law and mu-law. It is a Blood package, and a WebAssembly package for Cloudflare Workers, Node and Bun.

> **Not for production yet.** Blood is pre-alpha: the language and its compiler change every few days. No real call has used this, and no person has listened to it.

- Speex's whole resampler API: any rates, qualities 0 to 10, 16-bit and float samples, more than one channel, and new rates in the middle of a stream.
- Speex's quality: at most 1 step of 32,768 away from Speex in every test.
- Faster than Speex for phone rates, and for most others.
- A-law and mu-law, sixteen samples at a time.

| Folder | What is in it |
| --- | --- |
| `src/` | The Blood code. Each file has its tests beside it, in `*_tests.blood`. |
| `packages/bloodsample/` | The WebAssembly package for JavaScript. [Its README](packages/bloodsample/README.md) says how to use it. |
| `tests/` | The package against Speex and `alawmulaw`, in Node, Bun and `workerd`. |
| `bench/` | The speed of both. |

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

- **Simple ratios use integers.** One instruction multiplies eight samples, where floats do four. This covers 24 to 8, 8 to 16, 48 to 16 kHz and others, up to 512 taps. Each tap has 19 bits. The sixteen in the middle are too large for that, so their upper parts have a small table of their own.
- **Overflow is checked for each filter.** A sum of 32 bits has room for some taps and not for others. When a filter is made, its taps are added up as the worst input would. If a sum could overflow, the filter uses floats. A test shows that the phone filters of quality 0 to 8 all fit.
- **All other filters use floats**, as Speex does: long ones, and ratios such as 44.1 to 48 kHz, which need Speex's cubic between the rows of its table.
- **A-law and mu-law are one kernel.** They differ in four tables of sixteen bytes. The highest bit of a sample comes from two lookups, and no code branches.

## Compared with Speex

The reference is `@echogarden/speex-resampler-wasm` 0.3.0, the float SIMD build. Each cell is the largest difference, in steps of 32,768, and how far the difference is below the sound. Run `bun run compare` to get them.

| kHz, voice | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 24 to 8, a | 1, 92 dB | 1, 90 dB | 1, 90 dB | 1, 88 dB | 1, 111 dB |
| 24 to 8, b | 1, 91 dB | 1, 89 dB | 1, 88 dB | 1, 87 dB | 1, 112 dB |
| 24 to 16, a | 1, 97 dB | 1, 93 dB | 1, 92 dB | 1, 88 dB | 1, 89 dB |
| 24 to 16, b | 1, 96 dB | 1, 91 dB | 1, 90 dB | 1, 87 dB | 1, 87 dB |
| 8 to 16, a | 1, 97 dB | 1, 94 dB | 1, 93 dB | 1, 93 dB | 1, 91 dB |
| 8 to 16, b | 1, 97 dB | 1, 91 dB | 1, 92 dB | 1, 90 dB | 1, 88 dB |
| 16 to 24, a | 1, 99 dB | 1, 95 dB | 1, 94 dB | 1, 92 dB | 1, 93 dB |
| 16 to 24, b | 1, 98 dB | 1, 92 dB | 1, 92 dB | 1, 91 dB | 1, 91 dB |

| kHz, sound | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 to 16, voice | 1, 92 dB | 1, 90 dB | 1, 90 dB | 1, 88 dB | 1, 111 dB |
| 48 to 16, noise | 1, 93 dB | 1, 90 dB | 1, 89 dB | 1, 88 dB | 1, 110 dB |
| 48 to 8, voice | 1, 95 dB | 1, 87 dB | 1, 86 dB | 1, 111 dB | 1, 110 dB |
| 48 to 8, noise | 1, 89 dB | 1, 86 dB | 1, 85 dB | 1, 104 dB | 1, 106 dB |
| 16 to 48, voice | 1, 99 dB | 1, 97 dB | 1, 95 dB | 1, 93 dB | 1, 93 dB |
| 16 to 48, noise | 1, 102 dB | 1, 97 dB | 1, 96 dB | 1, 95 dB | 1, 94 dB |
| 44.1 to 8, voice | 1, 110 dB | 1, 107 dB | 1, 105 dB | 1, 105 dB | 1, 109 dB |
| 44.1 to 8, noise | 1, 108 dB | 1, 106 dB | 1, 105 dB | 1, 103 dB | 1, 106 dB |
| 44.1 to 48, voice | 1, 111 dB | 1, 109 dB | 1, 108 dB | 1, 107 dB | 1, 110 dB |
| 44.1 to 48, noise | 1, 115 dB | 1, 113 dB | 1, 112 dB | 1, 111 dB | 1, 114 dB |
| 48 to 44.1, voice | 1, 112 dB | 1, 108 dB | 1, 108 dB | 1, 107 dB | 1, 110 dB |
| 48 to 44.1, noise | 1, 114 dB | 1, 113 dB | 1, 112 dB | 1, 111 dB | 1, 113 dB |

- A difference of 1 step is the last bit of a sample, which rounded the other way.
- 300 random sequences of calls do the same to both: samples and floats, one channel and three, strides, new rates, new qualities, resets. Counts, latencies and sound are the same.
- A-law and mu-law are the same as `alawmulaw` for all 256 codes and all 65,536 samples.

What differs from Speex, and why:

- **The integer taps are rounded to 19 bits.** The error is smaller than that of the 16-bit output.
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
| 24 to 8 | 3 | 3.97, **1.82** | 2.93, **1.49** | 2.88, **1.33** | 2.2x |
| 24 to 8 | 5 | 7.00, **2.62** | 5.14, **2.07** | 5.09, **1.92** | 2.7x |
| 24 to 8 | 8 | 14.28, **6.37** | 12.15, **4.30** | 12.08, **4.27** | 2.2x |
| 24 to 16 | 3 | 4.00, **2.42** | 2.89, **1.89** | 2.84, **1.76** | 1.7x |
| 24 to 16 | 5 | 6.25, **3.13** | 4.68, **2.48** | 4.61, **2.29** | 2.0x |
| 24 to 16 | 8 | 13.78, **5.00** | 10.00, **3.95** | 9.96, **3.69** | 2.8x |
| 8 to 16 | 3 | 2.99, **1.87** | 2.23, **1.45** | 2.11, **1.44** | 1.6x |
| 8 to 16 | 5 | 4.25, **2.42** | 3.07, **1.91** | 3.01, **1.84** | 1.8x |
| 8 to 16 | 8 | 8.32, **5.20** | 6.48, **3.63** | 6.37, **3.71** | 1.6x |
| 16 to 24 | 3 | 4.42, **2.73** | 3.32, **2.11** | 3.17, **2.10** | 1.6x |
| 16 to 24 | 5 | 7.50, **3.57** | 6.20, **2.79** | 6.06, **2.69** | 2.1x |
| 16 to 24 | 8 | 12.50, **7.65** | 9.71, **5.36** | 9.56, **5.51** | 1.6x |
| 24 to 8, then mu-law | 5 | 7.35, **2.68** | 5.50, **2.10** | 5.42, **1.96** | 2.7x |

| Codecs | workerd | Node 26 | Bun 1.5 | Gain in workerd |
| --- | ---: | ---: | ---: | ---: |
| mu-law encode, a frame of 160 | 0.33, **0.10** | 0.31, **0.09** | 0.29, **0.08** | 3.3x |
| mu-law decode, a frame of 160 | 0.24, **0.08** | 0.24, **0.08** | 0.27, **0.06** | 3.0x |
| A-law encode, a frame of 160 | 0.35, **0.10** | 0.37, **0.09** | 0.31, **0.07** | 3.5x |
| A-law decode, a frame of 160 | 0.34, **0.08** | 0.34, **0.07** | 0.33, **0.06** | 4.2x |
| mu-law encode, 8,000 samples | 17.64, **2.29** | 17.38, **2.18** | 15.11, **1.82** | 7.7x |
| mu-law decode, 8,000 samples | 12.75, **1.29** | 12.49, **1.41** | 15.20, **1.20** | 9.9x |
| A-law encode, 8,000 samples | 19.60, **2.17** | 22.00, **2.06** | 17.53, **1.63** | 9.0x |
| A-law decode, 8,000 samples | 19.38, **1.21** | 19.19, **1.25** | 18.52, **1.11** | 16.0x |

| Other rates in `workerd`, kHz | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 to 16 | 2.2, **2.1** | 9.0, **3.5** | 14.0, **5.1** | 28.6, **12.0** | 97.9, **33.3** |
| 48 to 8 | 2.1, **1.1** | 8.8, **4.0** | 14.6, **6.1** | 33.3, **20.4** | 108.0, **32.0** |
| 16 to 48 | 4.2, **4.2** | 8.7, **5.2** | 12.5, **7.0** | 24.5, **14.6** | 74.0, **21.0** |
| 44.1 to 8 | 6.4, **4.5** | 38.0, **17.3** | 67.3, **27.0** | 136.4, **52.0** | 217.4, **80.0** |
| 44.1 to 48 | 10.0, **10.7** | 36.0, **25.5** | 61.1, **40.0** | 126.2, **67.3** | 229.4, **97.8** |
| 48 to 44.1 | 9.4, **10.0** | 38.8, **26.0** | 61.1, **40.0** | 127.9, **66.0** | 231.5, **97.9** |

- **The gain comes from the design, not from Blood.** In the experiment, the same algorithm in C was as fast.
- **The one case that is slower than Speex** is quality 0 between 44.1 and 48 kHz, by about 7%. So short a filter leaves the most overhead for each sample.
- **Give the codecs an array to fill.** Without one they make a new array, which costs about 0.2 us in V8. That is more than the conversion.

## Not tested

- No real phone call has used it.
- No person has listened to it. All judgements are from numbers.
- No x86 machine has run it. Cloudflare's servers are x86. Every number here is from an Apple M1.
- The two voices are from macOS, not from callers.
- It ran in `workerd` on this Mac, not on Cloudflare itself.

## Work on it

You need [Blood](https://github.com/anomalyco/blood) and [Bun](https://bun.sh). `package.blood` pins Blood 0.0.27. To build the WASM you also need [wasi-sdk 35](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35), in `.toolchain/wasi-sdk` or in the folder that `WASI_SDK` names. A built `bloodsample.wasm` is in the repository, so the tests do not need it.

```sh
bun run test         # every test: Blood, Node, Bun and workerd
bun run build:wasm   # packages/bloodsample/bloodsample.wasm
bun install && bun run build   # the JavaScript of the package
bun run compare      # the tables against Speex
bun run bench        # the phone rates and codecs. SET=other bun run bench for the rest
```

The first experiment was written for Blood 0.0.25. Its code needed no change for 0.0.27. The build did: 0.0.27 warns that the Clang in wasi-sdk 35 can miscompile loops that it turns into SIMD by itself. `tools/clang` switches that off, and the loops that matter are written as SIMD by hand. The warning still shows, because it looks only at the version.

## License

BSD, the license of SpeexDSP. The resampler is derived from `libspeexdsp/resample.c` by Jean-Marc Valin and Thorvald Natvig. [LICENSE](LICENSE) has their notice, and the one of Blood's standard library, parts of which are in the WASM file.
