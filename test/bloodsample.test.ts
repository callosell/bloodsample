import assert from 'node:assert/strict'
import { test } from 'node:test'
import alawmulaw from 'alawmulaw'
import { createBloodsample, type Quality, type ResamplerOptions } from '../dist/index.js'
import { compare, compile, noise, run, SPEEX, voice } from './audio.ts'
import { loadSpeex } from './speex.ts'

const { mulaw } = alawmulaw
const module = compile('bloodsample.wasm')
const blood = createBloodsample(module)
const speex = await loadSpeex(compile(SPEEX))

const PHONE = [[24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000]] as const
// The first three have a direct table at most qualities, and the others an interpolated one.
const GENERAL = [
  [48000, 16000], [48000, 8000], [16000, 48000],
  [44100, 8000], [44100, 48000], [48000, 44100],
] as const
const ODD = [480, 1, 137, 2, 1, 960, 333, 7, 3]

const every: ResamplerOptions[] = [
  ...PHONE.flatMap(([from, to]) => ([5, 'speech'] as Quality[]).map((quality) => ({ from, to, quality }))),
  ...GENERAL.flatMap(([from, to]) => ([0, 3, 5, 8, 10] as Quality[]).map((quality) => ({ from, to, quality }))),
]
const name = (o: ResamplerOptions) => `${o.from} to ${o.to} at ${o.quality}`

test('mu-law is the same as alawmulaw for every code and every sample', () => {
  const codes = Uint8Array.from({ length: 256 }, (_, i) => i)
  assert.deepEqual(blood.decodeMulaw(codes), Int16Array.from(codes, (c) => mulaw.decodeSample(c)))
  const pcm = Int16Array.from({ length: 65536 }, (_, i) => i - 32768)
  assert.deepEqual(blood.encodeMulaw(pcm), Uint8Array.from(pcm, (s) => mulaw.encodeSample(s)))
  // Longer than one trip through WASM, with a tail that is no multiple of 16.
  const long = Uint8Array.from({ length: 10007 }, (_, i) => (i * 31) >> 3)
  assert.deepEqual(blood.decodeMulaw(long), Int16Array.from(long, (c) => mulaw.decodeSample(c)))
})

test('the phone filters are at most 8 steps away from Speex on two voices', () => {
  for (const [from, to] of PHONE) {
    for (const who of ['a', 'b'] as const) {
      const x = voice(who, from)
      const ours = run(blood.createResampler({ from, to }), x, from / 50)
      const { largest } = compare(ours, run(speex(from, to), x, from / 50))
      assert.ok(largest <= 8, `${from} to ${to}, voice ${who}: ${largest}`)
    }
  }
})

test('the general path is at most 1 step away from Speex', () => {
  const inputs = { voice: voice('a', 24000).subarray(0, 48000), noise: noise(48000, 32767) }
  for (const [from, to] of [...GENERAL, [11025, 8000], [8000, 8000], [192000, 8000], [8000, 7999], [7, 5]] as const) {
    for (const quality of [0, 3, 5, 8, 10] as const) {
      for (const [kind, x] of Object.entries(inputs)) {
        const ours = run(blood.createResampler({ from, to, quality }), x, 480)
        const { largest, snr } = compare(ours, run(speex(from, to, quality), x, 480))
        assert.ok(largest <= 1 && snr > 95, `${from} to ${to} at ${quality}, ${kind}: ${largest}, ${snr} dB`)
      }
    }
  }
})

test('each frame gives as many samples as Speex does, with the same delay', () => {
  const x = noise(9000, 20000)
  for (const o of every.filter((o) => o.quality !== 'speech')) {
    const ours = blood.createResampler(o)
    const theirs = speex(o.from, o.to, o.quality as number)
    assert.equal(ours.inputDelay, theirs.inputDelay, name(o))
    assert.equal(ours.outputDelay, theirs.outputDelay, name(o))
    for (let at = 0, i = 0; at < x.length; i++) {
      const frame = x.subarray(at, at + ODD[i % ODD.length]!)
      assert.equal(ours.resample(frame).length, theirs.resample(frame).length, `${name(o)}, frame ${i}`)
      at += frame.length
    }
  }
})

test('frames of any size give what one long frame gives', () => {
  // Longer than one trip through WASM.
  const x = noise(20011, 20000)
  for (const o of every) {
    const whole = Array.from(blood.createResampler(o).resample(x))
    assert.deepEqual(run(blood.createResampler(o), x, ...ODD), whole, name(o))
    assert.deepEqual(run(blood.createResampler(o), x.subarray(0, 1500), 1), whole.slice(0, run(blood.createResampler(o), x.subarray(0, 1500), 1500).length), name(o))
  }
})

test('one sample can give more output than fits in one trip through WASM', () => {
  const x = noise(40, 20000)
  const ours = run(blood.createResampler({ from: 1, to: 48000 }), x, 3)
  const theirs = run(speex(1, 48000), x, 40)
  assert.equal(ours.length, 40 * 48000)
  assert.ok(compare(ours, theirs).largest <= 1)
})

test('24 kHz to mu-law in one pass gives the same codes as two', () => {
  const x = noise(20011, 32767)
  for (const quality of [5, 'speech'] as const) {
    const two = blood.encodeMulaw(blood.createResampler({ from: 24000, to: 8000, quality }).resample(x))
    assert.deepEqual(run(blood.createMulawDownsampler({ quality }), x, ...ODD), Array.from(two))
  }
})

test('the worst possible input clips and never wraps', () => {
  for (const o of every) {
    const stream = blood.createResampler(o)
    const length = stream.inputDelay * 2 + 2
    // The last three outputs go through every phase of the phone filters.
    const last = (x: Int16Array) => {
      stream.reset()
      return stream.resample(x).slice(-3)
    }
    const clicks = Array.from({ length }, (_, i) => last(new Int16Array(length).fill(32767, i, i + 1)))
    for (let k = 0; k < 3; k++) {
      // Full scale with the sign of each tap drives an output further than anything else can.
      const worst = Int16Array.from(clicks, (answer) => (answer[k]! < 0 ? -32768 : 32767))
      assert.equal(last(worst)[k], 32767, name(o))
      assert.equal(last(worst.map((s) => -1 - s))[k], -32768, name(o))
    }
  }
})

test('streams with different filters do not disturb each other, and reset starts anew', () => {
  const x = noise(4800, 20000)
  // A new instance, so that its memory has to grow while the first streams are in use.
  const fresh = createBloodsample(module)
  const streams = every.map((o) => ({ o, stream: fresh.createResampler(o), out: [] as number[] }))
  for (let at = 0; at < x.length; at += 480) {
    for (const s of streams) s.out.push(...s.stream.resample(x.subarray(at, at + 480)))
  }
  for (const s of streams) {
    assert.deepEqual(s.out, run(blood.createResampler(s.o), x, 480), name(s.o))
    s.stream.resample(x.subarray(0, 77))
    s.stream.reset()
    assert.deepEqual(run(s.stream, x, 480), s.out, `${name(s.o)} after a reset`)
  }
})

test('bytes are refused as samples, and rates without a filter are refused', () => {
  const stream = blood.createResampler({ from: 8000, to: 16000 })
  assert.throws(() => stream.resample(Buffer.alloc(320) as unknown as Int16Array), TypeError)
  assert.throws(() => blood.encodeMulaw(Buffer.alloc(320) as unknown as Int16Array), TypeError)
  for (const [from, to] of [[0, 8000], [8000, -1], [8000.5, 8000], [NaN, 8000], [2 ** 32, 8000], [4294967291, 1]]) {
    assert.throws(() => blood.createResampler({ from: from!, to: to! }), RangeError, `${from} to ${to}`)
  }
  assert.throws(() => blood.createResampler({ from: 48000, to: 8000, quality: 'speech' }), RangeError)
  // The instance still works after a refusal.
  assert.equal(stream.resample(new Int16Array(160)).length, 320)
})
