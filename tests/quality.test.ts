import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBloodsample } from 'bloodsample'
import { BLOOD, compare, compile, noise, run, SPEEX, voice } from './audio.ts'
import { loadSpeex } from './speex.ts'

const blood = createBloodsample(compile(BLOOD))
const speex = await loadSpeex(compile(SPEEX))
const QUALITIES = Array.from({ length: 11 }, (_, i) => i)

/** At most one step of 32,768 away, which is the last bit of a sample. */
function same(from: number, to: number, quality: number, x: Int16Array, what: string) {
  const { largest, snr } = compare(run(blood.resamplerInit(1, from, to, quality), x, 480), run(speex(1, from, to, quality), x, 480))
  assert.ok(largest <= 1 && snr > 75, `${from} to ${to} at ${quality}, ${what}: ${largest} steps, ${snr.toFixed(1)} dB`)
}

test('the phone rates sound like Speex at every quality, on two voices', () => {
  for (const [from, to] of [[24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000]] as const) {
    for (const quality of QUALITIES) {
      for (const who of ['a', 'b'] as const) same(from, to, quality, voice(who, from).subarray(0, from * 3), `voice ${who}`)
    }
  }
})

test('other ratios sound like Speex at every quality, on a voice and on loud noise', () => {
  const inputs = { voice: voice('a', 24000).subarray(0, 24000), noise: noise(24000, 32767) }
  for (const [from, to] of [
    [48000, 16000], [48000, 8000], [16000, 48000], [8000, 8000], [32000, 48000],
    [44100, 8000], [44100, 48000], [48000, 44100], [11025, 8000], [8000, 7999], [192000, 8000],
  ] as const) {
    for (const quality of QUALITIES) {
      for (const [kind, x] of Object.entries(inputs)) same(from, to, quality, x, kind)
    }
  }
})

test('the loudest noise is almost never more than one step from Speex', () => {
  // Every sample at full scale with a random sign. No sound has as much power for the rounding of
  // the taps to work on.
  const x = noise(96000, 32767).map((s) => (s < 0 ? -32768 : 32767))
  for (const [from, to] of [[24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000], [48000, 8000], [44100, 8000], [48000, 44100]] as const) {
    for (const quality of [3, 5, 8, 10]) {
      const theirs = run(speex(1, from, to, quality), x, 960)
      const ours = run(blood.resamplerInit(1, from, to, quality), x, 960)
      const { largest } = compare(ours, theirs)
      const far = theirs.filter((s, i) => Math.abs(s - ours[i]!) > 1).length
      assert.ok(largest <= 2 && far <= theirs.length / 10000, `${from} to ${to} at ${quality}: ${far} of ${theirs.length}, ${largest} steps`)
    }
  }
})

test('frames of any size give what one long frame gives', () => {
  const x = noise(20011, 20000)
  for (const [from, to] of [[24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000], [44100, 48000], [44100, 8000]] as const) {
    for (const quality of [0, 5, 10]) {
      const init = () => blood.resamplerInit(1, from, to, quality)
      const whole = run(init(), x, x.length)
      assert.deepEqual(run(init(), x, 480, 1, 137, 2, 1, 960, 333, 7, 3), whole, `${from} to ${to} at ${quality}`)
      assert.deepEqual(run(init(), x.subarray(0, 1000), 1), run(init(), x.subarray(0, 1000), 1000), `${from} to ${to} at ${quality}`)
    }
  }
})

test('quiet and loud parts in one stream sound like Speex, up to the limit between them', () => {
  const x = noise(48000, 32767)
  // The limit itself, one step over it on each side, all of full scale, and half of it.
  const kinds = [[-16384, 16383], [-16383, 16384], [-16385, 16382], [-32768, 32767], undefined] as const
  const lengths = [1500, 37, 400, 900]
  for (let at = 0, k = 0; at < x.length; k++) {
    const part = x.subarray(at, at += lengths[k % lengths.length]!)
    const kind = kinds[k % kinds.length]
    part.forEach((s, i) => { part[i] = kind ? kind[s < 0 ? 0 : 1] : s >> 1 })
  }
  for (const [from, to] of [
    [24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000], [48000, 16000], [48000, 8000], [16000, 48000], [8000, 8000], [32000, 16000],
  ] as const) {
    for (const quality of QUALITIES) {
      same(from, to, quality, x, 'loud and quiet parts')
      const init = () => blood.resamplerInit(1, from, to, quality)
      const pieces = compare(run(init(), x, 480, 1, 137, 960, 333, 7), run(init(), x, 960))
      assert.ok(pieces.largest <= 1, `${from} to ${to} at ${quality}, in pieces: ${pieces.largest} steps`)
    }
  }
})

test('the worst possible input clips and never wraps', () => {
  for (const [from, to] of [[24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000], [48000, 8000], [44100, 8000], [44100, 48000]] as const) {
    for (const quality of [0, 3, 5, 8, 10]) {
      const stream = blood.resamplerInit(1, from, to, quality)
      const length = stream.getInputLatency() * 2 + 2
      // The last three outputs go through every phase of the phone filters.
      const last = (x: Int16Array) => {
        stream.resetMem()
        return run(stream, x, length).slice(-3)
      }
      const clicks = Array.from({ length }, (_, i) => last(new Int16Array(length).fill(32767, i, i + 1)))
      for (let k = 0; k < 3; k++) {
        // Full scale with the sign of each tap drives an output further than anything else can.
        const worst = Int16Array.from(clicks, (answer) => (answer[k]! < 0 ? -32768 : 32767))
        assert.equal(last(worst)[k], 32767, `${from} to ${to} at ${quality}`)
        assert.equal(last(worst.map((s) => -1 - s))[k], -32768, `${from} to ${to} at ${quality}`)
      }
    }
  }
})
