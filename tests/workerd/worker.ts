// The package inside workerd, against Speex and alawmulaw. Workers cannot compile WASM from bytes,
// so both modules come from the configuration.
import assert from 'node:assert/strict'
import { alaw, mulaw } from 'alawmulaw'
import bloodWasm from 'bloodsample.wasm'
import speexWasm from 'speex.wasm'
import voiceFile from 'voice.wav'
import { createBloodsample } from 'bloodsample'
import { compare, run, samplesOfWav } from '../audio.ts'
import { loadSpeex } from '../speex.ts'

export default {
  async test() {
    const blood = createBloodsample(bloodWasm)
    const speex = await loadSpeex(speexWasm)
    const x = samplesOfWav(new Uint8Array(voiceFile))
    for (const [from, to] of [
      [24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000],
      [48000, 8000], [44100, 8000], [44100, 48000], [48000, 44100],
    ] as const) {
      const ours = run(blood.resamplerInit(1, from, to, 5), x, 480, 1, 137)
      const theirs = run(speex(1, from, to, 5), x, 480, 1, 137)
      assert.equal(ours.length, theirs.length)
      const { largest } = compare(ours, theirs)
      assert.ok(largest <= 1, `${from} to ${to}: ${largest}`)
    }
    assert.deepEqual(blood.encodeMulaw(x), Uint8Array.from(x, (s) => mulaw.encodeSample(s)))
    assert.deepEqual(blood.encodeAlaw(x), Uint8Array.from(x, (s) => alaw.encodeSample(s)))
    const codes = blood.encodeMulaw(x)
    assert.deepEqual(blood.decodeMulaw(codes), Int16Array.from(codes, (c) => mulaw.decodeSample(c)))
    assert.deepEqual(blood.decodeAlaw(codes), Int16Array.from(codes, (c) => alaw.decodeSample(c)))
  },
}
