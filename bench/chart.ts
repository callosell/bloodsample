// Draws docs/charts/time-light.svg and time-dark.svg from what the benchmark prints:
// { SET=libraries tools/bench.sh node; SET=phone tools/bench.sh node; } | node bench/chart.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

// Those with more than one setting are here with their fastest one.
const NAMES: Record<string, string> = {
  'bloodsample, quality 5': 'bloodsample',
  'Speex, quality 5': 'Speex',
  'SoXR, MQ': 'SoXR',
  '@audio/resample-polyphase': 'resample-polyphase',
  'speex-resampler, quality 5': 'speex-resampler',
  'libsamplerate, fastest': 'libsamplerate',
  "Blood's audio package": "Blood's audio",
  'wave-resampler, cubic': 'wave-resampler',
  'rubato, MQ': 'rubato',
  bloodsample: 'bloodsample',
  alawmulaw: 'alawmulaw',
}
const CODECS = ['mu-law encode 160', 'mu-law decode 160', 'A-law encode 160', 'A-law decode 160']

/** Microseconds for a frame of 20 ms, for each panel and name. */
const times = new Map<string, Map<string, number>>()
for (const line of readFileSync(0, 'utf8').split('\n')) {
  const [, group, name, time] = /^(\S.*?)\s{2,}(.+?)\s{2,}([\d.]+) \[/.exec(line) ?? []
  if (!group || !name || !NAMES[name] || !(CODECS.includes(group) || /^[\d.]+>[\d.]+$/.test(group))) continue
  if (!times.has(group)) times.set(group, new Map())
  times.get(group)!.set(NAMES[name], Number(time))
}
const rates = [...times.keys()].filter((group) => !CODECS.includes(group))
if (rates.length !== 6 || CODECS.some((codec) => !times.has(codec))) throw new Error('the sets libraries and phone are both needed')

const WIDTH = 880
const LEFT = 146
const ROW = 21
const BAR = 13
const average = (name: string) => rates.reduce((sum, rate) => sum + Math.log(times.get(rate)!.get(name)!), 0)
const names = [...times.get(rates[0]!)!.keys()].sort((a, b) => average(a) - average(b))
const slowest = (groups: string[]) => Math.max(...groups.flatMap((group) => [...times.get(group)!.values()]))
const short = (x: number) => x.toFixed(x < 1 ? 2 : x < 10 ? 1 : 0)

interface Theme { ink: string; soft: string; red: string; grey: string; line: string }

function draw({ ink, soft, red, grey, line }: Theme): string {
  const parts: string[] = []
  const text = (x: number, y: number, what: string, more = '') => parts.push(`<text x="${x.toFixed(1)}" y="${y}" fill="${soft}"${more}>${what}</text>`)
  const strong = ` fill="${ink}" font-weight="600"`
  const bold = (x: number, y: number, what: string, more = '') => parts.push(`<text x="${x.toFixed(1)}" y="${y}"${strong}${more}>${what}</text>`)

  /** Panels side by side. `most` is the end of their scale. The names are at the left of the first one. */
  const row = (top: number, groups: string[], titles: string[], rows: string[], room: number, most: number) => {
    const wide = (WIDTH - LEFT) / groups.length
    rows.forEach((name, i) => (name === 'bloodsample' ? bold : text)(LEFT - 10, top + 23 + i * ROW, name, ' text-anchor="end"'))
    groups.forEach((group, g) => {
      const x = LEFT + g * wide
      bold(x, top, titles[g]!)
      rows.forEach((name, i) => {
        const time = times.get(group)!.get(name)!
        const y = top + 12 + i * ROW
        const w = Math.max((time / most) * (wide - room), 1.5)
        const r = Math.min(4, w)
        parts.push(`<path fill="${name === 'bloodsample' ? red : grey}" d="M${x.toFixed(1)} ${y}h${(w - r).toFixed(1)}a${r} 4 0 0 1 ${r} 4v${BAR - 8}a${r} 4 0 0 1-${r} 4h-${(w - r).toFixed(1)}z"/>`);
        (name === 'bloodsample' ? bold : text)(x + w + 6, y + 11, short(time))
      })
      parts.push(`<path stroke="${line}" d="M${(x - 0.5).toFixed(1)} ${top + 9}v${rows.length * ROW}"/>`)
    })
    return top + 12 + rows.length * ROW
  }

  parts.push(`<text x="0" y="17" fill="${ink}" font-size="17" font-weight="600">Time for 20 ms of sound</text>`)
  text(0, 38, 'Microseconds in Node, on one core of an Apple M1. Lower is better.', ' font-size="13.5"')
  const title = (rate: string) => `${rate.replace('>', ' to ')} kHz`
  let y = row(74, rates.slice(0, 3), rates.slice(0, 3).map(title), names, 40, slowest(rates))
  y = row(y + 36, rates.slice(3), rates.slice(3).map(title), names, 40, slowest(rates))
  y = row(y + 42, CODECS, ['Encode mu-law', 'Decode mu-law', 'Encode A-law', 'Decode A-law'], ['bloodsample', 'alawmulaw'], 46, slowest(CODECS))
  text(0, y + 24, 'All conversions have one scale, and the codecs another. Libraries with more than one setting are shown at their fastest.', ' font-size="12.5"')
  const height = y + 32
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">\n${parts.join('\n')}\n</svg>\n`
}

mkdirSync('docs/charts', { recursive: true })
writeFileSync('docs/charts/time-light.svg', draw({ ink: '#1f2328', soft: '#59636e', red: '#d8141c', grey: '#b4bac2', line: '#8c959f' }))
writeFileSync('docs/charts/time-dark.svg', draw({ ink: '#f0f6fc', soft: '#9198a1', red: '#f0353b', grey: '#59616c', line: '#656c76' }))
// For the text of the picture in the README.
console.log([...rates, ...CODECS].map((group) => `${group}: ${[...times.get(group)!].sort((a, b) => a[1] - b[1]).slice(0, 3).map(([name, time]) => `${name} ${short(time)}`).join(', ')}`).join('; '))
