// UI for the OORJA tool. Plotly for charts; Core for data. No framework.
const $ = id => document.getElementById(id);
const C = { bg: '#0d0d0d', surf: '#141414', ink: '#f4f3ee', ink2: '#c3c2b7', muted: '#898781', grid: '#242422', axis: '#383835',
  brake: '#ec835a', accel: '#0ca30c', corner: '#9085e9', am: '#c98500', cy: '#1a9db0' };
const LAP_COLORS = ['#1a9db0', '#c98500', '#d55181', '#9085e9'];   // validated on the dark surface
const fmt = (v, d = 0) => isNaN(v) ? '—' : v.toFixed(d);
const sgn = (v, d = 2) => isNaN(v) ? '—' : (v >= 0 ? '+' : '') + v.toFixed(d);

function layout(extra = {}) {
  return Object.assign({
    paper_bgcolor: C.surf, plot_bgcolor: C.surf, margin: { l: 48, r: 12, t: 6, b: 26 }, showlegend: false,
    font: { family: 'JetBrains Mono, Menlo, monospace', size: 10, color: C.muted }, hovermode: 'x', dragmode: false,
    xaxis: { gridcolor: C.grid, zeroline: false, linecolor: C.axis, fixedrange: true },
    yaxis: { gridcolor: C.grid, zeroline: false, linecolor: C.axis, fixedrange: true },
  }, extra);
}
const CFG = { displayModeBar: false };
// size plots from their container explicitly — Plotly's autosize misreads flex children
function react(id, traces, lay) { const el = $(id); Plotly.react(el, traces, Object.assign(lay, { autosize: false, width: el.clientWidth, height: el.clientHeight }), CFG); }
window.addEventListener('resize', () => show());
const line = (x, y, color, name, w = 1.75) => ({ x, y, name, mode: 'lines', line: { color, width: w, shape: 'spline', smoothing: 0.4 }, hovertemplate: '%{y:.2f}<extra>' + name + '</extra>' });
const dot = (x, y, color, name) => ({ x: [x], y: [y], name, mode: 'markers', marker: { color, size: 9, line: { color: C.surf, width: 2 } }, hoverinfo: 'skip' });

// ============================================================ state
const S = { laps: [], sel: [], colors: new Map(), active: null, cursor: 0, xkey: 't', playing: null,
  L: 1060, W: 750, di: 20, mode: 'ideal', scrubA: 20, actI: [...Core.ACTUAL_I], actO: [...Core.ACTUAL_O] };

// ============================================================ loading
async function loadText(text, name) {
  const rows = Core.parseCSV(text), r = Core.segment(rows);
  S.laps = r.laps; S.sel = []; S.colors.clear();
  $('fileinfo').textContent = `${name} · ${r.total.toLocaleString()} samples · 1 Hz`;
  $('valid').innerHTML = `Speed &gt; ${Core.SPEED_MAX} km/h rejected · <span class="mono">${r.dropped}</span> samples dropped<br>${S.laps.length} laps found; first and last lap ids treated as idle`;
  // default: overlay the two longest laps, cursor on the first
  [...S.laps].sort((a, b) => b.n - a.n).slice(0, 2).forEach(l => toggleLap(l.id, true));
  setActive(S.sel[0]); S.cursor = Math.floor(lap(S.active).n / 2);
  show();
}
$('csvfile').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => loadText(t, f.name)); };
fetch('LOG_03.CSV').then(r => r.ok ? r.text() : Promise.reject()).then(t => loadText(t, 'LOG_03.CSV')).catch(() => {});  // works when served; file:// falls back to the picker

// ============================================================ laps
const lap = id => S.laps.find(l => l.id === id);
function toggleLap(id, force) {
  const on = force ?? !S.sel.includes(id);
  if (on && !S.sel.includes(id)) {
    if (S.sel.length >= LAP_COLORS.length) return;   // ponytail: 4 overlays max — palette is validated for 4
    S.sel.push(id); S.colors.set(id, LAP_COLORS.find(c => ![...S.colors.values()].includes(c)));
  } else if (!on) { S.sel = S.sel.filter(x => x !== id); S.colors.delete(id); if (S.active === id) S.active = S.sel[0] ?? null; }
}
function setActive(id) { S.active = id; S.cursor = Math.min(S.cursor, lap(id) ? lap(id).n - 1 : 0); }

function renderLapList() {
  $('laplist').innerHTML = S.laps.map(l => {
    const c = S.colors.get(l.id), on = S.sel.includes(l.id);
    return `<button class="lap ${on ? 'sel' : ''} ${l.id === S.active ? 'active' : ''}" data-id="${l.id}">
      <span class="box" style="${on ? `background:${c};border-color:${c}` : ''}"></span><span class="name">Lap ${l.id}</span><span class="dur">${l.n} s</span></button>`;
  }).join('');
  $('laplist').querySelectorAll('.lap').forEach(b => {
    b.onclick = e => { const id = +b.dataset.id;
      if (e.target.classList.contains('box') || !S.sel.includes(id)) toggleLap(id);
      if (S.sel.includes(id)) setActive(id);
      renderAll(); };
  });
}

// ============================================================ telemetry · session
function xOf(l) { return S.xkey === 't' ? l.t : l.d; }
function regionShapes(l) {
  const x = xOf(l), col = { brake: C.brake, accel: C.accel, corner: C.corner };
  return l.regions.map(r => ({ type: 'rect', xref: 'x', yref: 'paper', x0: x[r.a], x1: x[Math.min(r.b, x.length - 1)], y0: 0, y1: 1, fillcolor: col[r.kind], opacity: 0.12, line: { width: 0 }, layer: 'below' }));
}
function cursorShape(l) {
  const x = xOf(l)[S.cursor];
  return { type: 'line', xref: 'x', yref: 'paper', x0: x, x1: x, y0: 0, y1: 1, line: { color: C.ink, width: 1, dash: 'dot' }, opacity: 0.8 };
}
function plotSession() {
  const A = lap(S.active); if (!A) return;
  const xt = S.xkey === 't' ? 's' : 'm';
  const mk = (id, keys, yr, shapes) => {
    const traces = [];
    S.sel.forEach(sid => { const l = lap(sid), c = S.colors.get(sid), multi = keys.length > 1;
      keys.forEach((k, i) => traces.push(line(xOf(l), l[k], multi ? [C.cy, C.am, '#d55181'][i] : c, `Lap ${sid} ${k}`))); });
    keys.forEach((k, i) => traces.push(dot(xOf(A)[S.cursor], A[k][S.cursor], keys.length > 1 ? [C.cy, C.am, '#d55181'][i] : S.colors.get(A.id), k)));
    react(id, traces, layout({ shapes, yaxis: { gridcolor: C.grid, zeroline: false, range: yr, fixedrange: true }, xaxis: { gridcolor: C.grid, zeroline: false, fixedrange: true, ticksuffix: ' ' + xt } }), CFG);
  };
  mk('p-speed', ['sp'], [0, 100], [...regionShapes(A), cursorShape(A)]);
  mk('p-rpm', ['rpm'], [0, Math.max(2000, ...S.sel.map(s => lap(s).stats.rpmmax)) * 1.05], [cursorShape(A)]);
  // acceleration panel: Gx/Gy/Gz of the active lap only (3 series × N laps is unreadable)
  const acc = ['gx', 'gy', 'gz'].map((k, i) => line(xOf(A), A[k], [C.cy, C.am, '#d55181'][i], k.toUpperCase()));
  acc.push(...['gx', 'gy', 'gz'].map((k, i) => dot(xOf(A)[S.cursor], A[k][S.cursor], [C.cy, C.am, '#d55181'][i], k)));
  react('p-acc', acc, layout({ shapes: [cursorShape(A)], xaxis: { gridcolor: C.grid, zeroline: false, fixedrange: true, ticksuffix: ' ' + xt } }), CFG);
  $('acc-legend').innerHTML = `<span><i class="sw" style="background:${C.cy}"></i>Gx longitudinal</span><span><i class="sw" style="background:${C.am}"></i>Gy lateral</span><span><i class="sw" style="background:#d55181"></i>Gz vertical</span> <span style="color:var(--muted)">· lap ${A.id}</span>`;
  ['p-speed', 'p-rpm', 'p-acc'].forEach(id => { $(id).removeAllListeners?.('plotly_click'); $(id).on('plotly_click', ev => { S.cursor = ev.points[0].pointIndex; renderCursor(); }); });
}
const stat = (l, v, u = '', color = '') => `<div class="stat"><div class="lbl">${l}</div><div><span class="v" style="color:${color}">${v}</span><span class="u">${u}</span></div></div>`;
function renderCursor() {
  const A = lap(S.active); if (!A) return;
  const i = S.cursor;
  $('scrub').max = A.n - 1; $('scrub').value = i; $('scrub').style.setProperty('--p', (i / (A.n - 1) * 100) + '%');
  $('scrub-max').textContent = `${A.n - 1} s`; $('scrub-cur').textContent = `${i} s`; $('cur-t').textContent = `lap ${A.id} · t = ${i} s`;
  $('cur-stats').innerHTML = stat('Speed', fmt(A.sp[i]), 'km/h', S.colors.get(A.id)) + stat('RPM', fmt(A.rpm[i])) + stat('Gx', sgn(A.gx[i]), 'g') + stat('Gy', sgn(A.gy[i]), 'g') + stat('Gz', sgn(A.gz[i]), 'g') + stat('Distance', fmt(A.d[i]), 'm');
  const cur = cursorShape(A);
  Plotly.relayout('p-speed', { shapes: [...regionShapes(A), cur] }); Plotly.relayout('p-rpm', { shapes: [cur] }); Plotly.relayout('p-acc', { shapes: [cur] });
  ['p-speed', 'p-rpm', 'p-acc'].forEach(id => { const g = $(id); if (!g.data) return;
    const n = g.data.length, keys = id === 'p-acc' ? ['gx', 'gy', 'gz'] : [id === 'p-speed' ? 'sp' : 'rpm'];
    const idx = keys.map((_, k) => n - keys.length + k);
    Plotly.restyle(id, { x: keys.map(() => [xOf(A)[i]]), y: keys.map(k => [A[k][i]]) }, idx); });
}
function renderSummary() {
  const A = lap(S.active); if (!A) return; const s = A.stats;
  $('sum-title').textContent = `Lap ${A.id} · summary`;
  $('sum-stats').innerHTML = stat('Max speed', fmt(s.vmax), 'km/h') + stat('Avg speed', fmt(s.vavg, 1), 'km/h') + stat('Max accel', sgn(s.gxmax), 'g') + stat('Max braking', sgn(s.gxmin), 'g') + stat('Max lateral', fmt(s.gymax, 2), 'g') + stat('Max RPM', fmt(s.rpmmax));
}
$('scrub').oninput = e => { S.cursor = +e.target.value; renderCursor(); };
$('play').onclick = () => {
  if (S.playing) { clearInterval(S.playing); S.playing = null; return; }
  S.playing = setInterval(() => { const A = lap(S.active); if (!A) return; S.cursor = (S.cursor + 1) % A.n; renderCursor(); }, 100);
};
$('xaxis').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.xkey = b.dataset.x; seg('xaxis', b); plotSession(); };
$('export').onclick = () => {
  const cols = ['lap', 'samples', 'distance_m', 'max_speed_kmh', 'avg_speed_kmh', 'max_accel_g', 'max_brake_g', 'max_lat_g', 'max_rpm'];
  const csv = [cols.join(',')].concat(S.laps.map(l => [l.id, l.n, l.stats.dist.toFixed(0), l.stats.vmax, l.stats.vavg.toFixed(1), l.stats.gxmax, l.stats.gxmin, l.stats.gymax, l.stats.rpmmax].join(','))).join('\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'oorja-lap-report.csv' }); a.click();
};

// ============================================================ telemetry · compare
function plotCompare() {
  $('chips').innerHTML = S.sel.map(id => `<span class="chip"><i class="sw" style="background:${S.colors.get(id)}"></i>Lap ${id}</span>`).join('') + `<span class="chip" style="border-style:dashed;color:var(--muted)">select laps in Session</span>`;
  $('cmp-legend').innerHTML = S.sel.map(id => `<span><i class="sw" style="background:${S.colors.get(id)}"></i>Lap ${id}</span>`).join('');
  const dmax = Math.max(1, ...S.sel.map(id => lap(id).stats.dist));
  const mk = (el, k, yr) => react(el, S.sel.map(id => line(lap(id).d, lap(id)[k], S.colors.get(id), `Lap ${id}`)),
    layout({ yaxis: { gridcolor: C.grid, zeroline: false, range: yr, fixedrange: true }, xaxis: { gridcolor: C.grid, zeroline: false, fixedrange: true, range: [0, dmax], ticksuffix: ' m' } }), CFG);
  mk('c-speed', 'sp', [0, 100]); mk('c-rpm', 'rpm', [0, Math.max(2000, ...S.sel.map(s => lap(s).stats.rpmmax)) * 1.05]);
  const cols = [['Samples', l => l.n, 0, null], ['Distance', l => l.stats.dist, 0, 'max', ' m'], ['Max speed', l => l.stats.vmax, 0, 'max', ' km/h'], ['Avg speed', l => l.stats.vavg, 1, 'max', ' km/h'],
    ['Max accel', l => l.stats.gxmax, 2, 'max', ' g'], ['Max brake', l => l.stats.gxmin, 2, 'min', ' g'], ['Max lat', l => l.stats.gymax, 2, 'max', ' g']];
  const rows = S.sel.map(lap);
  const best = cols.map(([, f, , how]) => how ? Math[how](...rows.map(f)) : null);
  $('cmp-table').innerHTML = `<tr><th class="lbl">Lap</th>${cols.map(c => `<th class="lbl">${c[0]}</th>`).join('')}</tr>` + rows.map(l => `<tr><td><span style="display:flex;align-items:center;gap:8px;font-family:var(--font);font-weight:500"><i class="sw" style="background:${S.colors.get(l.id)}"></i>Lap ${l.id}</span></td>` +
    cols.map(([, f, d, , u = ''], i) => `<td class="${best[i] !== null && f(l) === best[i] ? 'best' : ''}">${f(l).toFixed(d) + u}</td>`).join('') + '</tr>').join('');
}

// ============================================================ ackermann
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function ackSync(src) {
  if (src === 'DO') { S.di = clamp(Core.innerFromOuter(+$('DO').value, S.L, S.W), 0.1, 89.9); }
  $('L').value = S.L; $('Lr').value = S.L; $('W').value = S.W; $('Wr').value = S.W;
  $('DI').value = +S.di.toFixed(2); $('DIr').value = S.di;
  ['Lr', 'Wr', 'DIr', 'scrubA'].forEach(id => { const e = $(id); e.style.setProperty('--p', ((e.value - e.min) / (e.max - e.min) * 100) + '%'); });
  const dO = Core.idealOuter(S.di, S.L, S.W);
  if (src !== 'DO') $('DO').value = dO.toFixed(2);
  $('eq').innerHTML = `cot δo = w/L + cot δi<br>w/L = ${(S.W / S.L).toFixed(4)} · δi − δo = ${(S.di - dO).toFixed(2)}°`;
  const R = S.L / Math.tan(S.di * Math.PI / 180);
  $('ack-derived').innerHTML = stat('Turn radius', (R / 1000).toFixed(2), 'm') + stat('Centre offset', ((R + S.W / 2) / 1000).toFixed(2), 'm');
  plotAck();
}
['L', 'W'].forEach(k => { $(k).onchange = e => { S[k] = clamp(+e.target.value, +$(k + 'r').min, +$(k + 'r').max); ackSync(); }; $(k + 'r').oninput = e => { S[k] = +e.target.value; ackSync(); }; });
$('DI').onchange = e => { S.di = clamp(+e.target.value, 0.1, 89.9); ackSync(); };
$('DIr').oninput = e => { S.di = +e.target.value; ackSync(); };
$('DO').onchange = () => ackSync('DO');
$('scrubA').oninput = e => { S.scrubA = +e.target.value; plotAck(); };
['rmin', 'rmax'].forEach(id => $(id).onchange = plotAck);
$('ackmode').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.mode = b.dataset.mode; seg('ackmode', b); plotAck(); };

function plotAck() {
  const ideal = S.mode === 'ideal';
  ['a-devpanel', 'a-actual-ui', 'a-table'].forEach(id => $(id).classList.toggle('hidden', ideal));
  $('a-sidecol').classList.toggle('hidden', !ideal);
  const xs = Array.from({ length: 90 }, (_, i) => (i + 1) / 2), ys = xs.map(x => Core.idealOuter(x, S.L, S.W));
  const sq = { xaxis: { range: [0, 45], dtick: 5, gridcolor: C.grid, zeroline: false, fixedrange: true, title: { text: 'INNER WHEEL ANGLE δi (deg)', font: { size: 10, color: C.ink2 } } },
    yaxis: { range: [0, 45], dtick: 5, gridcolor: C.grid, zeroline: false, fixedrange: true, title: { text: 'OUTER WHEEL ANGLE δo (deg)', font: { size: 10, color: C.ink2 } } }, margin: { l: 52, r: 16, t: 10, b: 44 } };
  const parallel = { x: [0, 45], y: [0, 45], mode: 'lines', line: { color: C.axis, dash: 'dot', width: 1 }, hoverinfo: 'skip' };
  const cursorX = ideal ? S.di : S.scrubA;
  const vline = { type: 'line', x0: cursorX, x1: cursorX, y0: 0, y1: 1, yref: 'paper', line: { color: C.ink, width: 1, dash: 'dot' }, opacity: 0.5 };
  if (ideal) {
    const dO = Core.idealOuter(S.di, S.L, S.W);
    react('a-main', [parallel, line(xs, ys, C.ink, 'Ideal', 2), dot(S.di, dO, C.am, 'Operating point')],
      layout({ ...sq, shapes: [vline], annotations: [{ x: S.di, y: dO, text: `δi ${S.di.toFixed(1)}° → δo ${dO.toFixed(2)}°`, showarrow: false, xanchor: 'left', xshift: 10, yshift: 12, font: { color: C.ink, size: 11 } }] }), CFG);
    $('ack-legend').innerHTML = `<span><i class="sw" style="background:${C.ink}"></i>Ideal Ackermann curve</span><span><i class="sw" style="background:${C.am}"></i>Operating point</span>`;
    $('schem-title').innerHTML = `Top view · <span class="g">δ</span>i ${S.di.toFixed(1)}°`; $('schem').innerHTML = schematic(S.di, dO);
    $('ref-table').innerHTML = `<tr><th class="lbl"><span class="g">δ</span>i</th><th class="lbl"><span class="g">δ</span>o</th><th class="lbl"><span class="g">δ</span>i − <span class="g">δ</span>o</th></tr>` + [5, 10, 15, 20, 25, 30, 35, 40, 45].map(i => { const o = Core.idealOuter(i, S.L, S.W); return `<tr><td style="color:var(--ink2)">${i}°</td><td>${o.toFixed(2)}°</td><td style="color:var(--muted)">${(i - o).toFixed(2)}°</td></tr>`; }).join('');
    return;
  }
  // ideal vs actual
  const dev = Core.deviation(S.actI, S.actO, S.L, S.W), x = S.scrubA;
  const actAt = Core.interp(S.actI, S.actO, x), devAt = Core.interp(S.actI, dev, x), idealAt = Core.idealOuter(x, S.L, S.W);
  const m = Core.maxDeviation(S.actI, dev, +$('rmin').value, +$('rmax').value);
  react('a-main', [parallel, line(xs, ys, C.ink, 'Ideal', 2), { ...line(S.actI, S.actO, C.cy, 'Actual', 2), mode: 'lines+markers', marker: { size: 4 } }, dot(x, actAt, C.am, 'Scrubber')],
    layout({ ...sq, shapes: [vline], annotations: [{ x, y: actAt, text: `actual ${actAt.toFixed(2)}°`, showarrow: false, xanchor: 'left', xshift: 10, yshift: 12, font: { color: C.ink, size: 11 } }] }), CFG);
  const lo = Math.min(-1, ...dev), hi = Math.max(1, ...dev), pad = Math.max(0.5, (hi - lo) * 0.15);
  const ann = m ? [{ x: m.di, y: m.dev, text: `max ${sgn(m.dev)}° @ ${m.di}°`, showarrow: false, xanchor: 'right', xshift: -12, yshift: 8, font: { color: C.ink, size: 11 } }] : [];
  const mx = m ? [{ x: [m.di], y: [m.dev], mode: 'markers', marker: { symbol: 'x-thin', size: 12, line: { color: C.brake, width: 2.5 } }, hoverinfo: 'skip' }] : [];
  react('a-dev', [{ ...line(S.actI, dev, C.cy, 'Δδo', 2), mode: 'lines+markers', marker: { size: 4 } }, ...mx, dot(x, devAt, C.am, 'Scrubber')],
    layout({ xaxis: sq.xaxis, yaxis: { range: [lo - pad, hi + pad], gridcolor: C.grid, zeroline: true, zerolinecolor: C.ink2, fixedrange: true, title: { text: 'Δδo = ACTUAL − IDEAL (deg)', font: { size: 10, color: C.ink2 } } }, margin: sq.margin,
      shapes: [vline, { type: 'rect', xref: 'x', yref: 'paper', x0: Math.min(+$('rmin').value, +$('rmax').value), x1: Math.max(+$('rmin').value, +$('rmax').value), y0: 0, y1: 1, fillcolor: C.am, opacity: 0.05, line: { width: 0 }, layer: 'below' }], annotations: ann }), CFG);
  $('ack-legend').innerHTML = `<span><i class="sw" style="background:${C.ink}"></i>Ideal</span><span><i class="sw" style="background:${C.cy}"></i>Actual geometry</span><span><i class="sw" style="background:${C.am}"></i>Scrubber</span>`;
  $('scrubA-v').textContent = x.toFixed(1) + '°'; $('scrubA').style.setProperty('--p', (x / 45 * 100) + '%');
  $('r-di').textContent = x.toFixed(1); $('r-ideal').textContent = idealAt.toFixed(2); $('r-act').textContent = actAt.toFixed(2); $('r-dev').textContent = sgn(devAt);
  $('r-devbox').style.setProperty('--c', Math.abs(devAt) > 1 ? C.brake : C.ink);
  $('maxdev').textContent = m ? sgn(m.dev) + '°' : '—'; $('maxdev-at').textContent = m ? `at δi = ${m.di}°` : 'no data in range';
  renderActTable(dev);
}

function renderActTable(dev) {
  const near = Math.round(S.scrubA);
  $('act-table').innerHTML = `<tr><th class="lbl"><span class="g">δ</span>i</th><th class="lbl"><span class="g">δ</span>o act</th><th class="lbl">Δ</th></tr>` + S.actI.map((i, k) =>
    `<tr class="${i === near ? 'cur' : ''}"><td style="color:var(--ink2)">${i}</td><td contenteditable="true" data-k="${k}">${S.actO[k].toFixed(2)}</td><td style="color:var(--muted)">${sgn(dev[k])}</td></tr>`).join('');
  $('act-table').querySelectorAll('td[contenteditable]').forEach(td => {
    td.onblur = () => { const v = parseFloat(td.textContent); if (!isNaN(v)) S.actO[+td.dataset.k] = v; plotAck(); };
    td.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); td.blur(); } };
    td.onpaste = e => { e.preventDefault(); const vals = e.clipboardData.getData('text').split(/[\s,;]+/).map(parseFloat).filter(v => !isNaN(v));
      vals.forEach((v, j) => { const k = +td.dataset.k + j; if (k < S.actO.length) S.actO[k] = v; }); plotAck(); };
  });
}
$('act-reset').onclick = () => { S.actI = [...Core.ACTUAL_I]; S.actO = [...Core.ACTUAL_O]; plotAck(); };
$('act-file').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => {
  const pts = t.trim().split(/\r?\n/).map(l => l.split(/[,;\t]/).map(parseFloat)).filter(p => p.length >= 2 && !isNaN(p[0]) && !isNaN(p[1])).sort((a, b) => a[0] - b[0]);
  if (pts.length < 2) return alert('Need a CSV with two numeric columns: inner angle, actual outer angle');
  S.actI = pts.map(p => p[0]); S.actO = pts.map(p => p[1]); plotAck(); }); };

function schematic(di, dO) {   // top view, turning left: inner = left front
  const L = S.L, w = S.W, size = 230, sc = size / 1400, cx = size / 2 + 10, cy = size / 2 + 20;
  const fx = x => cx + x * sc, fy = y => cy - y * sc;
  const wheel = (x, y, a, c) => `<rect x="-6" y="-16" width="12" height="32" rx="2" fill="${c}" transform="translate(${fx(x)},${fy(y)}) rotate(${-a})"></rect>`;
  const R = L / Math.tan(di * Math.PI / 180), tcx = -w / 2 - R;
  let s = `<svg width="${size + 20}" height="${size + 40}" viewBox="0 0 ${size + 20} ${size + 40}"><rect x="${fx(-w / 2)}" y="${fy(L / 2)}" width="${w * sc}" height="${L * sc}" fill="none" stroke="${C.axis}" stroke-dasharray="3 3"></rect>`;
  s += wheel(-w / 2, -L / 2, 0, C.axis) + wheel(w / 2, -L / 2, 0, C.axis) + wheel(-w / 2, L / 2, di, C.am) + wheel(w / 2, L / 2, dO, C.cy);
  if (Math.abs(tcx * sc) < 420) s += `<line x1="${fx(-w / 2)}" y1="${fy(L / 2)}" x2="${fx(tcx)}" y2="${fy(-L / 2)}" stroke="${C.am}" opacity=".6"></line><line x1="${fx(w / 2)}" y1="${fy(L / 2)}" x2="${fx(tcx)}" y2="${fy(-L / 2)}" stroke="${C.cy}" opacity=".6"></line><circle cx="${fx(tcx)}" cy="${fy(-L / 2)}" r="3" fill="${C.ink}"></circle>`;
  return s + `<text x="${fx(0)}" y="${fy(-L / 2) + 26}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" fill="${C.ink2}">turn centre on rear axle</text></svg>`;
}

// ============================================================ navigation
function seg(id, b) { $(id).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }
let mod = 'tel', sub = 'session';
// deep links: #compare, #ack, #ack-actual
{ const h = location.hash.slice(1); if (h === 'compare') sub = 'compare'; if (h.startsWith('ack')) { mod = 'ack'; if (h === 'ack-actual') S.mode = 'actual'; } }
function show() {
  seg('nav', document.querySelector(`nav [data-mod=${mod}]`)); seg('telsub', document.querySelector(`#telsub [data-sub=${sub}]`)); seg('ackmode', document.querySelector(`#ackmode [data-mode=${S.mode}]`));
  $('v-session').classList.toggle('hidden', !(mod === 'tel' && sub === 'session'));
  $('v-compare').classList.toggle('hidden', !(mod === 'tel' && sub === 'compare'));
  $('v-ack').classList.toggle('hidden', mod !== 'ack'); $('telsub').classList.toggle('hidden', mod !== 'tel');
  if (mod === 'ack') ackSync(); else if (sub === 'compare') plotCompare(); else renderAll();
}
document.querySelector('nav').onclick = e => { const b = e.target.closest('button'); if (!b) return; mod = b.dataset.mod; show(); };
$('telsub').onclick = e => { const b = e.target.closest('button'); if (!b) return; sub = b.dataset.sub; seg('telsub', b); show(); };
function renderAll() { renderLapList(); if (S.active !== null) { plotSession(); renderCursor(); renderSummary(); } }
show();
