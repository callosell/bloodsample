// Prints how far the package is from Speex: node tools/compare.ts
import { createBloodsample } from '../dist/index.js'
import { compare, compile, noise, run, SPEEX, voice } from '../test/audio.ts'
import { loadSpeex } from '../test/speex.ts'

const blood = createBloodsample(compile('bloodsample.wasm'))
const speex = await loadSpeex(compile(SPEEX))
const show = ({ largest, snr }: { largest: number; snr: number }) => `${largest} | ${snr.toFixed(1)}`

console.log('| "same" | Voice a: steps | dB | Voice b: steps | dB |\n| --- | ---: | ---: | ---: | ---: |')
for (const [from, to] of [[24000, 8000], [24000, 16000], [8000, 16000], [16000, 24000]] as const) {
  const [a, b] = (['a', 'b'] as const).map((who) => {
    const x = voice(who, from)
    return show(compare(run(blood.createResampler({ from, to }), x, from / 50), run(speex(from, to), x, from / 50)))
  })
  console.log(`| ${from / 1000} to ${to / 1000} | ${a} | ${b} |`)
}
console.log('\n| General | Quality | Voice: steps | dB | Noise: steps | dB |\n| --- | ---: | ---: | ---: | ---: | ---: |')
const inputs = [voice('a', 24000), noise(96000, 32767)]
for (const [from, to] of [[48000, 16000], [48000, 8000], [16000, 48000], [44100, 8000], [44100, 48000], [48000, 44100]] as const) {
  for (const quality of [0, 3, 5, 8, 10] as const) {
    const cells = inputs.map((x) =>
      show(compare(run(blood.createResampler({ from, to, quality }), x, 480), run(speex(from, to, quality), x, 480))))
    console.log(`| ${from / 1000} to ${to / 1000} | ${quality} | ${cells.join(' | ')} |`)
  }
}
