// Resamplers that compile their WASM themselves, so they run in Node and Bun but not in Workers.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Library, Stream } from './libraries.ts'
import { onFloats } from './libraries.ts'

const require = createRequire(import.meta.url)

export async function nodeLibraries(rates: readonly (readonly [number, number])[]): Promise<Library[]> {
  const { ConverterType, create } = require('@alexanderolsen/libsamplerate-js')
  const { default: Soxr, SoxrDatatype, SoxrQuality } = require('wasm-audio-resampler')
  const { default: OldSpeex } = require('speex-resampler')
  await OldSpeex.initPromise
  const soxrWasm = readFileSync(require.resolve('wasm-audio-resampler').replace('index.js', 'soxr_wasm.wasm'))
  const bytes = (x: Int16Array) => Buffer.from(x.buffer, x.byteOffset, x.byteLength)
  const samples = (b: Uint8Array) => new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))

  // Their streams start asynchronously, so there is one for each pair of rates. A second of silence
  // clears it of the sound before.
  const ready = async (name: string, make: (from: number, to: number) => Promise<Stream>): Promise<Library> => {
    const streams = new Map<string, Stream>()
    for (const [from, to] of rates) streams.set(`${from}/${to}`, await make(from, to))
    return {
      name,
      start(from, to) {
        const stream = streams.get(`${from}/${to}`)!
        for (let i = 0; i < 50; i++) stream(new Int16Array(from / 50))
        return stream
      },
    }
  }
  const libsamplerate = (name: string, converterType: number) => ready(name, async (from, to) => {
    const src = await create(1, from, to, { converterType })
    return onFloats((x) => src.full(x))
  })
  const soxr = (name: string, quality: number) => ready(name, async (from, to) => {
    const stream = new Soxr(1, from, to, SoxrDatatype.SOXR_INT16, SoxrDatatype.SOXR_INT16, quality)
    // Its loader takes a Node with `fetch` for a browser, so it gets the bytes.
    await stream.init(undefined, { wasmBinary: soxrWasm })
    return (x) => samples(stream.processChunk(bytes(x)))
  })
  return [
    await libsamplerate('libsamplerate, fastest', ConverterType.SRC_SINC_FASTEST),
    await libsamplerate('libsamplerate, medium', ConverterType.SRC_SINC_MEDIUM_QUALITY),
    await soxr('SoXR, MQ', SoxrQuality.SOXR_MQ),
    await soxr('SoXR, HQ', SoxrQuality.SOXR_HQ),
    {
      name: 'speex-resampler, quality 5',
      start(from, to) {
        const stream = new OldSpeex(1, from, to, 5)
        return (x) => samples(stream.processChunk(bytes(x)))
      },
    },
  ]
}
