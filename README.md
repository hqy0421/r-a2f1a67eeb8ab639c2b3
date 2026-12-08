# RouteLoom

RouteLoom packages a local field archive into independently loadable reading pages. The workbench shows which modules each page needs, stages the children of the current branch, and issues a reading edition only after observing delivery and opening the selected pages.

## Run locally on Windows

Use Node.js 22.13 or newer and Chrome or another Chromium browser. The project has no npm dependencies. From this directory in PowerShell run:

```powershell
npm ci
npm run build
npm test
npm run test:browser
npm start
```

Open http://127.0.0.1:4172/ in Chromium. The server binds to loopback. Set `PORT` before starting to choose a different port. The tests require the built tree. The Chromium probe launches a temporary local server and browser profile. It uses installed Chrome by default. Set `CHROMIUM` to the full executable path to use Edge or another Chromium install. The probe writes raw CDP events selected for script responses, Resource Timing entries and the server's request receipts to `.local/chromium-evidence.json`. Set `ROUTELOOM_EVIDENCE` to choose a different output.

## Read and publish a sample edition

1. Open **Survey register** in the catalogue and select **Child imports**. Apply limits or retain two parallel imports, then select **Stage children**. Expand the batch request evidence to compare planned closure sizes with observed browser requests.
2. At **Release desk**, keep **Field archive** selected and select **Level reductions**. Try issuing the edition. The gate holds it until that page is opened, even if its module completed during staging.
3. Open **Level reductions**. Its module comes from the existing import. Follow the parent trail or use browser Back and Forward. In **Network ledger**, check the lifecycle records and the requests for the survey module and its shared math.
4. Issue the same selection at **Release desk**. Download the manifest or open the issued sheet. The published reading room uses the approved directory, including the nearest published parent and only published previous/next pages.

The sample is a synthetic catalogue of a June 1932 survey. It includes 18 stations and 24 manuscript slips, with computed traverses, reduced levels, bearings, physical folio coverage and witness concordances. Deep-link to `/#/survey/transects/peg-book` to view the peg plan and its two shared dependencies. Reads and releases are held in memory for the current local session.

## Entry points and evidence

- `desk/main.mjs` starts the browser workbench, `navigation/lifecycle.mjs` opens a route and `navigation/loader.mjs` calls browser `import()` on the built URL.
- `scripts/build.mjs` emits content-named ESM files and a catalogue manifest under `build/`. The chunk sources use single-line relative static imports to express shared dependencies.
- `server/start.mjs` starts the production loopback entry. Session endpoints under `/runs/{session}/` include `chunks`, `receipts`, `review`, `issue` and `editions`.
- `release/admission.mjs` compares readings and paired delivery evidence against the requested edition. `release/reading-room.mjs` consumes the issued manifest.
- Browser timestamps are relative to the navigation time origin. Server request timestamps use the server's monotonic clock. Compare overlaps within one clock. The probe adds a controlled response delay to observe overlap reliably and asserts the corresponding requests on both surfaces.

This local workbench accepts browser timing and visit records from its own client for a single build and reading session. It is intended for operator review on one machine. Session records and editions expire and restarting the server clears them.
