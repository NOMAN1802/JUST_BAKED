# @jb/config

Shared TypeScript and ESLint presets.

- `tsconfig/base.json` – strict TS, bundler resolution, `noEmit`
- `tsconfig/node.json` – for `api`, `worker`, `db`, `domain`, `contracts`
- `tsconfig/react.json` – for `web` and `ui`
- `eslint/base` and `eslint/react` – flat configs; import them from each package's `eslint.config.js`
