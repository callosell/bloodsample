import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as alawmulaw from 'alawmulaw'
import { createBloodsample } from 'bloodsample'
import { BLOOD, compile, noise } from './audio.ts'

const blood = createBloodsample(compile(BLOOD))
// Node sees a CommonJS build of this package, with everything in its default export.
const { alaw, mulaw } = ('mulaw' in alawmulaw ? alawmulaw : (alawmulaw as { default: typeof alawmulaw }).default)

test('A-law and mu-law are the same as alawmulaw for every code and every sample', () => {
  const codes = Uint8Array.from({ length: 256 }, (_, i) => i)
  const pcm = Int16Array.from({ length: 65536 }, (_, i) => i - 32768)
  assert.deepEqual(blood.decodeMulaw(codes), Int16Array.from(codes, (c) => mulaw.decodeSample(c)))
  assert.deepEqual(blood.encodeMulaw(pcm), Uint8Array.from(pcm, (s) => mulaw.encodeSample(s)))
  assert.deepEqual(blood.decodeAlaw(codes), Int16Array.from(codes, (c) => alaw.decodeSample(c)))
  assert.deepEqual(blood.encodeAlaw(pcm), Uint8Array.from(pcm, (s) => alaw.encodeSample(s)))
})

test('a buffer of any length is coded to its last sample', () => {
  const pcm = noise(9001, 32767)
  const codes = Uint8Array.from({ length: 9001 }, (_, i) => (i * 31) >> 3)
  for (const n of [0, 1, 15, 16, 17, 31, 160, 4096, 4097, 9001]) {
    assert.deepEqual(blood.encodeMulaw(pcm.subarray(0, n)), Uint8Array.from(pcm.subarray(0, n), (s) => mulaw.encodeSample(s)), `${n}`)
    assert.deepEqual(blood.encodeAlaw(pcm.subarray(0, n)), Uint8Array.from(pcm.subarray(0, n), (s) => alaw.encodeSample(s)), `${n}`)
    assert.deepEqual(blood.decodeMulaw(codes.subarray(0, n)), Int16Array.from(codes.subarray(0, n), (c) => mulaw.decodeSample(c)), `${n}`)
    assert.deepEqual(blood.decodeAlaw(codes.subarray(0, n)), Int16Array.from(codes.subarray(0, n), (c) => alaw.decodeSample(c)), `${n}`)
  }
})

test('resampling to a law in one pass gives the same codes as two', () => {
  const pcm = noise(20011, 32767)
  for (const [from, to] of [[24000, 8000], [44100, 8000]] as const) {
    const between = new Int16Array(20011)
    const { outLen } = blood.resamplerInit(1, from, to, 5).processInt(0, pcm, between)
    const codes = new Uint8Array(20011)
    assert.equal(blood.resamplerInit(1, from, to, 5).processMulaw(0, pcm, codes).outLen, outLen)
    assert.deepEqual(codes.subarray(0, outLen), blood.encodeMulaw(between.subarray(0, outLen)))
    blood.resamplerInit(1, from, to, 5).processAlaw(0, pcm, codes)
    assert.deepEqual(codes.subarray(0, outLen), blood.encodeAlaw(between.subarray(0, outLen)))
  }
})
