# Admin UI

Svelte 4, Vite 4, Carbon Components Svelte, Vitest. Do not upgrade the framework unless the task asks for it.

- Install with npm (`ui/package.json`). `npm test` is watch mode. Check with `npm test -- --run`. Types: `npm run check`.
- `./build.sh` (repo root) runs `npm run build` and copies `ui/dist` into `application/webserver/frontend/files/`. Do not edit that embed by hand.
- Shared client state lives in `src/store/` and `src/lib/`. After changing it, check every route that reads it.
- Production admin is `http://monster-jj:9876/gatesentry/`. Local default is port 8080. See the root `AGENTS.md` for ports and `curl --noproxy '*'`.
