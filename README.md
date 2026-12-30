<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/bloodsample-dark.svg">
    <img alt="bloodsample" src="docs/brand/bloodsample-light.svg" width="760">
  </picture>

**The Speex resampler, rewritten in [Blood](https://github.com/anomalyco/blood). Same sound, a fraction of the time.**

[Install](#install) · [Use it](#from-speech-model-to-phone-line) · [Benchmarks](docs/benchmarks.md) · [How it works](docs/how-it-works.md) · [Docs](docs/)

</div>

> [!WARNING]
> **bloodsample is early (`0.1.0`) and not for production yet.**
> Blood is pre-alpha: the language and its compiler change every few days. This targets Blood `0.0.27`.
> No real phone call has used it.

Phone lines speak 8 kHz. Speech models speak 16, 24 or 48. bloodsample goes between them, and
turns the result into the A-law or mu-law codes that a phone line wants. A frame of 20 ms from
24 to 8 kHz takes about 2 microseconds in Cloudflare's `workerd`. Speex takes 7.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/charts/speed-dark.svg">
  <img alt="How many times faster than real time, in Node. 24 to 8 kHz: bloodsample 11,200, Speex 3,860, SoXR 3,830. 24 to 16: 10,800, 4,230, 2,460. 8 to 16: 14,400, 6,450, 6,010. 16 to 24: 10,200, 4,330, 2,570. 48 to 16: 5,880, 1,800, 1,990. 44.1 to 48: 3,340, 358, 1,150. Six more libraries are slower. For mu-law and A-law, bloodsample is 282,000 to 357,000 times faster than real time, and alawmulaw 49,500 to 81,600." src="docs/charts/speed-light.svg" width="880">
</picture>

SoXR, libsamplerate and speex-resampler do not run in Workers as they come. [Every time is here](docs/benchmarks.md#other-resamplers),
with what each library does to the sound.

- **Fast.** In `workerd`, three to four times as fast as Speex for phone rates, and ten times for
  44.1 to 48 kHz. Faster than every other resampler we tried, there and in Node.
- **Sounds like Speex.** In 216 million samples of noise, none was further from Speex than the last
  bit of a 16-bit sample. Only one extreme test signal goes two steps, about once in 50,000 samples.
  [How we compared](docs/speex.md).
- **All of Speex's API.** Any two rates, quality 0 to 10, 16-bit and float samples, many channels,
  strides, and new rates in the middle of a stream.
- **Runs where you do.** One WebAssembly file with no imports, 61 KB compressed, for Cloudflare
  Workers, Node and Bun.
- **Nothing to free.** A stream is a few numbers and samples in JavaScript. The garbage collector
  takes it when the call is over.
- **A-law and mu-law included.** The same codes as `alawmulaw`, four to eight times as fast.
- **Tested against the original.** The tests run it next to Speex itself, in three engines, on ARM
  and on x86.

## Install

```sh
npm install bloodsample
```

```sh
bun add bloodsample
```

## From speech model to phone line

In a Cloudflare Worker, 24 kHz PCM in and mu-law out, in one call:

```ts
import wasm from 'bloodsample/bloodsample.wasm'
import { createBloodsample } from 'bloodsample'

// Once for each Worker. All streams share it.
const audio = createBloodsample(wasm)

// One for each stream: 1 channel, 24 to 8 kHz, quality 5.
const down = audio.resamplerInit(1, 24000, 8000, 5)

const codes = new Uint8Array(160)
down.processMulaw(0, pcm, codes) // 480 samples in, 160 bytes out
```

And back, from the caller to 16 kHz for speech recognition:

```ts
const up = audio.resamplerInit(1, 8000, 16000, 5)

const heard = new Int16Array(320)
up.processInt(0, audio.decodeMulaw(received), heard)
```

In Node and Bun, only the loading differs:

```ts
import { readFileSync } from 'node:fs'
import { createBloodsample } from 'bloodsample'

const file = new URL(import.meta.resolve('bloodsample/bloodsample.wasm'))
const audio = createBloodsample(new WebAssembly.Module(readFileSync(file)))
```

[The package's own README](packages/typescript/README.md) has every function, next to its name in C.

## In Blood

The names are those of `speex_resampler.h`:

```blood
fn to_phone(pcm: [i16], mut codes: [u8]) -> u64 fails { bloodsample.Error } {
    let r = bloodsample.Resampler.init(1, 24_000, 8000, 5)?
    let out: Vec<i16> = Vec.filled(pcm.len() / 3 + 1, 0)
    let count = r.process_int(0, pcm, mut out)?
    bloodsample.g711.encode_mulaw(out[0..count.written], mut codes)
    count.written
}
```

## The numbers

Microseconds for 20 ms of sound at quality 5, on an Apple M1. The second number is Speex in the same
run, or `alawmulaw` for the codecs.

| kHz | workerd | Node 26 | Bun 1.5 |
| --- | ---: | ---: | ---: |
| 24 to 8 | **1.85**, 7.14 | **1.69**, 5.16 | **1.38**, 5.16 |
| 24 to 16 | **1.91**, 6.25 | **1.81**, 4.70 | **1.65**, 4.63 |
| 8 to 16 | **1.31**, 4.25 | **1.34**, 3.08 | **1.31**, 3.02 |
| 16 to 24 | **1.99**, 7.50 | **1.90**, 6.23 | **1.76**, 6.15 |
| 24 to 8, then mu-law | **1.87**, 7.50 | **1.72**, 5.52 | **1.43**, 5.44 |
| mu-law encode, 160 samples | **0.08**, 0.33 | **0.07**, 0.31 | **0.06**, 0.25 |
| mu-law decode, 160 samples | **0.06**, 0.24 | **0.06**, 0.24 | **0.05**, 0.27 |
| A-law encode, 160 samples | **0.08**, 0.35 | **0.07**, 0.40 | **0.05**, 0.31 |
| A-law decode, 160 samples | **0.06**, 0.35 | **0.06**, 0.34 | **0.04**, 0.33 |

Speed is not everything. SoXR and rubato have sharper filters, and keep more of the sound just
below the limit of a phone line. [All benchmarks](docs/benchmarks.md) has every rate and quality,
eight other resamplers, and what each of them does to the sound.

The trick behind most of it: a good filter is its own mirror image. So two samples that share a
number are added first, and multiplied once. [How it works](docs/how-it-works.md) has the rest.

## Not tested yet

- **The speed on x86.** All tests pass there, but in an emulation, where times mean nothing.
  Cloudflare's servers are x86.
- **Cloudflare itself.** It ran in `workerd` on a Mac, not on their network.
- **Real calls and real ears.** No call has used it, and no person has judged the sound. All we have
  are numbers, from noise and from two voices that macOS made.
- **The Blood package on x86.** Only the WebAssembly ran there.

[Benchmarks](docs/benchmarks.md) · [Compared with Speex](docs/speex.md) · [How it works](docs/how-it-works.md) · [Work on it](docs/development.md)

bloodsample is [MIT licensed](LICENSE). The resampler is derived from SpeexDSP by Jean-Marc Valin
and Thorvald Natvig, and that part keeps its BSD license. [Third-party notices](THIRD-PARTY-NOTICES.md)
has it in full.
