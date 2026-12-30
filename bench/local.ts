import { bench } from './bench.ts'
import { LIBRARY_RATES } from './libraries.ts'
import { nodeLibraries } from './node-libraries.ts'
import { modules, read } from './modules.ts'

const set = process.argv[2] ?? 'phone'
const engine = process.versions.bun ? `Bun ${process.versions.bun}` : `Node ${process.versions.node}`
console.log(await bench(engine, set, {
  ...modules,
  voices: { 8000: read('tests/audio/a-8000.wav'), 16000: read('tests/audio/a-16000.wav'), 24000: read('tests/audio/a-24000.wav') },
  more: set === 'libraries' ? await nodeLibraries(LIBRARY_RATES) : [],
}))
// Some of the libraries keep the process open.
process.exit()
