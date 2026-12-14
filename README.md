# PartFleet

Automotive spare-parts inventory software for Indian businesses. The current release is a local Phase 1 development build.

## Run on Windows

From the project directory, with Node.js 24.14 or later and npm installed:

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev
```

Open [PartFleet](http://127.0.0.1:3000). Create a workspace, open the local verification link, and sign in. Local links are displayed in the browser. The application binds to loopback by default and uses the path in `PARTFLEET_DB_PATH` for an on-disk SQLite database.

In another PowerShell window, run `npm.cmd run worker` to process imports over 1,000 rows. For a fictional sample workspace, run `npm.cmd run seed`. The seed command prints the generated demo credentials once. `PARTFLEET_DEMO_PASSWORD` may be supplied in the process environment instead. The seed is opt-in.

## Check the build

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run test:ui
npm.cmd run benchmark
npm.cmd run build
```

Playwright uses installed Chrome or Edge when it can detect an executable on Windows. Otherwise install Chromium with `npx playwright install chromium` or set `PARTFLEET_BROWSER` to an existing Chromium-based browser. Browser tests use port 3060 and a separate database under `var`.

See [PROGRESS.md](PROGRESS.md) for implementation status and the next milestone, [TEST_REPORT.md](TEST_REPORT.md) for executed checks and [DEPLOYMENT.md](DEPLOYMENT.md) for environment requirements.

Use `PARTFLEET_TEST_BUILD=1` and an unused `PARTFLEET_TEST_PORT` to run browser tests against an existing Next.js production build. Start from a fresh port if an earlier Windows test server is still running.

## Repeatable inventory demonstration

The [demo guide](demo/README.md) creates a separate database and provides owner, Warehouse Staff and Viewer scenarios. The [750-part CSV](demo/automotive-parts-750.csv) is ready to upload.

For a production-build browser run, set a dedicated port and start the server in one PowerShell window after building:

```powershell
$env:PARTFLEET_LOCAL = '1'
$env:PARTFLEET_ORIGIN = 'http://127.0.0.1:3073'
$env:PARTFLEET_DB_PATH = 'var/browser-tests-3073.sqlite'
npm.cmd start -- --port 3073
```

In another window, run the suite against exactly that port and database:

```powershell
$env:PARTFLEET_TEST_PORT = '3073'
$env:PARTFLEET_TEST_BUILD = '1'
$env:PARTFLEET_REUSE_TEST_SERVER = '1'
npm.cmd run test:ui
```
