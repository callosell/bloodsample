/** The functions of the module. A pair of numbers is a pointer and a length. */
interface Exports {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(bytes: number, align: number): number
  blood_free(pointer: number, bytes: number): void
  b_taps(num: number, den: number, quality: number): number
  b_floats_length(num: number, den: number, quality: number): number
  b_integers_length(num: number, den: number, quality: number): number
  b_spare_length(num: number, den: number, quality: number): number
  b_design(
    num: number, den: number, quality: number,
    floats: number, floatsLength: number, spare: number, spareLength: number,
  ): number
  b_quantize(
    num: number, den: number, quality: number,
    floats: number, floatsLength: number, integers: number, integersLength: number,
  ): number
  /** `mirror` is room for a copy of the samples to work on. */
  b_integers(
    num: number, den: number, quality: number, position: number, work: number, length: number,
    table: number, tableLength: number, mirror: number, mirrorLength: number, out: number, room: number, done: number,
  ): number
  b_floats: Convert
  b_floats_to_integers: Convert
  b_to_floats(integers: number, length: number, floats: number, room: number): void
  b_retune(
    num: number, den: number, quality: number, newNum: number, newDen: number, newQuality: number,
    position: number, started: number,
  ): number
  b_encode_mulaw: Codec
  b_decode_mulaw: Codec
  b_encode_alaw: Codec
  b_decode_alaw: Codec
}

type Convert = (
  num: number, den: number, quality: number, position: number, work: number, length: number,
  table: number, tableLength: number, out: number, room: number, done: number,
) => number

export type Codec = (input: number, length: number, out: number, room: number) => void

/** The most samples that go into WASM at once, and that come out. */
export const CHUNK = 4096
export const ROOM = 8192

// The block starts with the position of a channel and the results.
const SAMPLES = 16
const CODES = SAMPLES + ROOM * 4
const TABLE = CODES + ROOM

type Samples = Int16Array | Float32Array | Uint8Array

/** A place in WASM memory where results come out. */
export class Region<T extends Samples> {
  readonly #heap: T
  readonly #from: number
  #view: T

  constructor(heap: T, from: number) {
    this.#heap = heap
    this.#from = from
    this.#view = heap.subarray(from, from) as T
  }

  /** The first `n` results. The frames of a stream have one size, and a new view costs more than the copy. */
  first(n: number): T {
    if (this.#view.length !== n) this.#view = this.#heap.subarray(this.#from, this.#from + n) as T
    return this.#view
  }
}

/**
 * The module and one block of its memory, which all streams use in turn. No stream leaves anything
 * in it, so nothing has to be freed. The block grows to the longest filter in use.
 */
export class Wasm {
  readonly call: Exports
  i16!: Int16Array
  u32!: Uint32Array
  f32!: Float32Array
  u8!: Uint8Array
  /** The results as integers, as floats, and as codes of an encoder. */
  integers!: Region<Int16Array>
  floats!: Region<Float32Array>
  coded!: Region<Uint8Array>
  #block = 0
  #size = 0
  #loaded: Int16Array | Float32Array | undefined

  constructor(module: WebAssembly.Module) {
    this.call = new WebAssembly.Instance(module).exports as unknown as Exports
    this.call.__wasm_call_ctors()
    this.reserve(0, 0)
  }

  /** Makes room for a table and for the samples to work on, both in bytes. */
  reserve(table: number, work: number): void {
    const size = TABLE + table + work + 32
    if (size <= this.#size) return
    if (this.#size > 0) this.call.blood_free(this.#block, this.#size)
    this.#size = 0
    this.#loaded = undefined
    this.#block = this.call.blood_alloc(size, 16) >>> 0
    const { buffer } = this.call.memory
    this.i16 = new Int16Array(buffer)
    this.u32 = new Uint32Array(buffer)
    this.f32 = new Float32Array(buffer)
    this.u8 = new Uint8Array(buffer)
    if (this.#block === 0) throw new RangeError(`bloodsample: no memory for ${size} bytes`)
    this.#size = size
    this.integers = new Region(this.i16, this.samples >>> 1)
    this.floats = new Region(this.f32, this.samples >>> 2)
    this.coded = new Region(this.u8, this.codes)
  }

  /** Where the position of a channel goes: start, frac, magic, and then how much is done. */
  get position(): number { return this.#block }
  /** Where samples come out, or go into an encoder. */
  get samples(): number { return this.#block + SAMPLES }
  /** Where the codes of an encoder come out. */
  get codes(): number { return this.#block + CODES }
  get table(): number { return this.#block + TABLE }
  /** Where the samples to work on go, after a table of so many bytes. */
  work(table: number): number { return this.#block + TABLE + ((table + 15) & ~15) }

  /** Puts a table in place, unless it is there already. */
  load(table: Int16Array | Float32Array): void {
    if (this.#loaded === table) return
    if (table instanceof Int16Array) this.i16.set(table, this.table >>> 1)
    else this.f32.set(table, this.table >>> 2)
    this.#loaded = table
  }

  /** For whoever writes over the table. */
  unload(): void { this.#loaded = undefined }
}
