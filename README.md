# OORJA Vehicle System

Engineering tool for the OORJA race car: a **telemetry analysis platform** for the logged vehicle data and an **interactive Ackermann steering simulator**. One page, no build step.

## Run

```bash
python3 -m http.server 8765        # open http://localhost:8765 — LOG_03.CSV loads automatically
node test.js                       # self-check of the data pipeline and Ackermann maths
```

Or with Docker:

```bash
docker build -t oorja .
docker run -p 8765:80 oorja
```

Opening `index.html` directly also works — use **Load CSV** to pick a log (auto-load needs a server).

## Telemetry

![Session view](docs/session.png)

Speed, RPM and IMU (Gx / Gy / Gz) for the selected laps with a shared cursor — drag the scrubber, click a plot, or press play. Braking, acceleration and cornering regions are shaded on the speed trace; the right panel shows cursor readouts and lap statistics.

![Lap comparison](docs/compare.png)

Overlay up to four laps against distance, with per-lap maxima and averages (best value per column highlighted).

Pipeline: CSV → cleaning (speeds above 97 km/h are invalid) → lap segmentation (first and last lap ids are idle padding) → derived channels (distance integrated from speed, dv/dt, regions) → UI.

## Ackermann simulation

![Ideal mode](docs/ack.png)

Set wheelbase `L`, kingpin/track `w` and inner angle δi; the ideal outer angle follows `cot δo = w/L + cot δi` (defaults L = 1060 mm, w = 750 mm). The δo box is bidirectional.

![Ideal vs actual](docs/ack-actual.png)

Compares the measured outer-wheel angles with the ideal curve, plots the deviation `Δδo = δo,actual − δo,ideal`, and reports the maximum deviation over a selectable δi range. The actual-angle table is editable in place (or import a two-column CSV).

## Layout

- `core.js` — parsing, cleaning, segmentation, region detection, Ackermann equations (no DOM; used by `test.js`).
- `app.js`, `index.html` — UI, charts via Plotly.
- `design/` — design canvas source; `gen.py` regenerates the artboards from the log.
