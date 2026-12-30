# Work on it

You need [Blood](https://github.com/anomalyco/blood) and [Bun](https://bun.sh). `package.blood` pins Blood 0.0.27. To build the WASM you also need [wasi-sdk 35](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35), in `.toolchain/wasi-sdk` or in the folder that `WASI_SDK` names. A built `bloodsample.wasm` is in the repository, so the tests do not need it.

```sh
bun run test         # every test: Blood, Node, Bun and workerd
bun run test:x86     # the same on x86-64 Linux, without Blood's own. Needs Docker
bun run test:arm     # and on ARM Linux
bun run build:wasm   # packages/typescript/bloodsample.wasm
bun install && bun run build   # the JavaScript of the package
bun run compare      # the tables against Speex
bun run bench        # the phone rates and codecs. SET=other and SET=libraries for the rest
node bench/quality.ts   # what other resamplers do to the sound
```

| Folder | What is in it |
| --- | --- |
| `src/` | The Blood code. Each file has its tests beside it, in `*_tests.blood`. |
| `packages/typescript/` | The npm package: TypeScript around `bloodsample.wasm`. |
| `tests/` | The package against Speex and `alawmulaw`, in Node, Bun and `workerd`. |
| `bench/` | The speed, against Speex, `alawmulaw` and other resamplers. |
| `tools/` | Scripts to build, test and time all of it. |

The first experiment was written for Blood 0.0.25. Its code needed no change for 0.0.27. The build did: 0.0.27 warns that the Clang in wasi-sdk 35 can miscompile loops that it turns into SIMD by itself. `tools/clang` switches that off, and the loops that matter are written as SIMD by hand. The warning still shows, because it looks only at the version.

The tests on x86 found two mistakes in the code that Bun 1.5 makes there. One is in a minimum or maximum of floats: 26,900 came out as 8,192. The build refuses a module that has one. The other is in the blend of the float method, which is kept in a function of its own for that reason.

## Publish to npm

```sh
bun run test && bun run test:x86
cd packages/typescript
npm publish --dry-run   # what would go out
npm publish
```

`npm publish` compiles the TypeScript first. It does not build the WASM: run `bun run build:wasm` after a change in `src/`. `LICENSE` and `THIRD-PARTY-NOTICES.md` are there twice, because npm takes only what is in the folder of the package.
