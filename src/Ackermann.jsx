// Ackermann tab: ideal steering geometry, and ideal vs the car's measured (actual) angles.
import { useMemo, useState } from 'react';
import * as Core from './core.js';
import Plot from './Plot.jsx';
import { C, sgn, layout, line, dot } from './charts.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pct = (v, min, max) => ((v - min) / (max - min) * 100) + '%';   // fills the slider track up to the thumb
const Swatch = ({ color }) => <i className="sw" style={{ background: color }}></i>;
const G = () => <span className="g">δ</span>;   // lower-case delta that is not upper-cased by .lbl

// A number box that lets you type freely and only applies the value on Enter or when you click away.
// (Applying on every keystroke would clamp "1" to 900 while you are still typing "1100".)
function NumberBox({ value, onCommit, ...rest }) {
  const [draft, setDraft] = useState(null);       // null = not editing, show the real value
  const commit = () => { if (draft !== null && draft !== '') onCommit(+draft); setDraft(null); };
  return <input type="number" {...rest} value={draft ?? value} onChange={e => setDraft(e.target.value)}
    onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }} />;
}

// Top-view drawing of the car turning left: inner wheel = left front (amber), outer = right front (cyan).
// Everything is drawn in real millimetres (y up = forward); the viewBox then zooms to fit whatever
// is drawn, so any L, w or angle stays inside the box.
function Schematic({ L, w, di, dO }) {
  const R = L / Math.tan(di * Math.PI / 180);           // inner wheel to turn centre, mm
  const tcx = -w / 2 - R;                                // turn centre x (on the rear axle line, y = -L/2)
  const showCentre = R < 6 * L;                         // a very gentle turn puts it far away: don't shrink the car to a dot
  const pad = 260;                                       // room for wheels and the caption, mm
  const left = (showCentre ? tcx : -w / 2) - pad, right = w / 2 + pad;
  const top = L / 2 + pad, bottom = -L / 2 - pad - 120;
  const u = Math.max(right - left, top - bottom) / 250;  // ~mm per screen pixel, to keep strokes and text a constant size

  const Y = y => -y;                                     // SVG y points down; flip so forward is up
  const wheel = (x, y, a, c) => <rect x={-60} y={-160} width={120} height={320} rx={20} fill={c} transform={`translate(${x},${Y(y)}) rotate(${-a})`} />;
  return (
    <svg width="100%" height="250" viewBox={`${left} ${-top} ${right - left} ${top - bottom}`} style={{ display: 'block', maxWidth: 320 }}>
      <rect x={-w / 2} y={Y(L / 2)} width={w} height={L} fill="none" stroke={C.axis} strokeWidth={u} strokeDasharray={`${3 * u} ${3 * u}`} />
      {wheel(-w / 2, -L / 2, 0, C.axis)}{wheel(w / 2, -L / 2, 0, C.axis)}{wheel(-w / 2, L / 2, di, C.am)}{wheel(w / 2, L / 2, dO, C.cy)}
      {showCentre && <>
        <line x1={-w / 2} y1={Y(L / 2)} x2={tcx} y2={Y(-L / 2)} stroke={C.am} strokeWidth={u} opacity=".6" />
        <line x1={w / 2} y1={Y(L / 2)} x2={tcx} y2={Y(-L / 2)} stroke={C.cy} strokeWidth={u} opacity=".6" />
        <circle cx={tcx} cy={Y(-L / 2)} r={3 * u} fill={C.ink} />
      </>}
      <text x={(left + right) / 2} y={Y(-L / 2) + 300} textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize={10 * u} fill={C.ink2}>
        {showCentre ? 'turn centre on rear axle' : `turn centre ${(R / 1000).toFixed(1)} m left (off view)`}
      </text>
    </svg>
  );
}

export default function Ackermann({ initialMode, hidden }) {
  const [L, setL] = useState(1060);               // wheelbase, mm
  const [W, setW] = useState(750);                // track / kingpin distance, mm
  const [di, setDi] = useState(20);               // inner wheel angle, deg
  const [mode, setMode] = useState(initialMode);  // 'ideal' or 'actual'
  const [scrubA, setScrubA] = useState(20);       // δi picked by the scrubber in actual mode
  const [actI, setActI] = useState(Core.ACTUAL_I);   // measured inner angles
  const [actO, setActO] = useState(Core.ACTUAL_O);   // measured outer angles
  const [rmin, setRmin] = useState(0);            // max-deviation search range
  const [rmax, setRmax] = useState(45);
  const [tableVersion, setTableVersion] = useState(0);   // bumped to redraw the editable table from state

  const ideal = mode === 'ideal';
  const dO = Core.idealOuter(di, L, W);
  const R = L / Math.tan(di * Math.PI / 180);     // turn radius

  // ---- charts ----
  const charts = useMemo(() => {
    const xs = Array.from({ length: 90 }, (_, i) => (i + 1) / 2), ys = xs.map(x => Core.idealOuter(x, L, W));
    const axisTitle = text => ({ text, font: { size: 10, color: C.ink2 } });
    const sq = { xaxis: { range: [0, 45], dtick: 5, gridcolor: C.grid, zeroline: false, fixedrange: true, title: axisTitle('INNER WHEEL ANGLE δi (deg)') },
      yaxis: { range: [0, 45], dtick: 5, gridcolor: C.grid, zeroline: false, fixedrange: true, title: axisTitle('OUTER WHEEL ANGLE δo (deg)') }, margin: { l: 52, r: 16, t: 10, b: 44 } };
    const parallel = { x: [0, 45], y: [0, 45], mode: 'lines', line: { color: C.axis, dash: 'dot', width: 1 }, hoverinfo: 'skip' };   // 45° line = parallel steer
    const cursorX = ideal ? di : scrubA;
    const vline = { type: 'line', x0: cursorX, x1: cursorX, y0: 0, y1: 1, yref: 'paper', line: { color: C.ink, width: 1, dash: 'dot' }, opacity: 0.5 };
    const label = (x, y, text, xanchor = 'left', xshift = 10, yshift = 12) => ({ x, y, text, showarrow: false, xanchor, xshift, yshift, font: { color: C.ink, size: 11 } });

    if (ideal) {
      return { main: { traces: [parallel, line(xs, ys, C.ink, 'Ideal', 2), dot(di, dO, C.am, 'Operating point')],
        layout: layout({ ...sq, shapes: [vline], annotations: [label(di, dO, `δi ${di.toFixed(1)}° → δo ${dO.toFixed(2)}°`)] }) } };
    }
    // ideal vs actual
    const dev = Core.deviation(actI, actO, L, W), x = scrubA;
    const actAt = Core.interp(actI, actO, x), devAt = Core.interp(actI, dev, x), idealAt = Core.idealOuter(x, L, W);
    const m = Core.maxDeviation(actI, dev, rmin, rmax);
    const lo = Math.min(-1, ...dev), hi = Math.max(1, ...dev), pad = Math.max(0.5, (hi - lo) * 0.15);
    const withMarkers = t => ({ ...t, mode: 'lines+markers', marker: { size: 4 } });
    return {
      dev, actAt, devAt, idealAt, m,
      main: { traces: [parallel, line(xs, ys, C.ink, 'Ideal', 2), withMarkers(line(actI, actO, C.cy, 'Actual', 2)), dot(x, actAt, C.am, 'Scrubber')],
        layout: layout({ ...sq, shapes: [vline], annotations: [label(x, actAt, `actual ${actAt.toFixed(2)}°`)] }) },
      devPlot: { traces: [withMarkers(line(actI, dev, C.cy, 'Δδo', 2)),
          ...(m ? [{ x: [m.di], y: [m.dev], mode: 'markers', marker: { symbol: 'x-thin', size: 12, line: { color: C.brake, width: 2.5 } }, hoverinfo: 'skip' }] : []),
          dot(x, devAt, C.am, 'Scrubber')],
        layout: layout({ xaxis: sq.xaxis, margin: sq.margin,
          yaxis: { range: [lo - pad, hi + pad], gridcolor: C.grid, zeroline: true, zerolinecolor: C.ink2, fixedrange: true, title: axisTitle('Δδo = ACTUAL − IDEAL (deg)') },
          shapes: [vline, { type: 'rect', xref: 'x', yref: 'paper', x0: Math.min(rmin, rmax), x1: Math.max(rmin, rmax), y0: 0, y1: 1, fillcolor: C.am, opacity: 0.05, line: { width: 0 }, layer: 'below' }],
          annotations: m ? [label(m.di, m.dev, `max ${sgn(m.dev)}° @ ${m.di}°`, 'right', -12, 8)] : [] }) },
    };
  }, [ideal, L, W, di, dO, scrubA, actI, actO, rmin, rmax]);

  // ---- editable actual-angle table ----
  function editCell(k, text) {
    const v = parseFloat(text);
    if (!isNaN(v)) setActO(actO.map((o, j) => j === k ? v : o));
    setTableVersion(tableVersion + 1);            // re-draw cells so bad input snaps back
  }
  function pasteCells(e, k) {                     // paste a column of numbers starting at row k
    e.preventDefault();
    const vals = e.clipboardData.getData('text').split(/[\s,;]+/).map(parseFloat).filter(v => !isNaN(v));
    setActO(actO.map((o, j) => j >= k && j - k < vals.length ? vals[j - k] : o));
  }
  function resetTable() { setActI(Core.ACTUAL_I); setActO(Core.ACTUAL_O); setTableVersion(tableVersion + 1); }
  function importCSV(e) {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => {
      // keep lines with two numbers (inner, outer), sorted by inner angle
      const pts = t.trim().split(/\r?\n/).map(l => l.split(/[,;\t]/).map(parseFloat)).filter(p => p.length >= 2 && !isNaN(p[0]) && !isNaN(p[1])).sort((a, b) => a[0] - b[0]);
      if (pts.length < 2) return alert('Need a CSV with two numeric columns: inner angle, actual outer angle');
      setActI(pts.map(p => p[0])); setActO(pts.map(p => p[1])); setTableVersion(tableVersion + 1);
    });
  }

  const unit = <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--muted)', marginLeft: 4 }}>deg</span>;
  const near = Math.round(scrubA);                // table row nearest the scrubber gets highlighted

  return (
    <section className={'view' + (hidden ? ' hidden' : '')}>
      <aside className="rail" style={{ width: 340, padding: 20, gap: 24 }}>
        <div><div className="cond" style={{ fontSize: 16, fontWeight: 600 }}>Vehicle geometry</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>OORJA defaults · drag or type</div></div>
        <div className="slider"><div className="row"><span className="lbl">Wheelbase L</span><span className="num"><NumberBox value={L} step="1" onCommit={v => setL(clamp(v, 900, 1300))} /><span>mm</span></span></div>
          <input type="range" min="900" max="1300" value={L} onChange={e => setL(+e.target.value)} style={{ '--p': pct(L, 900, 1300) }} /><div className="lim"><span>900</span><span>1300</span></div></div>
        <div className="slider"><div className="row"><span className="lbl">Track / kingpin w</span><span className="num"><NumberBox value={W} step="1" onCommit={v => setW(clamp(v, 450, 1050))} /><span>mm</span></span></div>
          <input type="range" min="450" max="1050" value={W} onChange={e => setW(+e.target.value)} style={{ '--p': pct(W, 450, 1050) }} /><div className="lim"><span>450</span><span>1050</span></div></div>
        <div className="hr"></div>
        <div className="slider"><div className="row"><span className="lbl">Inner wheel angle <G />i</span><span className="num"><NumberBox value={+di.toFixed(2)} step="0.1" min="0.1" max="89.9" onCommit={v => setDi(clamp(v, 0.1, 89.9))} /><span>deg</span></span></div>
          <input type="range" min="0.1" max="45" step="0.1" value={di} onChange={e => setDi(+e.target.value)} style={{ '--p': pct(Math.min(di, 45), 0.1, 45) }} /><div className="lim"><span>0</span><span>45</span></div></div>
        <div className="big"><div className="lbl">Ideal outer angle <G />o</div>
          {/* this box works both ways: type an outer angle and the inner angle is solved for */}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}><span className="v">
            <NumberBox value={dO.toFixed(2)} step="0.01" style={{ width: 150, background: 'none', border: 0, outline: 0, font: 'inherit', color: 'inherit', padding: 0 }}
              onCommit={v => setDi(clamp(Core.innerFromOuter(v, L, W), 0.1, 89.9))} /></span><span className="mono" style={{ fontSize: 14, color: 'var(--muted)' }}>deg</span></div>
          <div className="eq">cot δo = w/L + cot δi<br />w/L = {(W / L).toFixed(4)} · δi − δo = {(di - dO).toFixed(2)}°</div></div>
        <div className="spacer"></div>
        <div><div className="lbl" style={{ paddingBottom: 8 }}>Derived</div><div className="stats">
          <div className="stat"><div className="lbl">Turn radius</div><div><span className="v">{(R / 1000).toFixed(2)}</span><span className="u">m</span></div></div>
          <div className="stat"><div className="lbl">Centre offset</div><div><span className="v">{((R + W / 2) / 1000).toFixed(2)}</span><span className="u">m</span></div></div>
        </div></div>
      </aside>

      <div className="center" style={{ padding: '16px 20px', gap: 12, overflow: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div className="cond" style={{ fontSize: 16, fontWeight: 600 }}>Ackermann steering geometry</div>
          <div className="seg">
            <button className={ideal ? 'on' : ''} onClick={() => setMode('ideal')}>Ideal</button>
            <button className={ideal ? '' : 'on'} onClick={() => setMode('actual')}>Ideal vs actual</button>
          </div>
          <div className="spacer"></div>
          <div className="legend">{ideal
            ? <><span><Swatch color={C.ink} />Ideal Ackermann curve</span><span><Swatch color={C.am} />Operating point</span></>
            : <><span><Swatch color={C.ink} />Ideal</span><span><Swatch color={C.cy} />Actual geometry</span><span><Swatch color={C.am} />Scrubber</span></>}</div>
        </div>
        <div style={{ display: 'flex', gap: 12, flexGrow: 1, minHeight: 0 }}>
          <div className="panel" style={{ flexGrow: 1 }}><div className="ph"><div className="lbl">Inner vs outer wheel angle</div></div><Plot {...charts.main} /></div>
          {!ideal && <div className="panel" style={{ flexGrow: 1 }}><div className="ph"><div className="lbl">Ackermann deviation</div><div className="legend"><span><Swatch color="var(--cy)" />Δδo</span><span><Swatch color="var(--brake)" />Max |Δ| in range</span></div></div><Plot {...charts.devPlot} /></div>}
          {ideal && <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: 300, flexShrink: 0 }}>
            <div className="panel"><div className="ph"><div className="lbl">Top view · <G />i {di.toFixed(1)}°</div></div><div style={{ display: 'flex', justifyContent: 'center', padding: '4px 8px 8px' }}><Schematic L={L} w={W} di={di} dO={dO} /></div></div>
            <div className="panel" style={{ flexGrow: 1, overflow: 'auto' }}><div className="ph"><div className="lbl">Reference table</div></div><div style={{ padding: '0 6px 8px' }}><table><tbody>
              <tr><th className="lbl"><G />i</th><th className="lbl"><G />o</th><th className="lbl"><G />i − <G />o</th></tr>
              {[5, 10, 15, 20, 25, 30, 35, 40, 45].map(i => { const o = Core.idealOuter(i, L, W); return <tr key={i}><td style={{ color: 'var(--ink2)' }}>{i}°</td><td>{o.toFixed(2)}°</td><td style={{ color: 'var(--muted)' }}>{(i - o).toFixed(2)}°</td></tr>; })}
            </tbody></table></div></div>
          </div>}
        </div>
        {!ideal && <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="bar"><span className="lbl" style={{ whiteSpace: 'nowrap' }}>Scrub <G />i</span>
            <input type="range" min="0" max="45" step="0.1" value={scrubA} onChange={e => setScrubA(+e.target.value)} style={{ '--p': pct(scrubA, 0, 45) }} />
            <span className="mono" style={{ minWidth: 48, textAlign: 'right' }}>{scrubA.toFixed(1)}°</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 12 }}>
            <div className="readout" style={{ '--c': 'var(--am)' }}><div className="lbl">Inner angle <G />i</div><div><span className="v">{scrubA.toFixed(1)}</span>{unit}</div></div>
            <div className="readout"><div className="lbl">Ideal outer <G />o</div><div><span className="v">{charts.idealAt.toFixed(2)}</span>{unit}</div></div>
            <div className="readout" style={{ '--c': 'var(--cy)' }}><div className="lbl">Actual outer <G />o</div><div><span className="v">{charts.actAt.toFixed(2)}</span>{unit}</div></div>
            {/* deviation box turns orange when the error is over 1° */}
            <div className="readout" style={{ '--c': Math.abs(charts.devAt) > 1 ? C.brake : C.ink }}><div className="lbl">Deviation Δ<G />o</div><div><span className="v">{sgn(charts.devAt)}</span>{unit}</div></div>
          </div>
          <div className="bar"><span className="lbl">Max deviation search range <G />i</span>
            <NumberBox value={rmin} min="0" max="45" onCommit={setRmin} /><span style={{ color: 'var(--muted)' }}>to</span><NumberBox value={rmax} min="0" max="45" onCommit={setRmax} />
            <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>deg</span>
            <div className="spacer"></div><span className="lbl">Max deviation</span>
            <span className="mono" style={{ fontSize: 20, fontWeight: 500, color: 'var(--brake)' }}>{charts.m ? sgn(charts.m.dev) + '°' : '—'}</span>
            <span className="mono" style={{ fontSize: 12, color: 'var(--ink2)' }}>{charts.m ? `at δi = ${charts.m.di}°` : 'no data in range'}</span></div>
        </div>}
      </div>

      {!ideal && <aside className="acttable">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '16px 16px 10px' }}><div className="cond" style={{ fontSize: 14, fontWeight: 600 }}>Actual steering data</div>
          <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.5 }}>{actI.length} measured points (defaults from the MATLAB model). Click a cell to edit; paste a column to replace from that row.</div></div>
        <div className="scroll"><table><tbody key={tableVersion}>
          <tr><th className="lbl"><G />i</th><th className="lbl"><G />o act</th><th className="lbl">Δ</th></tr>
          {actI.map((i, k) => (
            <tr key={k} className={i === near ? 'cur' : ''}>
              <td style={{ color: 'var(--ink2)' }}>{i}</td>
              {/* contentEditable: the cell itself is editable; we read its text when you leave it */}
              <td contentEditable suppressContentEditableWarning onBlur={e => editCell(k, e.target.textContent)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }}
                onPaste={e => pasteCells(e, k)}>{actO[k].toFixed(2)}</td>
              <td style={{ color: 'var(--muted)' }}>{sgn(charts.dev[k])}</td>
            </tr>
          ))}
        </tbody></table></div>
        <div style={{ display: 'flex', gap: 8, padding: '12px 16px' }}><button className="btn" style={{ flexGrow: 1, height: 32 }} onClick={resetTable}>Reset to MATLAB</button>
          <label className="btn ghost" style={{ flexGrow: 1, height: 32 }}>Import CSV<input type="file" accept=".csv" hidden onChange={importCSV} /></label></div>
      </aside>}
    </section>
  );
}
