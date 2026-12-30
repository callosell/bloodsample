import { readFileSync } from 'node:fs'
import { bench } from './bench.ts'

const read = (path: string) => new Uint8Array(readFileSync(path))
const engine = process.versions.bun ? `Bun ${process.versions.bun}` : `Node ${process.versions.node}`
console.log(await bench(engine, process.argv[2] ?? 'phone', {
  blood: new WebAssembly.Module(read('packages/bloodsample/bloodsample.wasm')),
  speex: new WebAssembly.Module(read('node_modules/@echogarden/speex-resampler-wasm/wasm/speex-resampler-simd.wasm')),
  voices: { 8000: read('tests/audio/a-8000.wav'), 16000: read('tests/audio/a-16000.wav'), 24000: read('tests/audio/a-24000.wav') },
}))
