// Other resamplers behind one shape: a stream that takes frames of 16-bit samples and gives 16-bit
// samples back. Those that work in floats get the usual loops around them, because a phone server
// has to do the same.
import { stream as polyphase } from '@audio/resample-polyphase'
import { engineFromModule } from '@pipedog/resampler-wasm/engine'
import * as wave from 'wave-resampler'
import { createBloodsample } from 'bloodsample'
import { loadRawSpeex } from '../tests/speex.ts'

// Node sees a CommonJS build of this one, with everything in its default export.
const { resample } = 'resample' in wave ? wave : Reflect.get(wave, 'default') as typeof wave

/** The rates for which the libraries are compared. */
export const LIBRARY_RATES = [
  [24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000], [48000, 16000], [44100, 48000],
] as const

export type Stream = (frame: Int16Array) => Int16Array
export interface Library { name: string; start(from: number, to: number): Stream }

export interface Modules {
  blood: WebAssembly.Module
  speex: WebAssembly.Module
  rubato: WebAssembly.Module
  bloodAudio: WebAssembly.Module
}

/** Wraps a function on floats from -1 to 1. */
export function onFloats(run: (x: Float32Array) => ArrayLike<number>): Stream {
  let floats = new Float32Array(0)
  let out = new Int16Array(0)
  return (frame) => {
    if (floats.length !== frame.length) floats = new Float32Array(frame.length)
    for (let i = 0; i < frame.length; i++) floats[i] = frame[i]! / 32768
    const y = run(floats)
    if (out.length < y.length) out = new Int16Array(y.length)
    for (let i = 0; i < y.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(y[i]! * 32768)))
    return out.subarray(0, y.length)
  }
}

/** Speex called as Callosell calls it: the buffers stay in WASM memory, and the result is copied. */
export function shipped(speex: any, from: number, to: number, quality: number): Stream {
  const control = speex._malloc(12)
  const state = speex._speex_resampler_init(1, from, to, quality, control)
  const input = speex._malloc(4096)
  const output = speex._malloc(4096)
  const result = new Int16Array(2048)
  return (frame) => {
    speex.HEAP16.set(frame, input >>> 1)
    speex.HEAPU32[(control + 4) >>> 2] = frame.length
    speex.HEAPU32[(control + 8) >>> 2] = 2048
    speex._speex_resampler_process_int(state, 0, input, control + 4, output, control + 8)
    const written = speex.HEAPU32[(control + 8) >>> 2]
    result.set(speex.HEAP16.subarray(output >>> 1, (output >>> 1) + written))
    return result.subarray(0, written)
  }
}

/** Those that also run in Workers, which cannot compile WASM from bytes. */
export async function libraries(modules: Modules): Promise<Library[]> {
  const blood = createBloodsample(modules.blood)
  const speex = await loadRawSpeex(modules.speex)
  const rubato = engineFromModule(modules.rubato)
  const audio = new WebAssembly.Instance(modules.bloodAudio).exports as any
  audio.__wasm_call_ctors()
  const input = audio.blood_alloc(8192, 16) >>> 0
  const output = audio.blood_alloc(8192, 16) >>> 0
  return [
    {
      name: 'bloodsample, quality 5',
      start(from, to) {
        const stream = blood.resamplerInit(1, from, to, 5)
        const out = new Int16Array(2048)
        return (frame) => out.subarray(0, stream.processInt(0, frame, out).outLen)
      },
    },
    { name: 'Speex, quality 5', start: (from, to) => shipped(speex, from, to, 5) },
    ...(['MQ', 'HQ'] as const).map((quality) => ({
      name: `rubato, ${quality}`,
      start(from: number, to: number): Stream {
        const stream = rubato.createStream(from, to, { quality })
        return (frame) => stream.processSamples(frame)
      },
    })),
    {
      name: "Blood's audio package",
      start(from, to) {
        const handle = audio.a_new(from, to)
        return onFloats((x) => {
          // Its memory can have grown since the last frame.
          new Float32Array(audio.memory.buffer, input, x.length).set(x)
          return new Float32Array(audio.memory.buffer, output, audio.a_process(handle, input, x.length, output, 2048))
        })
      },
    },
    {
      name: '@audio/resample-polyphase',
      start(from, to) {
        const stream = polyphase({ from, to })
        return onFloats((x) => stream.write(x))
      },
    },
    {
      // It has no streams. Each frame is a sound of its own, which is how it gets used on calls.
      name: 'wave-resampler, cubic',
      start: (from, to) => onFloats((x) => resample(x, from, to)),
    },
  ]
}
