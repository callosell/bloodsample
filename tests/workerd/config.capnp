using Workerd = import "/workerd/workerd.capnp";

const config :Workerd.Config = (services = [(name = "test", worker = .worker)]);

const worker :Workerd.Worker = (
  modules = [
    (name = "worker", esModule = embed "../../.build/test-worker.mjs"),
    (name = "bloodsample.wasm", wasm = embed "../../packages/bloodsample/bloodsample.wasm"),
    (name = "speex.wasm", wasm = embed "../../node_modules/@echogarden/speex-resampler-wasm/wasm/speex-resampler-simd.wasm"),
    (name = "voice.wav", data = embed "../audio/a-24000.wav"),
  ],
  compatibilityDate = "2026-10-30",
);
