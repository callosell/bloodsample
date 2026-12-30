// The Speex that Callosell ships, behind the same methods as the package, so that a test can do
// the same to both.
import createSpeex from '@echogarden/speex-resampler-wasm/simd'

type Samples = Int16Array | Float32Array

/** The functions of the C library, by their names in C. */
export async function loadRawSpeex(wasm: WebAssembly.Module): Promise<any> {
  return createSpeex({
    instantiateWasm(imports: WebAssembly.Imports, receive: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) {
      const instance = new WebAssembly.Instance(wasm, imports)
      receive(instance, wasm)
      return instance.exports
    },
  })
}

export async function loadSpeex(wasm: WebAssembly.Module) {
  const speex = await loadRawSpeex(wasm)
  return (channels: number, inRate: number, outRate: number, quality: number) =>
    new Reference(speex, channels, inRate, outRate, quality)
}

export class Reference {
  #speex: any
  #control: number
  #state: number
  #size = 0
  #input = 0
  #output = 0
  #channels: number

  constructor(speex: any, channels: number, inRate: number, outRate: number, quality: number) {
    this.#speex = speex
    this.#channels = channels
    this.#control = speex._malloc(16)
    this.#state = speex._speex_resampler_init(channels, inRate, outRate, quality, this.#control)
    if (!this.#state) throw new Error('Speex could not start')
  }

  #run(call: (input: number, inLen: number, output: number, outLen: number) => number, input: Samples, inLen: number, output: Samples, outLen: number) {
    const speex = this.#speex
    const size = Math.max(input.byteLength, output.byteLength, 16)
    if (size > this.#size) {
      speex._free(this.#input)
      speex._free(this.#output)
      this.#input = speex._malloc(size)
      this.#output = speex._malloc(size)
      this.#size = size
    }
    const heap = () => (output instanceof Int16Array ? speex.HEAP16 : speex.HEAPF32) as Int16Array
    const each = output.BYTES_PER_ELEMENT
    heap().set(input, this.#input / each)
    // Speex skips places when the stride is over 1.
    heap().fill(0, this.#output / each, this.#output / each + output.length)
    const lengths = this.#control >>> 2
    speex.HEAPU32[lengths] = inLen
    speex.HEAPU32[lengths + 1] = outLen
    const error = call(this.#input, this.#control, this.#output, this.#control + 4)
    if (error) throw new Error(`Speex failed: ${error}`)
    output.set(heap().subarray(this.#output / each, this.#output / each + output.length))
    return { inLen: speex.HEAPU32[lengths] as number, outLen: speex.HEAPU32[lengths + 1] as number }
  }

  processInt(channel: number, input: Int16Array, output: Int16Array) {
    const s = this.#speex
    return this.#run((...a) => s._speex_resampler_process_int(this.#state, channel, ...a), input, Math.ceil(input.length / this.getInputStride()), output, Math.ceil(output.length / this.getOutputStride()))
  }
  processFloat(channel: number, input: Float32Array, output: Float32Array) {
    const s = this.#speex
    return this.#run((...a) => s._speex_resampler_process_float(this.#state, channel, ...a), input, Math.ceil(input.length / this.getInputStride()), output, Math.ceil(output.length / this.getOutputStride()))
  }
  processInterleavedInt(input: Int16Array, output: Int16Array) {
    const s = this.#speex
    return this.#run((...a) => s._speex_resampler_process_interleaved_int(this.#state, ...a), input, input.length / this.#channels, output, output.length / this.#channels)
  }
  processInterleavedFloat(input: Float32Array, output: Float32Array) {
    const s = this.#speex
    return this.#run((...a) => s._speex_resampler_process_interleaved_float(this.#state, ...a), input, input.length / this.#channels, output, output.length / this.#channels)
  }
  setRate(inRate: number, outRate: number) { this.#speex._speex_resampler_set_rate(this.#state, inRate, outRate) }
  setRateFrac(num: number, den: number, inRate: number, outRate: number) { this.#speex._speex_resampler_set_rate_frac(this.#state, num, den, inRate, outRate) }
  #pair(name: string): [number, number] {
    this.#speex[name](this.#state, this.#control, this.#control + 4)
    return [this.#speex.HEAPU32[this.#control >>> 2], this.#speex.HEAPU32[(this.#control >>> 2) + 1]]
  }
  getRate() { const [inRate, outRate] = this.#pair('_speex_resampler_get_rate'); return { inRate, outRate } }
  getRatio() { const [num, den] = this.#pair('_speex_resampler_get_ratio'); return { num, den } }
  setQuality(quality: number) { this.#speex._speex_resampler_set_quality(this.#state, quality) }
  getQuality() { return this.#pair('_speex_resampler_get_quality')[0] }
  setInputStride(stride: number) { this.#speex._speex_resampler_set_input_stride(this.#state, stride) }
  getInputStride() { return this.#pair('_speex_resampler_get_input_stride')[0] }
  setOutputStride(stride: number) { this.#speex._speex_resampler_set_output_stride(this.#state, stride) }
  getOutputStride() { return this.#pair('_speex_resampler_get_output_stride')[0] }
  getInputLatency(): number { return this.#speex._speex_resampler_get_input_latency(this.#state) }
  getOutputLatency(): number { return this.#speex._speex_resampler_get_output_latency(this.#state) }
  skipZeros() { this.#speex._speex_resampler_skip_zeros(this.#state) }
  resetMem() { this.#speex._speex_resampler_reset_mem(this.#state) }
}
