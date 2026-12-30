declare module '@echogarden/speex-resampler-wasm/simd' {
  const createSpeex: (options: object) => Promise<any>
  export default createSpeex
}
declare module '*.wasm' {
  const module: WebAssembly.Module
  export default module
}
declare module '*.wav' {
  const file: ArrayBuffer
  export default file
}
