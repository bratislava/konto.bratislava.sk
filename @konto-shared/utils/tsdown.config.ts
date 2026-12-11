import { defineConfig } from 'tsdown'

export default defineConfig({
  // Every module is an entry and the output mirrors `src`, so the `./*` subpath exports work and
  // an app only loads the modules it imports.
  entry: ['src/*.ts'],
  unbundle: true,
  // `.js` and `.d.ts` (the package is `"type": "module"`), as the `exports` map expects.
  fixedExtension: false,
  tsconfig: 'tsconfig.build.json',
  // Declarations only; this doesn't type-check, so the `build` script runs `tsc --noEmit` first.
  dts: true,
  deps: {
    // Consumers install the dependencies, so package imports stay external.
    neverBundle: true,
  },
})
