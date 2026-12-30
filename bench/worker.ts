import blood from 'bloodsample.wasm'
import bloodAudio from 'blood-audio.wasm'
import rubato from 'rubato.wasm'
import speex from 'speex.wasm'
import voice8 from 'a-8000.wav'
import voice16 from 'a-16000.wav'
import voice24 from 'a-24000.wav'
import { bench } from './bench.ts'

const voices = { 8000: new Uint8Array(voice8), 16000: new Uint8Array(voice16), 24000: new Uint8Array(voice24) }
export default {
  async test(_: unknown, env: { SET: string }) {
    console.log(await bench('workerd', env.SET, { blood, speex, rubato, bloodAudio, voices }))
  },
}
