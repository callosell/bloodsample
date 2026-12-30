/** 0 to 10, as in Speex, or the shorter filters made for speech between 8, 16 and 24 kHz. */
export type Quality = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 'speech'

export interface ResamplerOptions {
  /** Samples per second that go in. */
  from: number
  /** Samples per second that come out. */
  to: number
  /** The default is 5. */
  quality?: Quality
}

export interface Resampler<Output> {
  /**
   * Takes the next samples of the stream, any number of them, and returns every sample that is
   * ready. The result is a new array.
   */
  resample(input: Int16Array): Output
  /** Forgets the stream, to start another one. */
  reset(): void
  /** How far the output is behind the input, in samples that go in. */
  readonly inputDelay: number
  /** The same delay in samples that come out. */
  readonly outputDelay: number
}

export interface Bloodsample {
  createResampler(options: ResamplerOptions): Resampler<Int16Array>
  /** 24 kHz PCM to 8 kHz mu-law, in one pass. */
  createMulawDownsampler(options?: { quality?: 5 | 'speech' }): Resampler<Uint8Array>
  encodeMulaw(pcm: Int16Array): Uint8Array
  decodeMulaw(codes: Uint8Array): Int16Array
}

type Convert = (work: number, length: number, frac: number, out: number, room: number) => number

interface Exports {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(bytes: number, align: number): number
  blood_free(pointer: number, bytes: number): void
  b_taps(num: number, den: number, quality: number): number
  b_table_length(num: number, den: number, quality: number): number
  b_design(num: number, den: number, quality: number, table: number, length: number): number
  b_general(
    num: number, den: number, quality: number, frac: number,
    work: number, length: number, table: number, tableLength: number,
    floats: number, floatsLength: number, out: number, room: number,
  ): number
  b_same_24_8: Convert
  b_same_24_16: Convert
  b_same_8_16: Convert
  b_same_16_24: Convert
  b_speech_24_8: Convert
  b_speech_24_16: Convert
  b_speech_8_16: Convert
  b_speech_16_24: Convert
  b_same_24_mulaw(work: number, length: number, out: number, room: number): number
  b_speech_24_mulaw(work: number, length: number, out: number, room: number): number
  b_mulaw_encode(pcm: number, length: number, out: number, room: number): number
  b_mulaw_decode(codes: number, length: number, out: number, room: number): number
}

/** A pair of rates with a fixed filter. */
type Phone = '24_8' | '24_16' | '8_16' | '16_24'
const SAME_TAPS: Record<Phone, number> = { '24_8': 240, '24_16': 120, '8_16': 80, '16_24': 80 }
const SPEECH_TAPS: Record<Phone, number> = { '24_8': 128, '24_16': 80, '8_16': 48, '16_24': 40 }

/** The most samples that go into WASM at once, and that come out. */
const CHUNK = 4096
const ROOM = 16384

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/** What a stream needs to know about its filter. The rates are reduced. */
interface Filter<Output> {
  taps: number
  num: number
  den: number
  /** Where the samples go in WASM memory. */
  prepare(): number
  convert: Convert
  /** Copies the first `n` results out of WASM memory. */
  read(n: number): Output
}

/** Loads the module. Do this once, and share the result between all streams. */
export function createBloodsample(module: WebAssembly.Module): Bloodsample {
  const wasm = new WebAssembly.Instance(module).exports as unknown as Exports
  wasm.__wasm_call_ctors()

  function alloc(bytes: number): number {
    const pointer = wasm.blood_alloc(bytes, 16) >>> 0
    if (pointer === 0) throw new RangeError(`bloodsample: no memory for ${bytes} bytes`)
    return pointer
  }

  // Two buffers, used by every stream in turn and never freed.
  const input = alloc((CHUNK + 240) * 2)
  const output = alloc(ROOM * 2)
  let samples = new Int16Array(wasm.memory.buffer)
  let bytes = new Uint8Array(wasm.memory.buffer)

  // A third one for the general path: a filter's table, then the samples as floats and as
  // integers. It grows to the largest filter in use. The streams keep their tables in JavaScript,
  // so nothing here belongs to a stream.
  let general = 0
  let generalBytes = 0
  let loaded = ''

  function reserve(size: number): void {
    if (size <= generalBytes) return
    if (general !== 0) wasm.blood_free(general, generalBytes)
    general = generalBytes = 0
    loaded = ''
    try {
      general = alloc(size)
      generalBytes = size
    } finally {
      samples = new Int16Array(wasm.memory.buffer)
      bytes = new Uint8Array(wasm.memory.buffer)
    }
  }

  const readSamples = (n: number) => samples.slice(output >>> 1, (output >>> 1) + n)
  const readBytes = (n: number) => bytes.slice(output, output + n)

  function phoneFilter(pair: Phone, speech: boolean, num: number, den: number): Filter<Int16Array> {
    return {
      taps: (speech ? SPEECH_TAPS : SAME_TAPS)[pair], num, den,
      prepare: () => input,
      convert: wasm[`b_${speech ? 'speech' : 'same'}_${pair}`],
      read: readSamples,
    }
  }

  function generalFilter(num: number, den: number, quality: number): Filter<Int16Array> {
    const taps = wasm.b_taps(num, den, quality) >>> 0
    if (taps === 0) throw new RangeError('bloodsample: the filter for these rates is too long')
    const length = wasm.b_table_length(num, den, quality) >>> 0
    const room = taps + CHUNK
    const size = length * 4 + room * 4 + room * 2
    const key = `${num}/${den}/${quality}`
    reserve(size)
    wasm.b_design(num, den, quality, general, length)
    loaded = key
    const table = new Float32Array(wasm.memory.buffer, general, length).slice()
    return {
      taps, num, den,
      prepare() {
        reserve(size)
        if (loaded !== key) {
          new Float32Array(wasm.memory.buffer, general, length).set(table)
          loaded = key
        }
        return general + (length + room) * 4
      },
      convert: (work, count, frac, out, limit) =>
        wasm.b_general(num, den, quality, frac, work, count, general, length, general + length * 4, room, out, limit),
      read: readSamples,
    }
  }

  return {
    createResampler({ from, to, quality = 5 }) {
      for (const rate of [from, to]) {
        if (!Number.isInteger(rate) || rate < 1 || rate > 0xffffffff) {
          throw new RangeError(`bloodsample: ${rate} is not a sample rate`)
        }
      }
      const factor = gcd(from, to)
      const num = from / factor
      const den = to / factor
      const pair = `${from / 1000}_${to / 1000}`
      if ((quality === 5 || quality === 'speech') && pair in SAME_TAPS) {
        return stream(phoneFilter(pair as Phone, quality === 'speech', num, den), samplesOf)
      }
      if (quality === 'speech') {
        throw new RangeError(`bloodsample: there is no speech filter from ${from} to ${to} Hz`)
      }
      if (!Number.isInteger(quality) || quality < 0 || quality > 10) {
        throw new RangeError(`bloodsample: ${quality} is not a quality from 0 to 10`)
      }
      return stream(generalFilter(num, den, quality), samplesOf)
    },

    createMulawDownsampler({ quality = 5 } = {}) {
      if (quality !== 5 && quality !== 'speech') {
        throw new RangeError(`bloodsample: mu-law needs quality 5 or 'speech', not ${quality}`)
      }
      const run = quality === 'speech' ? wasm.b_speech_24_mulaw : wasm.b_same_24_mulaw
      const filter: Filter<Uint8Array> = {
        ...phoneFilter('24_8', quality === 'speech', 3, 1),
        convert: (work, length, _frac, out, room) => run(work, length, out, room),
        read: readBytes,
      }
      return stream(filter, bytesOf)
    },

    encodeMulaw(pcm) {
      checkSamples(pcm)
      return inChunks(pcm, bytesOf, (part, parts) => {
        samples.set(part, input >>> 1)
        wasm.b_mulaw_encode(input, part.length, output, ROOM)
        parts.push(readBytes(part.length))
      })
    },

    decodeMulaw(codes) {
      return inChunks(codes, samplesOf, (part, parts) => {
        bytes.set(part, input)
        wasm.b_mulaw_decode(input, part.length, output, ROOM)
        parts.push(readSamples(part.length))
      })
    },
  }

  /** The state is `carry`, `carried` and `frac`, and all of it is in JavaScript. */
  function stream<Output extends Int16Array | Uint8Array>(
    filter: Filter<Output>,
    create: (length: number) => Output,
  ): Resampler<Output> {
    const { taps, num, den } = filter
    const carry = new Int16Array(taps - 1)
    let carried = taps - 1
    let frac = 0

    /** Puts what `part` makes ready into `parts`. */
    function push(part: Int16Array, parts: Output[]): void {
      let work = filter.prepare()
      samples.set(carried === carry.length ? carry : carry.subarray(0, carried), work >>> 1)
      samples.set(part, (work >>> 1) + carried)
      let length = carried + part.length
      let n: number
      do {
        n = filter.convert(work, length, frac, output, ROOM)
        parts.push(filter.read(n))
        const position = frac + n * num
        const used = Math.floor(position / den)
        frac = position - used * den
        work += used * 2
        length -= used
      } while (n === ROOM)
      carry.set(samples.subarray(work >>> 1, (work >>> 1) + length))
      carried = length
    }

    return {
      resample(pcm) {
        checkSamples(pcm)
        return inChunks(pcm, create, push)
      },
      reset() {
        carry.fill(0)
        carried = taps - 1
        frac = 0
      },
      inputDelay: taps / 2,
      outputDelay: Math.floor(((taps / 2) * den + Math.floor(num / 2)) / num),
    }
  }
}

const samplesOf = (length: number) => new Int16Array(length)
const bytesOf = (length: number) => new Uint8Array(length)

/** Gives `push` at most `CHUNK` elements at a time, and joins the parts it makes. */
function inChunks<Input extends Int16Array | Uint8Array, Output extends Int16Array | Uint8Array>(
  input: Input,
  create: (length: number) => Output,
  push: (part: Input, parts: Output[]) => void,
): Output {
  const parts: Output[] = []
  if (input.length <= CHUNK) push(input, parts)
  else for (let at = 0; at < input.length; at += CHUNK) push(input.subarray(at, at + CHUNK) as Input, parts)
  if (parts.length === 1) return parts[0]!
  const whole = create(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

/** A Buffer of PCM bytes looks like an array of samples, and would come out as noise. */
function checkSamples(pcm: Int16Array): void {
  if (!(pcm instanceof Int16Array)) throw new TypeError('bloodsample: the samples must be an Int16Array')
}
