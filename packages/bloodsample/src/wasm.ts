/** The functions of the module. A pair of numbers is a pointer and a length. */
interface Exports {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(bytes: number, align: number): number
  blood_free(pointer: number, bytes: number): void
  b_taps(num: number, den: number, quality: number): number
  b_floats_length(num: number, den: number, quality: number): number
  b_integers_length(num: number, den: number, quality: number): number
  b_design(num: number, den: number, quality: number, floats: number, length: number): number
  b_quantize(
    num: number, den: number, quality: number,
    floats: number, floatsLength: number, integers: number, integersLength: number,
  ): number
  b_integers: Convert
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
