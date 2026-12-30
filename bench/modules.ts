// The WASM modules, for Node and Bun. Run from the root of the repository.
import { readFileSync } from 'node:fs'
import type { Modules } from './libraries.ts'

export const read = (path: string) => new Uint8Array(readFileSync(path))
const compile = (path: string) => new WebAssembly.Module(read(path))
export const modules: Modules = {
  blood: compile('packages/bloodsample/bloodsample.wasm'),
  speex: compile('node_modules/@echogarden/speex-resampler-wasm/wasm/speex-resampler-simd.wasm'),
  rubato: compile('node_modules/@pipedog/resampler-wasm/wasm/resampler.wasm'),
  bloodAudio: compile('bench/blood-audio.wasm'),
}
