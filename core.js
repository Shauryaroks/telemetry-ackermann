// Pure data + maths for the OORJA tool. No DOM. Loaded by the browser and by test.js.
(function (root) {
  const SPEED_MAX = 97;          // km/h — above this the OORJA logger is known to glitch
  const SAMPLE_DT = 1;           // s — logger runs at 1 Hz
  // ponytail: fixed thresholds; expose sliders if the driver disagrees with the regions
  const REGION = { brake: -0.08, accel: 0.08, corner: 0.08, minLen: 3 };

  // ---------- CSV ----------
  function parseCSV(text) {
    const lines = text.trim().split(/\r?\n/);
    const head = lines[0].split(',').map(s => s.trim());
    return lines.slice(1).map(l => {
      const c = l.split(','), r = {};
      head.forEach((h, i) => r[h] = +c[i]);
      return r;
    });
  }

  // ---------- cleaning + lap segmentation ----------
  // Returns [{id, t, d, sp, rpm, gx, gy, gz, stats, regions}] for real laps.
  // ponytail: Lap 0 and the last lap id are idle padding in LOG_03 → dropped. Make it a checkbox if a log differs.
  function segment(rows) {
    const byLap = new Map();
    rows.forEach(r => { if (!byLap.has(r.Lap)) byLap.set(r.Lap, []); byLap.get(r.Lap).push(r); });
    const ids = [...byLap.keys()].sort((a, b) => a - b);
    const real = ids.filter(id => id !== ids[0] && id !== ids[ids.length - 1]);
    const dropped = rows.filter(r => r.Speed > SPEED_MAX).length;
    const laps = real.map(id => {
      const rs = byLap.get(id);
      // lap rows are not contiguous in wall-clock time in LOG_03, so time = sample index
      const t = rs.map((_, i) => i * SAMPLE_DT);
      const sp = rs.map(r => r.Speed > SPEED_MAX ? NaN : r.Speed);
      const d = [0];
      for (let i = 1; i < sp.length; i++) {
        const v = isNaN(sp[i]) ? (isNaN(sp[i - 1]) ? 0 : sp[i - 1]) : sp[i];
        d.push(d[i - 1] + v / 3.6 * SAMPLE_DT);
      }
      const lap = { id, n: rs.length, t, d, sp,
        rpm: rs.map(r => r.RPM), gx: rs.map(r => r.Gx), gy: rs.map(r => r.Gy), gz: rs.map(r => r.Gz) };
      lap.stats = stats(lap);
      lap.regions = regions(lap);
      return lap;
    });
    return { laps, dropped, total: rows.length };
  }

  const fin = a => a.filter(x => !isNaN(x));
  const max = a => Math.max(...fin(a)), min = a => Math.min(...fin(a));
  const mean = a => { const f = fin(a); return f.reduce((s, x) => s + x, 0) / f.length; };

  function stats(lap) {
    return { dur: lap.t[lap.t.length - 1], dist: lap.d[lap.d.length - 1],
      vmax: max(lap.sp), vavg: mean(lap.sp), rpmmax: max(lap.rpm),
      gxmax: max(lap.gx), gxmin: min(lap.gx), gymax: max(lap.gy.map(Math.abs)) };
  }

  // 5-point moving average, NaN-tolerant
  function smooth(a, k = 2) {
    return a.map((_, i) => { let s = 0, n = 0;
      for (let j = i - k; j <= i + k; j++) if (j >= 0 && j < a.length && !isNaN(a[j])) { s += a[j]; n++; }
      return n ? s / n : NaN; });
  }

  // Regions from smoothed longitudinal accel (dv/dt in g) and lateral g.
  // Returns [{kind:'brake'|'accel'|'corner', a, b}] as sample-index ranges [a,b).
  function regions(lap) {
    const v = smooth(lap.sp), ax = v.map((x, i) => i ? (x - v[i - 1]) / 3.6 / SAMPLE_DT / 9.81 : 0);
    const gy = smooth(lap.gy);
    const kind = ax.map((a, i) => a < REGION.brake ? 'brake' : a > REGION.accel ? 'accel' : Math.abs(gy[i]) > REGION.corner ? 'corner' : null);
    const out = [];
    for (let i = 0; i < kind.length;) {
      if (!kind[i]) { i++; continue; }
      let j = i; while (j < kind.length && kind[j] === kind[i]) j++;
      if (j - i >= REGION.minLen) out.push({ kind: kind[i], a: i, b: j });
      i = j;
    }
    return out;
  }

  // ---------- Ackermann ----------
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const cot = x => 1 / Math.tan(x), acot = x => Math.atan(1 / x);
  function idealOuter(di, L, w) { return di === 0 ? 0 : deg(acot(w / L + cot(rad(di)))); }
  function innerFromOuter(dO, L, w) { return dO === 0 ? 0 : deg(acot(cot(rad(dO)) - w / L)); }

  // From E_Ideal_vs_Actual_Ackerman.m
  const ACTUAL_I = Array.from({ length: 45 }, (_, i) => i + 1);
  const ACTUAL_O = [0.99, 1.97, 2.94, 3.89, 4.83, 5.75, 6.66, 7.56, 8.44, 9.31, 10.17, 11.01, 11.84, 12.66, 13.46, 14.25, 15.02, 15.77, 16.51, 17.23, 17.94, 18.63, 19.3, 19.95, 20.58, 21.19, 21.78, 22.35, 22.9, 23.42, 23.91, 24.38, 24.82, 25.22, 25.6, 25.94, 26.25, 26.51, 26.73, 26.91, 27.04, 27.11, 27.12, 27.05, 26.91];

  function interp(xs, ys, x) {          // linear, extrapolating like MATLAB interp1 'extrap'
    if (x <= xs[0]) return ys[0] + (ys[1] - ys[0]) * (x - xs[0]) / (xs[1] - xs[0]);
    for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
    const n = xs.length - 1; return ys[n] + (ys[n] - ys[n - 1]) * (x - xs[n]) / (xs[n] - xs[n - 1]);
  }

  function deviation(actI, actO, L, w) { return actO.map((o, i) => o - idealOuter(actI[i], L, w)); }

  function maxDeviation(actI, dev, lo, hi) {
    const [a, b] = [Math.min(lo, hi), Math.max(lo, hi)];
    let best = null;
    actI.forEach((x, i) => { if (x >= a && x <= b && (!best || Math.abs(dev[i]) > Math.abs(best.dev))) best = { di: x, dev: dev[i] }; });
    return best;
  }

  root.Core = { SPEED_MAX, REGION, parseCSV, segment, regions, smooth, idealOuter, innerFromOuter, ACTUAL_I, ACTUAL_O, interp, deviation, maxDeviation };
})(typeof module !== 'undefined' ? module.exports : window);
