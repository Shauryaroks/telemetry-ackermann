// Shared chart helpers used by every view: colours, number formatting and Plotly building blocks.

// Colours (same values as the CSS variables in styles.css; Plotly needs plain strings)
export const C = { bg: '#0d0d0d', surf: '#141414', ink: '#f4f3ee', ink2: '#c3c2b7', muted: '#898781', grid: '#242422', axis: '#383835',
  brake: '#ec835a', accel: '#0ca30c', corner: '#9085e9', am: '#c98500', cy: '#1a9db0', mg: '#d55181' };
// One colour per overlaid lap, so the length of this list is the most laps you can overlay (8).
// The first 4 are the original validated set; 5-8 were picked to stay distinct on the dark background.
export const LAP_COLORS = ['#1a9db0', '#c98500', '#d55181', '#9085e9', '#5fb3f0', '#d9c34a', '#59c29b', '#e8e6df'];
export const G_COLORS = [C.cy, C.am, C.mg];                               // Gx, Gy, Gz

// Number formatting: '—' for missing values; sgn adds a + sign to positive numbers
export const fmt = (v, d = 0) => isNaN(v) ? '—' : v.toFixed(d);
export const sgn = (v, d = 2) => isNaN(v) ? '—' : (v >= 0 ? '+' : '') + v.toFixed(d);

// Base chart layout (dark background, thin grid, no zoom). `extra` overrides any field.
export function layout(extra = {}) {
  return Object.assign({
    paper_bgcolor: C.surf, plot_bgcolor: C.surf, margin: { l: 48, r: 12, t: 6, b: 26 }, showlegend: false,
    font: { family: 'JetBrains Mono, Menlo, monospace', size: 10, color: C.muted }, hovermode: 'x', dragmode: false,
    xaxis: { gridcolor: C.grid, zeroline: false, linecolor: C.axis, fixedrange: true },
    yaxis: { gridcolor: C.grid, zeroline: false, linecolor: C.axis, fixedrange: true },
  }, extra);
}

// One line series
export const line = (x, y, color, name, w = 1.75) => ({ x, y, name, mode: 'lines', line: { color, width: w, shape: 'spline', smoothing: 0.4 }, hovertemplate: '%{y:.2f}<extra>' + name + '</extra>' });
// One highlighted point (the cursor / operating point)
export const dot = (x, y, color, name) => ({ x: [x], y: [y], name, mode: 'markers', marker: { color, size: 9, line: { color: C.surf, width: 2 } }, hoverinfo: 'skip' });
