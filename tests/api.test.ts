import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBloodsample } from 'bloodsample'
import { BLOOD, compile, noise, run, SPEEX } from './audio.ts'
import { loadSpeex } from './speex.ts'

const module = compile(BLOOD)
const blood = createBloodsample(module)
const speex = await loadSpeex(compile(SPEEX))

const RATES = [8000, 11025, 16000, 22050, 24000, 44100, 48000]

/** The same random numbers for the same seed. */
function dice(seed: number) {
  let x = seed * 2654435761 + 1
  return (n: number) => {
    x = Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9
    return ((x ^ (x >>> 13)) >>> 0) % n
  }
}

// Every function of Speex's API, in an order that a person would not think of. A wrong history
// after a new rate or quality, a wrong stride or a lost sample shows up here.
test('300 random sequences of calls give what Speex gives', () => {
  const sound = noise(4096, 25000)
  for (let seed = 0; seed < 300; seed++) {
    const roll = dice(seed)
    const channels = 1 + roll(3)
    const rate = () => RATES[roll(RATES.length)]!
    const first = [channels, rate(), rate(), roll(11)] as const
    const ours = blood.resamplerInit(...first)
    const theirs = speex(...first)
    const log = [`seed ${seed}: init(${first})`]
    const both = <T>(name: string, call: (s: typeof ours | typeof theirs) => T) => {
      log.push(name)
      assert.deepEqual(call(ours), call(theirs), log.join(', '))
    }
    for (let step = 0; step < 25; step++) {
      const kind = roll(12)
      if (kind < 7) {
        const interleaved = kind % 2 === 1
        const floats = roll(3) === 0
        const n = roll(500)
        const at = roll(1000)
        const wide = interleaved ? channels : ours.getInputStride()
        const input = floats
          ? Float32Array.from(sound.subarray(at, at + n * wide), (s) => s * 0.7)
          : sound.slice(at, at + n * wide)
        const { num, den } = ours.getRatio()
        // Room for everything, history of a longer filter included.
        const room = (Math.ceil(((n + 2000) * den) / num) + 1) * (interleaved ? channels : ours.getOutputStride())
        const channel = roll(channels)
        log.push(`${interleaved ? 'interleaved' : `channel ${channel}`} ${floats ? 'floats' : 'integers'} ${n}`)
        const go = (s: typeof ours | typeof theirs) => {
          const output = floats ? new Float32Array(room) : new Int16Array(room)
          const count = floats
            ? interleaved ? s.processInterleavedFloat(input as Float32Array, output as Float32Array) : s.processFloat(channel, input as Float32Array, output as Float32Array)
            : interleaved ? s.processInterleavedInt(input as Int16Array, output as Int16Array) : s.processInt(channel, input as Int16Array, output as Int16Array)
          return { output, count }
        }
        const a = go(ours)
        const b = go(theirs)
        assert.deepEqual(a.count, b.count, log.join(', '))
        const wrong = a.output.findIndex((s, i) => s !== b.output[i])
        assert.equal(wrong, -1, `sample ${wrong} is ${a.output[wrong]}, and ${b.output[wrong]} in Speex: ${log.join(', ')}`)
      } else if (kind === 7) {
        const [a, b] = [rate(), rate()]
        both(`setRate(${a}, ${b})`, (s) => s.setRate(a, b))
      } else if (kind === 8) {
        const quality = roll(11)
        both(`setQuality(${quality})`, (s) => s.setQuality(quality))
      } else if (kind === 9) {
        const [a, b] = [1 + roll(3), 1 + roll(3)]
        both(`strides ${a} ${b}`, (s) => { s.setInputStride(a); s.setOutputStride(b) })
      } else if (kind === 10) {
        const [num, den] = [1 + roll(300), 1 + roll(300)]
        if (num < den * 8) both(`setRateFrac(${num}, ${den})`, (s) => s.setRateFrac(num, den, num * 100, den * 100))
      } else if (channels === 1) {
        // Speex forgets to clear the other channels of a reset.
        if (roll(2) === 0) both('resetMem', (s) => s.resetMem())
        else both('skipZeros', (s) => s.skipZeros())
      }
      both('getters', (s) => [s.getRate(), s.getRatio(), s.getQuality(), s.getInputStride(), s.getOutputStride(), s.getInputLatency(), s.getOutputLatency()])
    }
  }
})

test('a full output stops the stream, and the rest of the input goes on from there', () => {
  const x = noise(6000, 20000)
  for (const [from, to] of [[8000, 48000], [48000, 8000], [44100, 48000], [24000, 16000], [1, 30000]] as const) {
    const input = from === 1 ? x.subarray(0, 40) : x
    const pieces = (s: ReturnType<typeof blood.resamplerInit> | ReturnType<typeof speex>, room: number) => {
      const out: number[] = []
      const piece = new Int16Array(room)
      for (let at = 0; at < input.length;) {
        const { inLen, outLen } = s.processInt(0, input.subarray(at), piece)
        for (const y of piece.subarray(0, outLen)) out.push(y)
        at += inLen
        assert.ok(inLen > 0 || outLen > 0, 'the stream is stuck')
      }
      return out
    }
    const whole = run(blood.resamplerInit(1, from, to, 5), input, input.length)
    const ours = pieces(blood.resamplerInit(1, from, to, 5), 97)
    assert.deepEqual(ours, Array.from(whole.subarray(0, ours.length)), `${from} to ${to}`)
    assert.ok(whole.length - ours.length <= Math.ceil(to / from), `${from} to ${to}: ${whole.length - ours.length} missing`)
    const theirs = pieces(speex(1, from, to, 5), 97)
    assert.deepEqual(theirs, Array.from(whole.subarray(0, theirs.length)), `${from} to ${to}`)
  }
})

test('a reset clears every channel, and streams do not disturb each other', () => {
  const x = noise(960, 20000)
  // A new instance, so that its memory has to grow while the first streams are in use.
  const fresh = createBloodsample(module)
  const all = RATES.flatMap((from) => [0, 5, 10].map((quality) => [2, from, 16000, quality] as const))
  const go = (s: ReturnType<typeof blood.resamplerInit>) => {
    const { num, den } = s.getRatio()
    const out = new Int16Array(2 * Math.ceil((480 * den) / num) + 2)
    return out.slice(0, s.processInterleavedInt(x, out).outLen * 2)
  }
  const streams = all.map((init) => fresh.resamplerInit(...init))
  const rounds = [0, 1, 2].map(() => streams.map(go))
  all.forEach((init, i) => {
    const alone = blood.resamplerInit(...init)
    for (const round of rounds) assert.deepEqual(round[i], go(alone), `${init}`)
    streams[i]!.resetMem()
    assert.deepEqual(go(streams[i]!), rounds[0]![i], `${init} after a reset`)
  })
})

test('what cannot work is refused, and the stream goes on', () => {
  const s = blood.resamplerInit(1, 8000, 16000, 5)
  const out = new Int16Array(400)
  assert.throws(() => s.processInt(0, Buffer.alloc(320) as unknown as Int16Array, out), RangeError)
  assert.throws(() => blood.encodeMulaw(Buffer.alloc(320) as unknown as Int16Array), RangeError)
  assert.throws(() => s.processInt(1, new Int16Array(160), out), RangeError)
  assert.throws(() => s.setQuality(11), RangeError)
  assert.throws(() => s.setRate(4294967291, 1), RangeError)
  for (const [from, to] of [[0, 8000], [8000, -1], [8000.5, 8000], [NaN, 8000], [2 ** 32, 8000]] as const) {
    assert.throws(() => blood.resamplerInit(1, from, to, 5), RangeError, `${from} to ${to}`)
  }
  assert.throws(() => blood.decodeMulaw(new Uint8Array(10), new Int16Array(9)), RangeError)
  assert.deepEqual(s.getRate(), { inRate: 8000, outRate: 16000 })
  assert.deepEqual(s.processInt(0, new Int16Array(160), out), { inLen: 160, outLen: 320 })
})
