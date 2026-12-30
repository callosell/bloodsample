// Prints how far the package is from Speex: bun run compare
import { createBloodsample } from 'bloodsample'
import { BLOOD, compare, compile, noise, run, SPEEX, voice } from '../tests/audio.ts'
import { loadSpeex } from '../tests/speex.ts'

const blood = createBloodsample(compile(BLOOD))
const speex = await loadSpeex(compile(SPEEX))
const QUALITIES = [0, 3, 5, 8, 10]
const cell = (from: number, to: number, quality: number, x: Int16Array) => {
  const { largest, snr } = compare(run(blood.resamplerInit(1, from, to, quality), x, from / 50), run(speex(1, from, to, quality), x, from / 50))
  return `${largest}, ${snr.toFixed(0)} dB`
}

const table = (what: string, rows: [string, (quality: number) => string][]) => {
  console.log(`\n| ${what} | ${QUALITIES.map((q) => `Quality ${q}`).join(' | ')} |\n| --- |${' ---: |'.repeat(QUALITIES.length)}`)
  for (const [name, cells] of rows) console.log(`| ${name} | ${QUALITIES.map(cells).join(' | ')} |`)
}
table('kHz, voice', ([[24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000]] as const).flatMap(([from, to]) =>
  (['a', 'b'] as const).map((who) => [`${from / 1000} to ${to / 1000}, ${who}`, (q: number) => cell(from, to, q, voice(who, from))] as [string, (q: number) => string])))
const inputs = { voice: voice('a', 24000), noise: noise(96000, 32767) }
table('kHz, sound', ([[48000, 16000], [48000, 8000], [16000, 48000], [44100, 8000], [44100, 48000], [48000, 44100]] as const).flatMap(([from, to]) =>
  Object.entries(inputs).map(([kind, x]) => [`${from / 1000} to ${to / 1000}, ${kind}`, (q: number) => cell(from, to, q, x)] as [string, (q: number) => string])))
