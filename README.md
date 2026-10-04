# OORJA Vehicle System

Engineering tool for the OORJA race car: a **telemetry analysis platform** for the logged vehicle data and an **interactive Ackermann steering simulator**. Built with React and Vite (plain JavaScript, no TypeScript).

## Run

```bash
npm install
npm run build      # builds the site into dist/
npm start          # serves dist/ and the live data on http://localhost:8765 (LOG_03.CSV loads automatically)
npm test           # self-check of the data pipeline and Ackermann maths
```

While editing the code, run two terminals:

```bash
npm start          # live data server on port 8765
npm run dev        # Vite dev server with instant reload; it forwards /ws to port 8765
```

Or with Docker (static site only, so the Teleop tab shows "not connected"):

```bash
docker build -t oorja .
docker run -p 8765:80 oorja
```

## Telemetry

![Session view](docs/session.png)

Speed, RPM and IMU (Gx / Gy / Gz) for the selected laps with a shared cursor: drag the scrubber, click a plot, or press play. Braking, acceleration and cornering regions are shaded on the speed trace; the right panel shows cursor readouts and lap statistics.

![Lap comparison](docs/compare.png)

Overlay up to eight laps against distance, with per-lap maxima and averages (best value per column highlighted).

Pipeline: CSV → cleaning (speeds above 97 km/h are invalid) → lap segmentation (first and last lap ids are idle padding) → derived channels (distance integrated from speed, dv/dt, regions) → UI.

## Ackermann simulation

![Ideal mode](docs/ack.png)

Set wheelbase `L`, kingpin/track `w` and inner angle δi; the ideal outer angle follows `cot δo = w/L + cot δi` (defaults L = 1060 mm, w = 750 mm). The δo box is bidirectional.

![Ideal vs actual](docs/ack-actual.png)

Compares the measured outer-wheel angles with the ideal curve, plots the deviation `Δδo = δo,actual − δo,ideal`, and reports the maximum deviation over a selectable δi range. The actual-angle table is editable in place (or import a two-column CSV).

## Teleop (live telemetry)

```bash
npm install && npm run build && npm start   # then open http://<laptop-ip>:8765/#teleop on any device on the same Wi-Fi
```

`server.js` streams telemetry to every connected browser over a WebSocket (path `/ws`). With no radio link from the car yet, it replays `LOG_03.CSV` row by row at 5x the logger rate. The Teleop tab shows live tiles (lap, speed, RPM, battery and motor temperature, volts, g) and rolling speed and g charts of the last 120 samples.

## Session database

Click **Logs** in the top bar to upload a new CSV or reopen a previous one. Every uploaded CSV is stored in a SQLite database (`data/oorja.db`, created on first run by `npm start`), so any analysis can be traced back to the exact file it came from. Uploading the same file twice is detected by its SHA-256 fingerprint and not stored twice.

| Endpoint | Does |
|---|---|
| `POST /api/sessions?name=x.csv` (body: CSV text) | stores the file, returns `{id, duplicate}` |
| `GET /api/sessions` | lists stored sessions (newest first) |
| `GET /api/sessions/:id/csv` | returns the original file, byte for byte |

Tables: `sessions` (one row per upload: name, fingerprint, time, rows, laps, rejected rows, original CSV) and `samples` (one row per logger sample, linked to its session, for SQL queries).

## Layout

- `src/core.js`: parsing, cleaning, segmentation, region detection, Ackermann equations (no UI; also used by `test.js` and `server.js`).
- `db.js`: SQLite schema and the ingest, list and fetch functions (Node's built-in `node:sqlite`, no extra package).
- `src/App.jsx`: top bar, upload history, tabs, deep links (`#compare`, `#ack`, `#ack-actual`, `#teleop`) and CSV loading.
- `src/Telemetry.jsx`, `src/Ackermann.jsx`, `src/Teleop.jsx`: the three tabs.
- `src/Plot.jsx`, `src/charts.js`: small Plotly wrapper and shared chart colours and helpers.
- `src/styles.css`: all styling.
- `public/LOG_03.CSV`: the sample log, served as-is.
- `server.js`: serves the built `dist/` folder and streams log rows over a WebSocket (`ws` library).
- `design/`: design canvas source; `gen.py` regenerates the artboards from the log.
