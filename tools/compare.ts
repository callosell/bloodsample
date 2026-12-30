// Counts the samples that differ from Speex, at all eleven qualities: bun run compare
import { createBloodsample } from 'bloodsample'
import { BLOOD, compile, noise, run, SPEEX, voice } from '../tests/audio.ts'
import { loadSpeex } from '../tests/speex.ts'

const blood = createBloodsample(compile(BLOOD))
const speex = await loadSpeex(compile(SPEEX))
const sounds = [voice('a', 24000).subarray(0, 48000), voice('b', 24000).subarray(0, 48000), noise(48000, 32767)]

console.log('| kHz | Samples compared | Different |\n| --- | ---: | ---: |')
for (const [from, to] of [
  [24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000], [48000, 24000], [24000, 48000], [48000, 16000],
  [16000, 48000], [48000, 8000], [8000, 48000], [44100, 8000], [44100, 16000], [44100, 48000], [48000, 44100],
] as const) {
  let all = 0
  let different = 0
  for (let quality = 0; quality <= 10; quality++) {
    for (const x of sounds) {
      const ours = run(blood.resamplerInit(1, from, to, quality), x, from / 50)
      const theirs = run(speex(1, from, to, quality), x, from / 50)
      all += Math.max(ours.length, theirs.length)
      for (let i = 0; i < Math.max(ours.length, theirs.length); i++) if (ours[i] !== theirs[i]) different++
    }
  }
  console.log(`| ${from / 1000} to ${to / 1000} | ${all.toLocaleString('en')} | ${different} |`)
}
