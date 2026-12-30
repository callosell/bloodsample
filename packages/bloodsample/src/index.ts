import { SpeexResampler } from './resampler.js'
import { CHUNK, Wasm, type Codec } from './wasm.js'

export type { Count, SpeexResampler } from './resampler.js'

/** The constants of `speex_resampler.h`. */
export const SPEEX_RESAMPLER_QUALITY_MIN = 0
export const SPEEX_RESAMPLER_QUALITY_MAX = 10
export const SPEEX_RESAMPLER_QUALITY_DEFAULT = 4
export const SPEEX_RESAMPLER_QUALITY_VOIP = 3
export const SPEEX_RESAMPLER_QUALITY_DESKTOP = 5

export interface Bloodsample {
  /** The quality is a whole number from 0 to 10. */
  resamplerInit(channels: number, inRate: number, outRate: number, quality: number): SpeexResampler
  /** For rates that are no whole numbers: the ratio is `num / den`, and the rates are rounded. */
  resamplerInitFrac(channels: number, num: number, den: number, inRate: number, outRate: number, quality: number): SpeexResampler
  /** Each of these fills `out` and returns it. Without one, it makes a new array. */
  encodeMulaw(pcm: Int16Array, out?: Uint8Array): Uint8Array
  decodeMulaw(codes: Uint8Array, out?: Int16Array): Int16Array
  encodeAlaw(pcm: Int16Array, out?: Uint8Array): Uint8Array
  decodeAlaw(codes: Uint8Array, out?: Int16Array): Int16Array
}

/** Loads the module. Do this once, and share the result between all streams. */
export function createBloodsample(module: WebAssembly.Module): Bloodsample {
  const wasm = new Wasm(module)
  const { b_encode_mulaw, b_decode_mulaw, b_encode_alaw, b_decode_alaw } = wasm.call

  function encode(codec: Codec, pcm: Int16Array, out: Uint8Array): Uint8Array {
    // A Buffer of PCM bytes looks like an array of samples, and would come out as noise.
    if (!(pcm instanceof Int16Array)) throw new RangeError('bloodsample: invalid argument, the samples are no Int16Array')
    checkRoom(pcm.length, out.length)
    for (let at = 0; at < pcm.length; at += CHUNK) {
      const n = Math.min(pcm.length - at, CHUNK)
      wasm.i16.set(n === pcm.length ? pcm : pcm.subarray(at, at + n), wasm.samples >>> 1)
      codec(wasm.samples, n, wasm.codes, CHUNK)
      out.set(wasm.u8.subarray(wasm.codes, wasm.codes + n), at)
    }
    return out
  }

  function decode(codec: Codec, codes: Uint8Array, out: Int16Array): Int16Array {
    checkRoom(codes.length, out.length)
    for (let at = 0; at < codes.length; at += CHUNK) {
      const n = Math.min(codes.length - at, CHUNK)
      wasm.u8.set(n === codes.length ? codes : codes.subarray(at, at + n), wasm.codes)
      codec(wasm.codes, n, wasm.samples, CHUNK)
      out.set(wasm.i16.subarray(wasm.samples >>> 1, (wasm.samples >>> 1) + n), at)
    }
    return out
  }

  return {
    resamplerInit: (channels, inRate, outRate, quality) =>
      new SpeexResampler(wasm, channels, inRate, outRate, inRate, outRate, quality),
    resamplerInitFrac: (channels, num, den, inRate, outRate, quality) =>
      new SpeexResampler(wasm, channels, num, den, inRate, outRate, quality),
    encodeMulaw: (pcm, out = new Uint8Array(pcm.length)) => encode(b_encode_mulaw, pcm, out),
    decodeMulaw: (codes, out = new Int16Array(codes.length)) => decode(b_decode_mulaw, codes, out),
    encodeAlaw: (pcm, out = new Uint8Array(pcm.length)) => encode(b_encode_alaw, pcm, out),
    decodeAlaw: (codes, out = new Int16Array(codes.length)) => decode(b_decode_alaw, codes, out),
  }
}

function checkRoom(length: number, room: number): void {
  if (room < length) throw new RangeError(`bloodsample: ${length} samples do not fit in ${room}`)
}
