# bloodsample

**The Speex resampler, rewritten in [Blood](https://github.com/anomalyco/blood). Same sound, a fraction of the time.** With G.711 A-law and mu-law, in one WebAssembly file with no imports. For Cloudflare Workers, Node and Bun.

> **Not for production yet.** Blood is pre-alpha, and no real phone call has used this.

| 20 ms of sound, quality 5 | bloodsample | Speex |
| --- | ---: | ---: |
| 24 to 8 kHz | **1.85 us** | 7.14 us |
| 24 to 16 kHz | **1.91 us** | 6.25 us |
| 8 to 16 kHz | **1.31 us** | 4.25 us |
| 16 to 24 kHz | **1.99 us** | 7.50 us |

In Cloudflare's `workerd`, on an Apple M1. The speed on x86 was not measured yet.

- At most the last bit of a 16-bit sample away from Speex, in 216 million samples of noise. Only one extreme test signal goes two steps, about once in 50,000 samples.
- All of Speex's API: any two rates, quality 0 to 10, 16-bit and float samples, many channels.
- Nothing to free.

```sh
npm install bloodsample
```

## Use

```ts
import wasm from 'bloodsample/bloodsample.wasm'
import { createBloodsample } from 'bloodsample'

// Once for each Worker. All streams share it.
const audio = createBloodsample(wasm)

// 24 kHz PCM to 8 kHz mu-law, in frames of 20 ms.
const down = audio.resamplerInit(1, 24000, 8000, 5)
const codes = new Uint8Array(160)
const { outLen } = down.processMulaw(0, pcm24k, codes)

// 8 kHz mu-law to 16 kHz PCM.
const up = audio.resamplerInit(1, 8000, 16000, 5)
const pcm16k = new Int16Array(320)
up.processInt(0, audio.decodeMulaw(received), pcm16k)
```

`createBloodsample` takes a compiled `WebAssembly.Module`, because Workers cannot compile WASM from bytes. In Node and Bun, compile it yourself:

```ts
import { readFileSync } from 'node:fs'
import { createBloodsample } from 'bloodsample'

const file = new URL(import.meta.resolve('bloodsample/bloodsample.wasm'))
const audio = createBloodsample(new WebAssembly.Module(readFileSync(file)))
```

## The resampler

These are the functions of `speex_resampler.h`, with the same arguments in the same order.

| C | Here |
| --- | --- |
| `speex_resampler_init`, `_init_frac` | `audio.resamplerInit(...)`, `audio.resamplerInitFrac(...)` |
| `speex_resampler_destroy` | Not needed. See below. |
| `speex_resampler_process_int`, `_process_float` | `processInt(channel, input, output)`, `processFloat(...)` |
| `speex_resampler_process_interleaved_int`, `_float` | `processInterleavedInt(input, output)`, `processInterleavedFloat(...)` |
| `speex_resampler_set_rate`, `_get_rate` | `setRate(inRate, outRate)`, `getRate()` |
| `speex_resampler_set_rate_frac`, `_get_ratio` | `setRateFrac(num, den, inRate, outRate)`, `getRatio()` |
| `speex_resampler_set_quality`, `_get_quality` | `setQuality(quality)`, `getQuality()` |
| `speex_resampler_set_input_stride` and the three like it | `setInputStride(stride)` and so on |
| `speex_resampler_get_input_latency`, `_output_latency` | `getInputLatency()`, `getOutputLatency()` |
| `speex_resampler_skip_zeros`, `_reset_mem` | `skipZeros()`, `resetMem()` |
| `speex_resampler_strerror` | The message of the `RangeError` |
| `SPEEX_RESAMPLER_QUALITY_DEFAULT` and the others | Exports with the same names |

What works in another way than in C:

- The lengths of the arrays are the lengths. A call returns `{ inLen, outLen }`: how many samples of each channel went in and came out.
- `output` needs room for `Math.ceil(input.length * outRate / inRate) + 1` samples of each channel. If it is full, the call stops, and `inLen` says where to go on.
- An error is thrown as a `RangeError`. In C it is a number.
- `input` cannot be `NULL`. Send zeros.

Two functions are not in Speex: `processMulaw(channel, input, output)` and `processAlaw(...)`. They resample and encode in one pass.

## A-law and mu-law

`encodeMulaw(pcm, out)`, `decodeMulaw(codes, out)`, `encodeAlaw(pcm, out)` and `decodeAlaw(codes, out)` convert a whole buffer. Each fills `out` and returns it. Without `out`, it makes a new array. Use the same `out` again for each frame: a new array costs more than the conversion.

## Memory

There is nothing to free. A stream is a position and a few samples, kept in JavaScript. When it is no longer used, the garbage collector takes it.

Streams with the same rates and quality share one filter. The package keeps the last 16 filters, so that a new stream starts at once. A filter has about 0.8 KB from 24 to 8 kHz at quality 5, 31 KB from 44.1 to 48 kHz, and at most about 500 KB for usual rates. To make one takes 0.03 to 0.7 ms, the first time only.

WASM memory holds one working block, which all streams use in turn. It grows to the longest filter in use and does not shrink. If a ratio needs more memory than there is, `resamplerInit` throws a `RangeError`.

The module itself has about 220 KB, or 61 KB compressed. The phone rates have code of their own in it, and an engine compiles only what a stream uses.

## License

MIT. The resampler is derived from SpeexDSP by Jean-Marc Valin and Thorvald Natvig, and that part keeps its BSD license. [Third-party notices](THIRD-PARTY-NOTICES.md) has it in full. Keep that file with every copy.
