import { CHUNK, ROOM, type Codec, type Wasm } from './wasm.js'

/** How many samples of one channel went in and came out: `in_len` and `out_len` in C. */
export interface Count {
  inLen: number
  outLen: number
}

interface Filter {
  num: number
  den: number
  quality: number
  taps: number
  /** Unless the filter is too long for sums of 32 bits, or has too many phases. */
  integers: Int16Array | undefined
  /** Made when it is needed. */
  floats: Float32Array | undefined
}

/** The filters in use. Streams that share one share its tables, which can have 500 KB. */
const filters = new WeakMap<Wasm, Filter[]>()
const KEPT_FILTERS = 16

interface Voice {
  start: number
  frac: number
  magic: number
  /** Integers as long as only integers went in and the filter has a table for them. */
  history: Int16Array | Float32Array
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

function invalid(what: string): never {
  throw new RangeError(`bloodsample: invalid argument, ${what}`)
}

function checkWhole(name: string, value: number, least: number, most: number): void {
  if (!Number.isInteger(value) || value < least || value > most) invalid(`${name} is ${value}`)
}

function choose(wasm: Wasm, num: number, den: number, quality: number): Filter {
  checkWhole('the input rate', num, 1, 0xffffffff)
  checkWhole('the output rate', den, 1, 0xffffffff)
  checkWhole('the quality', quality, 0, 10)
  const factor = gcd(num, den)
  num /= factor
  den /= factor
  const known = filters.get(wasm) ?? []
  filters.set(wasm, known)
  const same = known.find((f) => f.num === num && f.den === den && f.quality === quality)
  if (same) return same

  const { call } = wasm
  const taps = call.b_taps(num, den, quality) >>> 0
  if (taps === 0) throw new RangeError('bloodsample: the filter for this ratio is too long')
  const filter: Filter = { num, den, quality, taps, integers: undefined, floats: undefined }
  const length = call.b_integers_length(num, den, quality) >>> 0
  const table = design(wasm, filter, length * 2)
  const work = wasm.work(table.length * 4)
  if (length > 0 && call.b_quantize(num, den, quality, wasm.table, table.length, work, length) !== 0) {
    filter.integers = wasm.i16.slice(work >>> 1, (work >>> 1) + length)
  } else {
    filter.floats = table.slice()
  }
  known.push(filter)
  if (known.length > KEPT_FILTERS) known.shift()
  return filter
}

/** Makes the float table of a filter in WASM memory, with room for so many bytes after it. */
function design(wasm: Wasm, { num, den, quality }: Filter, after: number): Float32Array {
  const { call } = wasm
  const length = call.b_floats_length(num, den, quality) >>> 0
  const spare = call.b_spare_length(num, den, quality) >>> 0
  wasm.reserve(length * 4, Math.max(after, spare * 4))
  wasm.unload()
  call.b_design(num, den, quality, wasm.table, length, wasm.work(length * 4), spare)
  return wasm.f32.subarray(wasm.table >>> 2, (wasm.table >>> 2) + length)
}

/**
 * The resampler of SpeexDSP, with the functions of `speex_resampler.h`. All of its state is in
 * JavaScript, so there is no `destroy`: the garbage collector takes it.
 */
export class SpeexResampler {
  readonly #wasm: Wasm
  readonly #voices: Voice[]
  #filter: Filter
  #inRate: number
  #outRate: number
  #inStride = 1
  #outStride = 1
  #started = false

  /** Use `resamplerInit` or `resamplerInitFrac`. */
  constructor(wasm: Wasm, channels: number, num: number, den: number, inRate: number, outRate: number, quality: number) {
    checkWhole('the number of channels', channels, 1, 0xffffffff)
    this.#wasm = wasm
    this.#filter = choose(wasm, num, den, quality)
    this.#inRate = inRate
    this.#outRate = outRate
    this.#voices = Array.from({ length: channels }, () => this.#silence())
  }

  #silence(): Voice {
    return { start: 0, frac: 0, magic: 0, history: new Int16Array(this.#filter.taps - 1) }
  }

  /** Resamples one channel into `output`. Stops when `input` is used up or `output` is full. */
  processInt(channel: number, input: Int16Array, output: Int16Array): Count {
    if (!(input instanceof Int16Array)) invalid('the input is no Int16Array')
    if (!(output instanceof Int16Array)) invalid('the output is no Int16Array')
    return this.#process(channel, input, this.#inStride, output, this.#outStride)
  }

  /** The same for floats. They are not clipped, and their scale does not matter. */
  processFloat(channel: number, input: Float32Array, output: Float32Array): Count {
    if (!(input instanceof Float32Array)) invalid('the input is no Float32Array')
    if (!(output instanceof Float32Array)) invalid('the output is no Float32Array')
    return this.#process(channel, input, this.#inStride, output, this.#outStride)
  }

  /** Resamples all channels, whose samples take turns. The count is for each channel. */
  processInterleavedInt(input: Int16Array, output: Int16Array): Count {
    if (!(input instanceof Int16Array)) invalid('the input is no Int16Array')
    if (!(output instanceof Int16Array)) invalid('the output is no Int16Array')
    return this.#interleaved(input, output)
  }

  processInterleavedFloat(input: Float32Array, output: Float32Array): Count {
    if (!(input instanceof Float32Array)) invalid('the input is no Float32Array')
    if (!(output instanceof Float32Array)) invalid('the output is no Float32Array')
    return this.#interleaved(input, output)
  }

  /** `processInt` and `encodeMulaw` in one pass. This one is not in Speex. */
  processMulaw(channel: number, input: Int16Array, output: Uint8Array): Count {
    if (!(input instanceof Int16Array)) invalid('the input is no Int16Array')
    return this.#process(channel, input, this.#inStride, output, this.#outStride, this.#wasm.call.b_encode_mulaw)
  }

  /** `processInt` and `encodeAlaw` in one pass. This one is not in Speex. */
  processAlaw(channel: number, input: Int16Array, output: Uint8Array): Count {
    if (!(input instanceof Int16Array)) invalid('the input is no Int16Array')
    return this.#process(channel, input, this.#inStride, output, this.#outStride, this.#wasm.call.b_encode_alaw)
  }

  #interleaved<T extends Int16Array | Float32Array>(input: T, output: T): Count {
    const channels = this.#voices.length
    const frames = input.length - (input.length % channels)
    const room = output.length - (output.length % channels)
    let count = { inLen: 0, outLen: 0 }
    for (let i = 0; i < channels; i++) {
      count = this.#process(i, input.subarray(i, frames), channels, output.subarray(i, room), channels)
    }
    return count
  }

  #process(
    channel: number,
    input: Int16Array | Float32Array, inStride: number,
    output: Int16Array | Float32Array | Uint8Array, outStride: number,
    encode?: Codec,
  ): Count {
    const voice = this.#voices[channel]
    if (!voice) invalid(`there is no channel ${channel}`)
    const size = Math.ceil(input.length / inStride)
    const room = Math.ceil(output.length / outStride)
    const count = { inLen: 0, outLen: 0 }
    while (count.inLen < size && count.outLen < room) {
      this.#started = true
      this.#step(voice, input, inStride, output, outStride, count, Math.min(size - count.inLen, CHUNK), Math.min(room - count.outLen, ROOM), encode)
    }
    return count
  }

  /** Takes `size` samples to WASM and at most `room` samples back, and adds them to `count`. */
  #step(
    voice: Voice,
    input: Int16Array | Float32Array, inStride: number,
    output: Int16Array | Float32Array | Uint8Array, outStride: number,
    count: Count, size: number, room: number, encode?: Codec,
  ): void {
    const wasm = this.#wasm
    const { call } = wasm
    const filter = this.#filter
    const { num, den, quality, taps } = filter
    const integers = input instanceof Int16Array && filter.integers && toIntegers(voice) ? filter.integers : undefined
    if (!integers) toFloats(voice)
    const table = integers ?? (filter.floats ??= design(wasm, filter, 0).slice())
    const before = voice.history.length
    const length = before + size

    wasm.reserve(table.byteLength, length * 4 + CHUNK * 2)
    wasm.load(table)
    const work = wasm.work(table.byteLength)
    const heap = integers ? wasm.i16 : wasm.f32
    const at = integers ? work >>> 1 : work >>> 2
    heap.set(voice.history, at)
    if (heap instanceof Int16Array === input instanceof Int16Array) {
      copyIn(input, count.inLen, inStride, heap, at + before, size)
    } else {
      const aside = work + length * 4
      copyIn(input, count.inLen, inStride, wasm.i16, aside >>> 1, size)
      call.b_to_floats(aside, size, work + before * 4, size)
    }

    const { position, samples } = wasm
    const state = position >>> 2
    wasm.u32[state] = voice.start
    wasm.u32[state + 1] = voice.frac
    wasm.u32[state + 2] = voice.magic
    const convert = output instanceof Float32Array ? call.b_floats : call.b_floats_to_integers
    const n = integers
      ? call.b_integers(num, den, quality, position, work, length, wasm.table, table.length, work + length * 2, length, samples, room, position + 12)
      : convert(num, den, quality, position, work, length, wasm.table, table.length, samples, room, position + 12)
    voice.start = wasm.u32[state]!
    voice.frac = wasm.u32[state + 1]!
    voice.magic = wasm.u32[state + 2]!
    const done = wasm.u32[state + 3]!

    // What the next call needs starts after what is done with.
    const after = taps - 1 + voice.magic
    if (after !== before) voice.history = integers ? new Int16Array(after) : new Float32Array(after)
    voice.history.set(heap.subarray(at + done, at + done + after))

    if (encode) {
      encode(samples, n, wasm.codes, ROOM)
      copyOut(wasm.coded.first(n), output, count.outLen, outStride)
    } else {
      copyOut(output instanceof Float32Array ? wasm.floats.first(n) : wasm.integers.first(n), output, count.outLen, outStride)
    }
    count.inLen += Math.max(done + after - before, 0)
    count.outLen += n
  }

  setRate(inRate: number, outRate: number): void {
    this.setRateFrac(inRate, outRate, inRate, outRate)
  }

  getRate(): { inRate: number; outRate: number } {
    return { inRate: this.#inRate, outRate: this.#outRate }
  }

  /** For rates that are no whole numbers: the ratio is `num / den`, and the rates are rounded. */
  setRateFrac(num: number, den: number, inRate: number, outRate: number): void {
    this.#retune(choose(this.#wasm, num, den, this.#filter.quality))
    this.#inRate = inRate
    this.#outRate = outRate
  }

  /** The ratio in its lowest terms. */
  getRatio(): { num: number; den: number } {
    return { num: this.#filter.num, den: this.#filter.den }
  }

  setQuality(quality: number): void {
    this.#retune(choose(this.#wasm, this.#filter.num, this.#filter.den, quality))
  }

  getQuality(): number {
    return this.#filter.quality
  }

  #retune(filter: Filter): void {
    const old = this.#filter
    const wasm = this.#wasm
    const state = wasm.position >>> 2
    for (const voice of this.#voices) {
      wasm.u32[state] = voice.start
      wasm.u32[state + 1] = voice.frac
      wasm.u32[state + 2] = voice.magic
      const by = wasm.call.b_retune(old.num, old.den, old.quality, filter.num, filter.den, filter.quality, wasm.position, Number(this.#started))
      voice.start = wasm.u32[state]!
      voice.frac = wasm.u32[state + 1]!
      voice.magic = wasm.u32[state + 2]!
      const { history } = voice
      const Samples = history.constructor as Int16ArrayConstructor
      voice.history = new Samples(history.length + by)
      voice.history.set(history.subarray(Math.max(-by, 0)), Math.max(by, 0))
    }
    this.#filter = filter
  }

  /** The strides are for one channel at a time: 2 takes or fills every other place. */
  setInputStride(stride: number): void {
    checkWhole('the stride', stride, 1, 0xffffffff)
    this.#inStride = stride
  }

  getInputStride(): number {
    return this.#inStride
  }

  setOutputStride(stride: number): void {
    checkWhole('the stride', stride, 1, 0xffffffff)
    this.#outStride = stride
  }

  getOutputStride(): number {
    return this.#outStride
  }

  /** How far the output is behind the input, in input samples. */
  getInputLatency(): number {
    return this.#filter.taps / 2
  }

  /** The same in output samples. */
  getOutputLatency(): number {
    const { taps, num, den } = this.#filter
    return Math.floor(((taps / 2) * den + Math.floor(num / 2)) / num)
  }

  /** Leaves out the silence at the start that comes from the latency. Call it before the first samples. */
  skipZeros(): void {
    for (const voice of this.#voices) voice.start = this.#filter.taps / 2
  }

  /** Forgets the sound, to start another stream. */
  resetMem(): void {
    this.#voices.forEach((_, i) => { this.#voices[i] = this.#silence() })
  }
}

/** `false`, and no change, when the history holds something that is no 16-bit sample. */
function toIntegers(voice: Voice): boolean {
  if (voice.history instanceof Int16Array) return true
  const integers = Int16Array.from(voice.history)
  if (!voice.history.every((x, i) => x === integers[i])) return false
  voice.history = integers
  return true
}

function toFloats(voice: Voice): void {
  if (voice.history instanceof Int16Array) voice.history = Float32Array.from(voice.history)
}

type Samples = Int16Array | Float32Array | Uint8Array

function copyIn(from: Samples, at: number, stride: number, heap: Samples, to: number, n: number): void {
  if (stride === 1) heap.set(at === 0 && n === from.length ? from : from.subarray(at, at + n), to)
  else for (let i = 0; i < n; i++) heap[to + i] = from[(at + i) * stride]!
}

function copyOut(from: Samples, to: Samples, at: number, stride: number): void {
  if (stride === 1) to.set(from, at)
  else for (let i = 0; i < from.length; i++) to[(at + i) * stride] = from[i]!
}
