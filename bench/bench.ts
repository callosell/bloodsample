// Times the package against Speex as shipped, through the same kind of wrapper: samples are copied
// into WASM and the result is copied out.
import { mulaw } from 'alawmulaw'
import { createBloodsample, type Quality } from '../dist/index.js'
import { samplesOfWav } from '../test/audio.ts'
import { loadSpeex } from '../test/speex.ts'

export interface Assets {
  blood: WebAssembly.Module
  speex: WebAssembly.Module
  /** A voice at each rate. */
  voices: Record<number, Uint8Array>
}

// The clock of workerd moves in steps of 1 ms, so a batch has to be long.
const BATCH_MS = 50
const BATCHES = 7

export async function bench(engine: string, { blood: bloodWasm, speex: speexWasm, voices }: Assets) {
  const blood = createBloodsample(bloodWasm)
  const speex = await loadSpeex(speexWasm)

  // 100 frames of 20 ms from the middle of the voice, one after the other. A rate with no
  // recording of its own borrows the 24 kHz one, played faster.
  const frames = (rate: number) => {
    const file = samplesOfWav((voices[rate] ?? voices[24000])!)
    const size = rate / 50
    const from = Math.min(rate * 2, file.length - 1)
    let i = 0
    const all = Array.from({ length: 100 }, (_, k) => {
      const at = (from + k * size) % (file.length - size)
      return file.slice(at, at + size)
    })
    return () => all[(i = (i + 1) % 100)]!
  }

  const rows: { group: string; name: string; run: () => unknown }[] = []
  const add = (group: string, name: string, stream: { resample(x: Int16Array): unknown }, rate: number) => {
    const next = frames(rate)
    rows.push({ group, name, run: () => stream.resample(next()) })
  }
  for (const [from, to] of [[24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000]] as const) {
    const group = `${from / 1000}>${to / 1000}`
    add(group, 'Speex', speex(from, to), from)
    add(group, 'same', blood.createResampler({ from, to }), from)
    add(group, 'speech', blood.createResampler({ from, to, quality: 'speech' }), from)
  }
  {
    const down = speex(24000, 8000)
    const codes = new Uint8Array(160)
    const resample = (x: Int16Array) => {
      const pcm = down.resample(x)
      for (let i = 0; i < pcm.length; i++) codes[i] = mulaw.encodeSample(pcm[i]!)
      return codes
    }
    add('24>mu-law', 'Speex and alawmulaw', { resample }, 24000)
    add('24>mu-law', 'same', blood.createMulawDownsampler(), 24000)
    add('24>mu-law', 'speech', blood.createMulawDownsampler({ quality: 'speech' }), 24000)
  }
  {
    const next = frames(8000)
    const codes = new Uint8Array(160)
    const pcm = new Int16Array(160)
    const coded = blood.encodeMulaw(next())
    rows.push({ group: 'mu-law encode', name: 'alawmulaw', run: () => { const x = next(); for (let i = 0; i < 160; i++) codes[i] = mulaw.encodeSample(x[i]!) } })
    rows.push({ group: 'mu-law encode', name: 'bloodsample', run: () => blood.encodeMulaw(next()) })
    rows.push({ group: 'mu-law decode', name: 'alawmulaw', run: () => { for (let i = 0; i < 160; i++) pcm[i] = mulaw.decodeSample(coded[i]!) } })
    rows.push({ group: 'mu-law decode', name: 'bloodsample', run: () => blood.decodeMulaw(coded) })
  }
  for (const [from, to] of [[48000, 16000], [48000, 8000], [16000, 48000], [44100, 8000], [44100, 48000], [48000, 44100]] as const) {
    for (const quality of [0, 3, 5, 8, 10] as Quality[]) {
      const group = `${from / 1000}>${to / 1000} q${quality}`
      add(group, 'Speex', speex(from, to, quality as number), from)
      add(group, 'bloodsample', blood.createResampler({ from, to, quality }), from)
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
  const lines = [`${engine}, microseconds for 20 ms of sound: the median and the middle half of ${BATCHES} batches of ${BATCH_MS} ms`]
  let first = 0
  rows.forEach(({ group, name }, i) => {
    const t = times[i]!.sort((a, b) => a - b)
    const median = t[BATCHES >> 1]!
    if (group !== rows[i - 1]?.group) first = median
    const spread = `[${t[BATCHES >> 2]!.toFixed(2)}..${t[(BATCHES * 3) >> 2]!.toFixed(2)}]`
    lines.push(`${group.padEnd(15)} ${name.padEnd(20)} ${median.toFixed(2).padStart(6)} ${spread.padEnd(16)} ${(first / median).toFixed(1)}x`)
  })
  return lines.join('\n')
}
