# OORJA Vehicle System

Telemetry analysis + Ackermann steering simulator. No build step.

    python3 -m http.server 8765      # then open http://localhost:8765
    node test.js                     # self-check of the data pipeline and Ackermann maths

Opening `index.html` directly also works — use **Load CSV** to pick the log (auto-load of `LOG_03.CSV` only works when served).

- `core.js` — CSV parsing, cleaning (speed > 97 km/h → invalid), lap segmentation, region detection, Ackermann equations.
- `app.js` / `index.html` — UI (Plotly from CDN).
- `design/` — the design canvas source (`gen.py` regenerates the artboards).

## Docker

    docker build -t oorja .
    docker run -p 8765:80 oorja        # open http://localhost:8765
