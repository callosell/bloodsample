// The Speex that Callosell ships, called as Callosell calls it: one state, buffers that stay in
// WASM memory, and a copy of the result.
import createSpeex from '@echogarden/speex-resampler-wasm/simd'

export interface Reference {
  resample(input: Int16Array): Int16Array
  inputDelay: number
  outputDelay: number
}

export async function loadSpeex(wasm: WebAssembly.Module) {
  const speex = await createSpeex({
    instantiateWasm(imports: WebAssembly.Imports, receive: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) {
      const instance = new WebAssembly.Instance(wasm, imports)
      receive(instance, wasm)
      return instance.exports
    },
  })
  return (from: number, to: number, quality = 5): Reference => {
    const control = speex._malloc(12)
    const state = speex._speex_resampler_init(1, from, to, quality, control)
    if (!state) throw new Error('Speex could not start')
    let capacity = 0
    let input = 0
    let output = 0
    let result = new Int16Array(0)
    return {
      resample(samples) {
        const needed = Math.ceil((samples.length * to) / from) + 1
        const size = Math.max(needed, samples.length)
        if (size > capacity) {
          speex._free(input)
          speex._free(output)
          capacity = size
          input = speex._malloc(size * 2)
          output = speex._malloc(size * 2)
          result = new Int16Array(size)
        }
        speex.HEAP16.set(samples, input >>> 1)
        speex.HEAPU32[(control >>> 2) + 1] = samples.length
        speex.HEAPU32[(control >>> 2) + 2] = needed
        speex._speex_resampler_process_int(state, 0, input, control + 4, output, control + 8)
        if (speex.HEAPU32[(control >>> 2) + 1] !== samples.length) throw new Error('Speex left samples behind')
        const written = speex.HEAPU32[(control >>> 2) + 2]
        result.set(speex.HEAP16.subarray(output >>> 1, (output >>> 1) + written))
        return result.subarray(0, written)
      },
      inputDelay: speex._speex_resampler_get_input_latency(state),
      outputDelay: speex._speex_resampler_get_output_latency(state),
    }
  }
}
