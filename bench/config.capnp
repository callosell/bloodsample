using Workerd = import "/workerd/workerd.capnp";

const config :Workerd.Config = (services = [(name = "bench", worker = .worker)]);

const worker :Workerd.Worker = (
  modules = [
    (name = "worker", esModule = embed "../.build/bench-worker.mjs"),
    (name = "bloodsample.wasm", wasm = embed "../packages/bloodsample/bloodsample.wasm"),
    (name = "speex.wasm", wasm = embed "../node_modules/@echogarden/speex-resampler-wasm/wasm/speex-resampler-simd.wasm"),
    (name = "rubato.wasm", wasm = embed "../node_modules/@pipedog/resampler-wasm/wasm/resampler.wasm"),
    (name = "blood-audio.wasm", wasm = embed "blood-audio.wasm"),
    (name = "a-8000.wav", data = embed "../tests/audio/a-8000.wav"),
    (name = "a-16000.wav", data = embed "../tests/audio/a-16000.wav"),
    (name = "a-24000.wav", data = embed "../tests/audio/a-24000.wav"),
  ],
  bindings = [(name = "SET", fromEnvironment = "SET")],
  compatibilityDate = "2026-10-30",
);
