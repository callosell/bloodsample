// What each resampler does to the sound, next to its speed: node bench/quality.ts
//
// Tones go in, in frames of 20 ms. "Loss" is the level at 3,400 Hz, the edge of the phone band.
// "Added" is the loudest thing in the output that was not in the input, under the tone: aliases,
// images, clicks between frames and rounding. "Delay" is the longest that sound stays in
// the resampler.
import { libraries, LIBRARY_RATES, type Library } from './libraries.ts'
import { modules } from './modules.ts'
import { nodeLibraries } from './node-libraries.ts'

const AMPLITUDE = 16000

/** Everything that comes out, and how much of it there was after each frame. */
function play({ start }: Library, from: number, to: number, x: Int16Array) {
  const stream = start(from, to)
  const out: number[] = []
  const lengths: number[] = []
  for (let at = 0; at < x.length; at += from / 50) {
    for (const y of stream(x.slice(at, at + from / 50))) out.push(y)
    lengths.push(out.length)
  }
  return { out, lengths }
}

/** The level of a tone in the output, and of all the rest, both in dB against the tone that went in. */
function measure(library: Library, from: number, to: number, hz: number) {
  const x = Int16Array.from({ length: from }, (_, i) => Math.round(AMPLITUDE * Math.sin((2 * Math.PI * hz * i) / from)))
  const y = play(library, from, to, x).out
  // Whole periods, as every tone is a multiple of 100 Hz, and late enough for the slowest one.
  const n = to / 5
  const part = y.slice(to / 2, to / 2 + n)
  let re = 0
  let im = 0
  part.forEach((s, i) => {
    re += s * Math.cos((2 * Math.PI * hz * i) / to)
    im += s * Math.sin((2 * Math.PI * hz * i) / to)
  })
  re *= 2 / n
  im *= 2 / n
  const rest = part.reduce((sum, s, i) =>
    sum + (s - re * Math.cos((2 * Math.PI * hz * i) / to) - im * Math.sin((2 * Math.PI * hz * i) / to)) ** 2, 0) / n
  const all = part.reduce((sum, s) => sum + s * s, 0) / n
  const dB = (power: number) => 10 * Math.log10((2 * power) / AMPLITUDE ** 2 + 1e-12)
  return { level: dB((re * re + im * im) / 2), rest: dB(rest), all: dB(all) }
}

/** The longest time that sound stays inside. Some give their output in large blocks. */
function delay(library: Library, from: number, to: number): number {
  const x = new Int16Array(from)
  const at = from / 4
  for (let i = -8; i <= 8; i++) x[at + i] = Math.round(20000 * Math.exp(-(i * i) / 8))
  const { out, lengths } = play(library, from, to, x)
  let sum = 0
  let weighted = 0
  out.forEach((s, i) => { sum += s; weighted += s * i })
  const shift = weighted / sum / to - at / from
  return Math.max(...lengths.slice(10).map((n, i) => (i + 11) / 50 - (n / to - shift))) * 1000
}

const all = [...await libraries(modules), ...await nodeLibraries(LIBRARY_RATES)]
for (const [from, to] of [[24000, 8000], [8000, 16000]] as const) {
  console.log(`\n| ${from / 1000} to ${to / 1000} kHz | Loss | Added | Delay |\n| --- | ---: | ---: | ---: |`)
  for (const library of all) {
    const inside = [300, 1000, 2000, 3000, 3400].map((hz) => measure(library, from, to, hz))
    // Above half the new rate, whatever comes out is an alias.
    const outside: number[] = []
    if (to < from) for (let hz = 4600; hz < from / 2; hz += 400) outside.push(measure(library, from, to, hz).all)
    const added = Math.max(...inside.map((m) => m.rest), ...outside)
    console.log(`| ${library.name} | ${(-inside.at(-1)!.level).toFixed(2)} dB | ${added.toFixed(0)} dB | ${delay(library, from, to).toFixed(1)} ms |`)
  }
}
process.exit()
