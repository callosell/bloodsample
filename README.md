# bloodsample

The SpeexDSP resampler and G.711 mu-law, written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly. It is made for phone audio in Cloudflare Workers. It also runs in Node and Bun.

> **Not for production yet.** Blood is pre-alpha: the language and its compiler change every few days. No real call has used this package, and no person has listened to it.

- Any two whole sample rates, at Speex's qualities 0 to 10.
- Fast paths for 24 to 8, 24 to 16, 8 to 16 and 16 to 24 kHz, with two sets of filters.
- Mu-law encoding and decoding, and 24 kHz PCM to mu-law in one pass.
- 16-bit mono in and out, in frames of any size.
- One WASM module of 44 KB (16 KB with gzip). It has no imports.

It does not do A-law, stereo or float samples. You cannot change the rates or the quality in the middle of a stream.

## Use

The package is not on npm. Build it first (see [Work on it](#work-on-it)), then add it by its path.

```ts
import wasm from 'bloodsample/bloodsample.wasm'
import { createBloodsample } from 'bloodsample'

// Once for each Worker. All streams share it.
const audio = createBloodsample(wasm)

// One resampler for each stream.
const up = audio.createResampler({ from: 8000, to: 16000 })
const pcm16k = up.resample(audio.decodeMulaw(codes))

// 24 kHz PCM to 8 kHz mu-law.
const down = audio.createMulawDownsampler({ quality: 'speech' })
const reply = down.resample(pcm24k)
```

`createBloodsample` takes a compiled `WebAssembly.Module`, because Workers cannot compile WASM from bytes. In Node and Bun, compile it yourself:

```ts
const file = new URL(import.meta.resolve('bloodsample/bloodsample.wasm'))
const audio = createBloodsample(new WebAssembly.Module(readFileSync(file)))
```

| Call | What it does |
| --- | --- |
| `createResampler({ from, to, quality })` | Starts a stream. `quality` is 0 to 10 or `'speech'`. The default is 5. |
| `createMulawDownsampler({ quality })` | Starts a stream from 24 kHz PCM to 8 kHz mu-law. `quality` is 5 or `'speech'`. |
| `stream.resample(pcm)` | Takes the next samples and returns every sample that is ready, in a new array. |
| `stream.reset()` | Forgets the stream, to start another one. |
| `stream.inputDelay`, `stream.outputDelay` | How far the output is behind, in samples that go in and that come out. |
| `encodeMulaw(pcm)`, `decodeMulaw(codes)` | Convert a whole buffer. |

The end of a stream stays in the filter, as in Speex. To get it out, send `inputDelay` zeros.

### Which filter

| | When | What it is |
| --- | --- | --- |
| "same" | The four phone pairs at quality 5 | Speex's filter, in 16-bit integers |
| "speech" | The four phone pairs, only if you ask for `'speech'` | A shorter filter, with less delay |
| general | Everything else | Speex's filter, in 32-bit floats |

The speech filters come from an earlier experiment, which measured them on two synthetic voices:

| kHz | Taps | Speex | Delay | Loss in the band | Alias or image under the voice |
| --- | ---: | ---: | ---: | --- | --- |
| 24 to 8 | 128 | 240 | 2.67 ms | 0.09 dB at 3.4 kHz | 58 and 67 dB |
| 24 to 16 | 80 | 120 | 1.67 ms | 0.05 dB at 7 kHz | 56 and 68 dB |
| 8 to 16 | 48 | 80 | 3.00 ms | 0.03 dB at 3.4 kHz | 74 dB |
| 16 to 24 | 40 | 80 | 1.25 ms | 0.32 dB at 7 kHz | 75 and 77 dB |

### Memory

There is nothing to free. A stream is a few samples and a position, kept in JavaScript. A general stream also keeps its filter table there, up to about 60 KB for usual rates. When a stream is no longer used, JavaScript's garbage collector takes all of it.

WASM memory holds only working buffers, which all streams use in turn. One of them grows to the largest filter in use and does not shrink. The size of a filter grows with the ratio: 192 to 8 kHz at quality 10 needs about 90 KB. If a ratio needs more memory than there is, `createResampler` throws a `RangeError`.

## Compared with Speex

The reference is `@echogarden/speex-resampler-wasm` 0.3.0, the float SIMD build. A step is 1 of 32,768. Run `bun run compare` to get these numbers.

Output length and delay are the same as Speex's, for each frame of each size that was tested.

| "same" | Voice a: steps | dB | Voice b: steps | dB |
| --- | ---: | ---: | ---: | ---: |
| 24 to 8 | 8 | 69.8 | 8 | 69.2 |
| 24 to 16 | 4 | 77.0 | 4 | 75.2 |
| 8 to 16 | 4 | 77.5 | 3 | 75.9 |
| 16 to 24 | 4 | 77.0 | 4 | 75.5 |

The general path uses the 24 kHz voice as if it had the rate in the table, and white noise at full scale.

| General | Quality | Voice: steps | dB | Noise: steps | dB |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 to 16 | 0 | 1 | 114.5 | 1 | 114.4 |
| 48 to 16 | 3 | 1 | 111.2 | 1 | 110.5 |
| 48 to 16 | 5 | 1 | 111.2 | 1 | 110.2 |
| 48 to 16 | 8 | 1 | 109.3 | 1 | 109.2 |
| 48 to 16 | 10 | 1 | 110.7 | 1 | 110.5 |
| 48 to 8 | 0 | 1 | 113.8 | 1 | 108.4 |
| 48 to 8 | 3 | 1 | 109.9 | 1 | 106.6 |
| 48 to 8 | 5 | 1 | 109.1 | 1 | 106.3 |
| 48 to 8 | 8 | 1 | 111.4 | 1 | 104.4 |
| 48 to 8 | 10 | 1 | 110.3 | 1 | 106.0 |
| 16 to 48 | 0 | 1 | 116.6 | 1 | 118.9 |
| 16 to 48 | 3 | 1 | 112.5 | 1 | 114.8 |
| 16 to 48 | 5 | 1 | 112.2 | 1 | 114.2 |
| 16 to 48 | 8 | 1 | 111.0 | 1 | 113.5 |
| 16 to 48 | 10 | 1 | 112.3 | 1 | 115.4 |
| 44.1 to 8 | 0 | 1 | 110.2 | 1 | 107.7 |
| 44.1 to 8 | 3 | 1 | 107.2 | 1 | 106.5 |
| 44.1 to 8 | 5 | 1 | 104.6 | 1 | 104.5 |
| 44.1 to 8 | 8 | 1 | 104.7 | 1 | 103.0 |
| 44.1 to 8 | 10 | 1 | 108.5 | 1 | 106.0 |
| 44.1 to 48 | 0 | 1 | 111.1 | 1 | 114.7 |
| 44.1 to 48 | 3 | 1 | 109.0 | 1 | 112.7 |
| 44.1 to 48 | 5 | 1 | 108.5 | 1 | 112.3 |
| 44.1 to 48 | 8 | 1 | 107.0 | 1 | 111.2 |
| 44.1 to 48 | 10 | 1 | 110.4 | 1 | 113.7 |
| 48 to 44.1 | 0 | 1 | 111.8 | 1 | 114.3 |
| 48 to 44.1 | 3 | 1 | 108.1 | 1 | 113.2 |
| 48 to 44.1 | 5 | 1 | 107.6 | 1 | 112.1 |
| 48 to 44.1 | 8 | 1 | 106.8 | 1 | 110.8 |
| 48 to 44.1 | 10 | 1 | 110.2 | 1 | 113.0 |

Mu-law is the same as `alawmulaw` for all 256 codes and all 65,536 samples.

What differs from Speex, and why:

- **"same" rounds its taps to 16 bits.** That is almost all of the difference. It is largest from 24 to 8 kHz, which has the most taps, and the smallest ones.
- **The general path adds in another order.** It keeps sixteen or thirty-two running sums, and Speex keeps fewer. Float sums depend on the order, so about one sample in thousands rounds the other way.
- **Quality 9 and 10 use 32-bit sums.** Speex uses 64-bit ones there. With this many running sums the result is still within 1 step.
- **The interpolated table has another layout.** Speex keeps it in order of time. Here it has one row for each phase. The values are the same.
- **Speex's fixed-point build is not a reference.** It can overflow.

No input can overflow the integer filters: a test adds up the taps of all eight. The general path adds floats, which cannot wrap, and clips on the way back to 16 bits. Tests feed every filter its worst input.

## Speed

Microseconds for 20 ms of sound, on an Apple M1 with 8 GB. Each number is a median. Both sides copy samples in and out. Run `bun run bench` to get them.

| Phone paths | Filter | workerd | Node 26.0.0 | Bun 1.5.0 | Against Speex in workerd |
| --- | --- | ---: | ---: | ---: | ---: |
| 24 to 8 | Speex | 7.28 | 5.16 | 5.16 | 1.0x |
| 24 to 8 | same | 3.05 | 2.27 | 1.83 | 2.4x |
| 24 to 8 | speech | 1.85 | 1.45 | 1.07 | 3.9x |
| 24 to 16 | Speex | 6.37 | 4.71 | 4.68 | 1.0x |
| 24 to 16 | same | 3.13 | 2.39 | 1.92 | 2.0x |
| 24 to 16 | speech | 2.25 | 1.82 | 1.47 | 2.8x |
| 8 to 16 | Speex | 4.33 | 3.10 | 3.31 | 1.0x |
| 8 to 16 | same | 2.04 | 1.65 | 1.34 | 2.1x |
| 8 to 16 | speech | 1.44 | 1.21 | 0.87 | 3.0x |
| 16 to 24 | Speex | 6.50 | 4.63 | 4.59 | 1.0x |
| 16 to 24 | same | 2.80 | 2.36 | 2.05 | 2.3x |
| 16 to 24 | speech | 1.89 | 1.52 | 1.17 | 3.4x |
| 24 to mu-law | Speex and alawmulaw | 8.33 | 6.37 | 6.36 | 1.0x |
| 24 to mu-law | same | 2.87 | 2.40 | 1.80 | 2.9x |
| 24 to mu-law | speech | 1.89 | 1.53 | 1.14 | 4.4x |
| encode mu-law | alawmulaw | 0.33 | 0.32 | 0.33 | 1.0x |
| encode mu-law | bloodsample | 0.38 | 0.34 | 0.17 | 0.9x |
| decode mu-law | alawmulaw | 0.15 | 0.22 | 0.22 | 1.0x |
| decode mu-law | bloodsample | 0.26 | 0.24 | 0.07 | 0.6x |

The general path, in `workerd`. The first number is Speex and the second is this package.

| kHz | Quality 0 | Quality 3 | Quality 5 | Quality 8 | Quality 10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 to 16 | 2.3, **3.1** | 8.3, **7.5** | 14.6, **11.3** | 29.4, **20.4** | 100.0, **31.7** |
| 48 to 8 | 1.9, **2.2** | 8.9, **6.9** | 15.0, **10.5** | 35.3, **19.8** | 112.1, **31.2** |
| 16 to 48 | 4.3, **5.9** | 9.0, **12.7** | 13.2, **14.3** | 25.5, **22.4** | 77.5, **34.7** |
| 44.1 to 8 | 6.8, **4.9** | 39.5, **17.6** | 67.1, **27.4** | 140.5, **53.0** | 227.7, **80.0** |
| 44.1 to 48 | 10.2, **11.5** | 36.7, **26.0** | 62.7, **36.0** | 127.9, **67.3** | 233.6, **97.9** |
| 48 to 44.1 | 9.7, **10.9** | 40.8, **25.5** | 63.2, **41.6** | 131.9, **67.3** | 237.0, **95.9** |

- **The gain comes from the design, not from Blood.** In the experiment, the same algorithm in C was as fast.
- **The general path is slower than Speex** at quality 0 for most rates, and from 16 to 48 kHz up to quality 5. Short filters leave more overhead for each sample.
- **Mu-law for a small frame is not faster than JavaScript in V8.** Most of its time goes to the new array for the result, about 0.2 us. `alawmulaw` writes into an old array in this test.
- **Each result is a new array**, so you can keep it or queue it. This costs the phone paths about 0.2 us for each frame.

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
bun run build:wasm   # bloodsample.wasm
bun install && bun run build   # the TypeScript wrapper, in dist/
bun run compare      # the tables against Speex
bun run bench        # the speed tables. Close other programs first
```

- `blood/phone.blood` and `blood/filters.blood`: the phone paths and their filters.
- `blood/speex.blood`: the general path, a port of `resample.c`.
- `blood/mulaw.blood`: mu-law.
- `src/index.ts`: the wrapper. All state of a stream is here.

The experiment was written for Blood 0.0.25. Its code needed no change for 0.0.27. The build did: 0.0.27 warns that the Clang in wasi-sdk 35 can miscompile loops that it turns into SIMD by itself. `tools/clang` switches that off. The loops that matter are written as SIMD by hand. The warning still shows, because it looks only at the version.

## License

BSD, the license of SpeexDSP. The resampler is derived from `libspeexdsp/resample.c` by Jean-Marc Valin and Thorvald Natvig. [LICENSE](LICENSE) has their notice, and the one of Blood's standard library, parts of which are in the WASM file.
