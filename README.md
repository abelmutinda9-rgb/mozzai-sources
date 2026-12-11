# MOZZAI Sources

Over-the-air source plugins for the MOZZAI app. The app reads `manifest.json`
from this repo on launch, downloads only plugins whose version changed, checks
each file's SHA-256 against the manifest, and runs them inside its hidden
in-app browser. No APK update is needed to fix, add, reorder or switch off a source.

## Layout
- `sources.json` – the list you edit: names, on/off, priority (higher = tried first), wave, race timings
- `plugins/*.js` – one small wrapper per source
- `vendor/` – extractor code (from `water` and `spun-moviebox-api`)
- `runtime/prelude.js` – the bridge between plugins and the app (fetch, storage, logging)
- `shims/` – browser replacements for Node's `crypto`, `vm` and `Buffer`
- `dist/` – built files the app downloads (generated, committed)
- `manifest.json` – generated; versions bump automatically when a file changes

## Day-to-day
| Need | Do |
|---|---|
| A source broke | fix `vendor/...` or `plugins/<id>.js`, `npm run build`, commit |
| A source died | set `"enabled": false` in `sources.json`, build, commit |
| Change try-first order | edit `priority` in `sources.json`, build, commit |
| New source | add `plugins/<id>.js` + entry in `sources.json`, build, commit |

The GitHub Action in `.github/workflows/build.yml` rebuilds `dist/` and
`manifest.json` on every push, so editing on github.com also works.

## Plugin contract
```js
MZ.register({ id: "vidrock", kinds: ["movie","tv"],
  async extract(req) { /* req: {kind, tmdbId, season, episode, title, year} */
    return [{ url, type: "hls"|"file", quality, headers, subtitles }]; } });
```
`fetch` inside plugins goes through the app's native networking: no CORS, any
header (Referer, Origin, User-Agent) allowed.

## Test
`python3 test/run.py [ids...]` loads everything in headless Chromium with a
stand-in native bridge and checks each returned link actually plays.
