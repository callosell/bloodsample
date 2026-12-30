// The package inside workerd, against Speex. Workers cannot compile WASM from bytes, so both
// modules come from the configuration.
import assert from 'node:assert/strict'
import { mulaw } from 'alawmulaw'
import bloodWasm from 'bloodsample.wasm'
import speexWasm from 'speex.wasm'
import voiceFile from 'voice.wav'
import { createBloodsample } from '../../dist/index.js'
import { compare, run, samplesOfWav } from '../audio.ts'
import { loadSpeex } from '../speex.ts'

export default {
  async test() {
    const blood = createBloodsample(bloodWasm)
    const speex = await loadSpeex(speexWasm)
    const x = samplesOfWav(new Uint8Array(voiceFile))
    for (const [from, to, steps] of [
      [24000, 8000, 8], [24000, 16000, 8], [8000, 16000, 8], [16000, 24000, 8],
      [48000, 8000, 1], [44100, 8000, 1], [44100, 48000, 1], [48000, 44100, 1],
    ] as const) {
      const ours = run(blood.createResampler({ from, to }), x, 480, 1, 137)
      const theirs = run(speex(from, to), x, 480, 1, 137)
      assert.equal(ours.length, theirs.length)
      const { largest } = compare(ours, theirs)
      assert.ok(largest <= steps, `${from} to ${to}: ${largest}`)
    }
    const codes = blood.createMulawDownsampler().resample(x)
    assert.deepEqual(codes, blood.encodeMulaw(blood.createResampler({ from: 24000, to: 8000 }).resample(x)))
    assert.deepEqual(blood.decodeMulaw(codes), Int16Array.from(codes, (c) => mulaw.decodeSample(c)))
  },
}
