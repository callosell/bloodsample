import { readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
export const compile = (path: string) => new WebAssembly.Module(readFileSync(new URL(path, root)))
export const BLOOD = 'packages/bloodsample/bloodsample.wasm'
export const SPEEX = 'node_modules/@echogarden/speex-resampler-wasm/wasm/speex-resampler-simd.wasm'

export function samplesOfWav(file: Uint8Array): Int16Array {
  const data = Buffer.from(file.buffer, file.byteOffset, file.length).indexOf('data') + 8
  return new Int16Array(file.slice(data, file.length - ((file.length - data) % 2)).buffer)
}
export const voice = (name: 'a' | 'b', rate: number) =>
  samplesOfWav(new Uint8Array(readFileSync(new URL(`tests/audio/${name}-${rate}.wav`, root))))

/** White noise, the same on every run. */
export function noise(length: number, peak: number): Int16Array {
  let x = 0x2545f491
  return Int16Array.from({ length }, () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return Math.round((x / 0x80000000) * peak)
  })
}

interface Stream {
  processInt(channel: number, input: Int16Array, output: Int16Array): { inLen: number; outLen: number }
  getRatio(): { num: number; den: number }
}

/** Runs channel 0 of a stream in frames of the given sizes, in turn, and joins what comes out. */
export function run(stream: Stream, input: Int16Array, ...sizes: number[]): Int16Array {
  const { num, den } = stream.getRatio()
  const out = new Int16Array(Math.ceil((input.length * den) / num) + 1)
  let length = 0
  for (let at = 0, i = 0; at < input.length; i++) {
    const frame = input.subarray(at, at + sizes[i % sizes.length]!)
    const { inLen, outLen } = stream.processInt(0, frame, out.subarray(length))
    if (inLen !== frame.length) throw new Error(`only ${inLen} of ${frame.length} samples went in`)
    at += inLen
    length += outLen
  }
  return out.slice(0, length)
}

/** The largest difference in steps of 32,768, and how far the difference is below the sound. */
export function compare(ours: ArrayLike<number>, theirs: ArrayLike<number>) {
  let largest = 0
  let error = 0
  let sound = 0
  for (let i = 0; i < theirs.length; i++) {
    const d = ours[i]! - theirs[i]!
    largest = Math.max(largest, Math.abs(d))
    error += d * d
    sound += theirs[i]! ** 2
  }
  return { largest, snr: error === 0 ? Infinity : 10 * Math.log10(sound / error) }
}
