// Times the package against what Callosell ships: Speex behind its own small wrapper, and
// alawmulaw. Both sides copy samples into WASM and the result out, into an array that is used
// again.
import * as alawmulaw from 'alawmulaw'
import { createBloodsample } from 'bloodsample'
import { samplesOfWav } from '../tests/audio.ts'
import { loadRawSpeex } from '../tests/speex.ts'

// Taken out here, because esbuild puts them behind getters that V8 does not always see through.
const { encodeSample: encodeMulaw, decodeSample: decodeMulaw } = alawmulaw.mulaw
const { encodeSample: encodeAlaw, decodeSample: decodeAlaw } = alawmulaw.alaw

export interface Assets {
  blood: WebAssembly.Module
  speex: WebAssembly.Module
  /** A voice at each rate. */
  voices: Record<number, Uint8Array>
}

// The clock of workerd moves in steps of 1 ms, so a batch has to be long.
const BATCH_MS = 50
const BATCHES = 7

/** `set` is 'phone' for the phone rates and the codecs, or 'other' for the other ratios. */
export async function bench(engine: string, set: string, { blood: bloodWasm, speex: speexWasm, voices }: Assets) {
  const blood = createBloodsample(bloodWasm)
  const speex = await loadRawSpeex(speexWasm)

  /** As in Callosell's resampler.ts. */
  function shipped(from: number, to: number, quality: number): (x: Int16Array) => Int16Array {
    const control = speex._malloc(12)
    const state = speex._speex_resampler_init(1, from, to, quality, control)
    const input = speex._malloc(4096)
    const output = speex._malloc(4096)
    const result = new Int16Array(2048)
    return (x) => {
      speex.HEAP16.set(x, input >>> 1)
      speex.HEAPU32[(control + 4) >>> 2] = x.length
      speex.HEAPU32[(control + 8) >>> 2] = 2048
      speex._speex_resampler_process_int(state, 0, input, control + 4, output, control + 8)
      const written = speex.HEAPU32[(control + 8) >>> 2]
      result.set(speex.HEAP16.subarray(output >>> 1, (output >>> 1) + written))
      return result.subarray(0, written)
    }
  }

  // 100 frames of 20 ms from the middle of the voice, one after the other. A rate with no
  // recording of its own borrows the 24 kHz one, played faster.
  const frames = (rate: number) => {
    const file = samplesOfWav((voices[rate] ?? voices[24000])!)
    const size = rate / 50
    let i = 0
    const all = Array.from({ length: 100 }, (_, k) => {
      const at = (rate * 2 + k * size) % (file.length - size)
      return file.slice(at, at + size)
    })
    return () => all[(i = (i + 1) % 100)]!
  }

  const rows: { group: string; name: string; run: () => unknown }[] = []
  const pair = (from: number, to: number, quality: number) => {
    const group = `${from / 1000}>${to / 1000} q${quality}`
    const next = frames(from)
    const theirs = shipped(from, to, quality)
    const ours = blood.resamplerInit(1, from, to, quality)
    const result = new Int16Array(2048)
    rows.push({ group, name: 'Speex', run: () => theirs(next()) })
    rows.push({ group, name: 'bloodsample', run: () => ours.processInt(0, next(), result) })
  }

  if (set === 'phone') {
    for (const [from, to] of [[24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000]] as const) {
      for (const quality of [3, 5, 8]) pair(from, to, quality)
    }
    const next = frames(24000)
    const codes = new Uint8Array(160)
    const theirs = shipped(24000, 8000, 5)
    const ours = blood.resamplerInit(1, 24000, 8000, 5)
    rows.push({ group: '24>mu-law q5', name: 'Speex, alawmulaw', run: () => { const pcm = theirs(next()); for (let i = 0; i < pcm.length; i++) codes[i] = encodeMulaw(pcm[i]!) } })
    rows.push({ group: '24>mu-law q5', name: 'bloodsample', run: () => ours.processMulaw(0, next(), codes) })
    for (const n of [160, 8000]) {
      const pcm = samplesOfWav(voices[8000]!).slice(16000, 16000 + n)
      const back = new Int16Array(n)
      const out = new Uint8Array(n)
      const mu = blood.encodeMulaw(pcm)
      const a = blood.encodeAlaw(pcm)
      const codec = (what: string, js: () => void, wasm: () => void) => {
        rows.push({ group: `${what} ${n}`, name: 'alawmulaw', run: js })
        rows.push({ group: `${what} ${n}`, name: 'bloodsample', run: wasm })
      }
      codec('mu-law encode', () => { for (let i = 0; i < n; i++) out[i] = encodeMulaw(pcm[i]!) }, () => blood.encodeMulaw(pcm, out))
      codec('mu-law decode', () => { for (let i = 0; i < n; i++) back[i] = decodeMulaw(mu[i]!) }, () => blood.decodeMulaw(mu, back))
      codec('A-law encode', () => { for (let i = 0; i < n; i++) out[i] = encodeAlaw(pcm[i]!) }, () => blood.encodeAlaw(pcm, out))
      codec('A-law decode', () => { for (let i = 0; i < n; i++) back[i] = decodeAlaw(a[i]!) }, () => blood.decodeAlaw(a, back))
    }
  } else {
    for (const [from, to] of [[48000, 16000], [48000, 8000], [16000, 48000], [44100, 8000], [44100, 48000], [48000, 44100]] as const) {
      for (const quality of [0, 3, 5, 8, 10]) pair(from, to, quality)
    }
  }

  const batch = (run: () => unknown, calls: number) => {
    const start = performance.now()
    for (let k = 0; k < calls; k++) run()
    return performance.now() - start
  }
  // Warms up, and finds how many calls fill a batch.
  const calls = rows.map(({ run }) => {
    let n = 500
    // The fastest of three, or a pause for garbage would pass for a slow function.
    const fastest = () => Math.min(batch(run, n), batch(run, n), batch(run, n))
    let ms = fastest()
    while (ms < BATCH_MS / 4) {
      n *= 2
      ms = fastest()
    }
    return Math.ceil((n * BATCH_MS) / ms)
  })
  const times = rows.map((): number[] => [])
  for (let i = 0; i < BATCHES; i++) rows.forEach(({ run }, r) => times[r]!.push((batch(run, calls[r]!) * 1000) / calls[r]!))
  const lines = [`${engine}, ${set}: microseconds, the median and the middle half of ${BATCHES} batches of ${BATCH_MS} ms`]
  let first = 0
  rows.forEach(({ group, name }, i) => {
    const t = times[i]!.sort((a, b) => a - b)
    const median = t[BATCHES >> 1]!
    if (group !== rows[i - 1]?.group) first = median
    const spread = `[${t[BATCHES >> 2]!.toFixed(2)}..${t[(BATCHES * 3) >> 2]!.toFixed(2)}]`
    lines.push(`${group.padEnd(19)} ${name.padEnd(17)} ${median.toFixed(2).padStart(6)} ${spread.padEnd(16)} ${(first / median).toFixed(1)}x`)
  })
  return lines.join('\n')
}
