// Telemetry tab: the Session view (one lap in detail, with a cursor) and the Compare view (laps side by side).
// The loaded laps and the lap selection live in App.jsx, because both views share them.
import { useEffect, useMemo, useState } from 'react';
import * as Core from './core.js';
import Plot from './Plot.jsx';
import { C, G_COLORS, LAP_COLORS, fmt, sgn, layout, line, dot } from './charts.js';

// A small "label + big number + unit" block used in the side panels
function Stat({ label, value, unit = '', color = '' }) {
  return <div className="stat"><div className="lbl">{label}</div><div><span className="v" style={{ color }}>{value}</span><span className="u">{unit}</span></div></div>;
}

// Coloured square used in legends and chips
const Swatch = ({ color }) => <i className="sw" style={{ background: color }}></i>;

// Turn a lap list + selection into a quick lookup: lapOf(id) and colorOf(id)
const finder = laps => id => laps.find(l => l.id === id);
const rpmRange = laps => [0, Math.max(2000, ...laps.map(l => l.stats.rpmmax)) * 1.05];

// ============================================================ session
export function Session({ laps, sel, setSel, active, setActive, cursor, setCursor, info, hidden }) {
  const [xkey, setXkey] = useState('t');          // 't' = time on the x axis, 'd' = distance
  const [playing, setPlaying] = useState(false);
  const lapOf = finder(laps);
  const colorOf = id => sel.find(s => s.id === id)?.color;
  const A = lapOf(active);                        // the active lap (the one the cursor is on)
  const xOf = l => xkey === 't' ? l.t : l.d;
  const xt = xkey === 't' ? 's' : 'm';

  // Play button: move the cursor one sample every 100 ms, looping at the end of the lap
  useEffect(() => {
    if (!playing || !A) return;
    const timer = setInterval(() => setCursor(c => (c + 1) % A.n), 100);
    return () => clearInterval(timer);            // stop when paused or the lap changes
  }, [playing, A, setCursor]);

  // Clicking a lap row: clicking the coloured box, or an unselected lap, toggles it on/off.
  // Clicking a selected lap makes it the active one.
  function clickLap(e, id) {
    const isSel = sel.some(s => s.id === id);
    let next = sel;
    if (e.target.classList.contains('box') || !isSel) {
      if (!isSel) {
        if (sel.length >= LAP_COLORS.length) return;   // limit = number of lap colours (the label below says so)
        const color = LAP_COLORS.find(c => !sel.some(s => s.color === c));   // first unused colour
        next = [...sel, { id, color }];
      } else {
        next = sel.filter(s => s.id !== id);
        if (active === id) setActive(next[0]?.id ?? null);
      }
      setSel(next);
    }
    if (next.some(s => s.id === id)) setActive(id);
  }

  // ---- chart data (rebuilt only when something it depends on changes) ----
  const charts = useMemo(() => {
    if (!A) return null;
    const i = cursor;
    const cursorShape = { type: 'line', xref: 'x', yref: 'paper', x0: xOf(A)[i], x1: xOf(A)[i], y0: 0, y1: 1, line: { color: C.ink, width: 1, dash: 'dot' }, opacity: 0.8 };
    // shaded braking / accelerating / cornering stretches of the active lap
    const regionColor = { brake: C.brake, accel: C.accel, corner: C.corner };
    const x = xOf(A);
    const regionShapes = A.regions.map(r => ({ type: 'rect', xref: 'x', yref: 'paper', x0: x[r.a], x1: x[Math.min(r.b, x.length - 1)], y0: 0, y1: 1, fillcolor: regionColor[r.kind], opacity: 0.12, line: { width: 0 }, layer: 'below' }));
    const xaxis = { gridcolor: C.grid, zeroline: false, fixedrange: true, ticksuffix: ' ' + xt };
    // one line per selected lap, plus a dot at the cursor on the active lap
    const overlay = key => [
      ...sel.map(s => line(xOf(lapOf(s.id)), lapOf(s.id)[key], s.color, `Lap ${s.id} ${key}`)),
      dot(xOf(A)[i], A[key][i], colorOf(A.id), key),
    ];
    const selLaps = sel.map(s => lapOf(s.id));
    return {
      speed: { traces: overlay('sp'), layout: layout({ shapes: [...regionShapes, cursorShape], xaxis, yaxis: { gridcolor: C.grid, zeroline: false, range: [0, 100], fixedrange: true } }) },
      rpm: { traces: overlay('rpm'), layout: layout({ shapes: [cursorShape], xaxis, yaxis: { gridcolor: C.grid, zeroline: false, range: rpmRange(selLaps), fixedrange: true } }) },
      // acceleration panel: Gx/Gy/Gz of the active lap only (3 series × N laps is unreadable)
      acc: { traces: [
        ...['gx', 'gy', 'gz'].map((k, j) => line(xOf(A), A[k], G_COLORS[j], k.toUpperCase())),
        ...['gx', 'gy', 'gz'].map((k, j) => dot(xOf(A)[i], A[k][i], G_COLORS[j], k)),
      ], layout: layout({ shapes: [cursorShape], xaxis }) },
    };
  }, [A, sel, cursor, xkey, laps]);

  const onPlotClick = ev => setCursor(ev.points[0].pointIndex);

  // Download one CSV row of statistics per lap
  function exportReport() {
    const cols = ['lap', 'samples', 'distance_m', 'max_speed_kmh', 'avg_speed_kmh', 'max_accel_g', 'max_brake_g', 'max_lat_g', 'max_rpm'];
    const csv = [cols.join(',')].concat(laps.map(l => [l.id, l.n, l.stats.dist.toFixed(0), l.stats.vmax, l.stats.vavg.toFixed(1), l.stats.gxmax, l.stats.gxmin, l.stats.gymax, l.stats.rpmmax].join(','))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'oorja-lap-report.csv';
    a.click();
  }

  const s = A?.stats;
  return (
    <section className={'view' + (hidden ? ' hidden' : '')} style={{ flexDirection: 'column' }}>
      <div className="view">
        <aside className="rail">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><div className="lbl">X axis</div>
            <div className="seg">
              <button className={xkey === 't' ? 'on' : ''} onClick={() => setXkey('t')}>Time</button>
              <button className={xkey === 'd' ? 'on' : ''} onClick={() => setXkey('d')}>Distance</button>
            </div></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><div className="lbl" style={{ padding: '0 10px 6px', color: sel.length >= LAP_COLORS.length ? 'var(--am)' : undefined }}>Laps · overlay up to {LAP_COLORS.length} ({sel.length} selected)</div>
            <div className="laps">
              {laps.map(l => {
                const c = colorOf(l.id);
                return (
                  <button key={l.id} className={`lap ${c ? 'sel' : ''} ${l.id === active ? 'active' : ''}`} onClick={e => clickLap(e, l.id)}>
                    <span className="box" style={c ? { background: c, borderColor: c } : {}}></span><span className="name">Lap {l.id}</span><span className="dur">{l.n} s</span>
                  </button>
                );
              })}
            </div></div>
          <div className="spacer"></div>
          <div className="note"><div className="lbl">Validation</div>
            {info ? <div>Speed &gt; {Core.SPEED_MAX} km/h rejected · <span className="mono">{info.dropped}</span> samples dropped<br />{laps.length} laps found; first and last lap ids treated as idle</div>
              : <div>Load a CSV to begin</div>}
          </div>
        </aside>
        <div className="center">
          <div className="panel" style={{ flex: 3 }}><div className="ph"><div className="lbl">Speed · km/h</div>
            <div className="legend"><span><Swatch color="var(--accel)" />Acceleration</span><span><Swatch color="var(--brake)" />Braking</span><span><Swatch color="var(--vi)" />Cornering</span></div></div>
            {charts && <Plot {...charts.speed} onClick={onPlotClick} />}</div>
          <div className="panel" style={{ flex: 2 }}><div className="ph"><div className="lbl">RPM</div></div>
            {charts && <Plot {...charts.rpm} onClick={onPlotClick} />}</div>
          <div className="panel" style={{ flex: 3 }}><div className="ph"><div className="lbl">Acceleration · g</div>
            {A && <div className="legend"><span><Swatch color={C.cy} />Gx longitudinal</span><span><Swatch color={C.am} />Gy lateral</span><span><Swatch color={C.mg} />Gz vertical</span> <span style={{ color: 'var(--muted)' }}>· lap {A.id}</span></div>}</div>
            {charts && <Plot {...charts.acc} onClick={onPlotClick} />}</div>
        </div>
        <aside className="side">
          <div><div className="ph" style={{ display: 'flex', justifyContent: 'space-between', padding: '0 0 6px' }}><span className="lbl">Cursor</span>
            <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{A && `lap ${A.id} · t = ${cursor} s`}</span></div>
            {A && <div className="stats">
              <Stat label="Speed" value={fmt(A.sp[cursor])} unit="km/h" color={colorOf(A.id)} />
              <Stat label="RPM" value={fmt(A.rpm[cursor])} />
              <Stat label="Gx" value={sgn(A.gx[cursor])} unit="g" />
              <Stat label="Gy" value={sgn(A.gy[cursor])} unit="g" />
              <Stat label="Gz" value={sgn(A.gz[cursor])} unit="g" />
              <Stat label="Distance" value={fmt(A.d[cursor])} unit="m" />
            </div>}</div>
          <div className="hr"></div>
          <div><div className="lbl" style={{ paddingBottom: 6 }}>{A ? `Lap ${A.id} · summary` : 'Lap summary'}</div>
            {s && <div className="stats">
              <Stat label="Max speed" value={fmt(s.vmax)} unit="km/h" />
              <Stat label="Avg speed" value={fmt(s.vavg, 1)} unit="km/h" />
              <Stat label="Max accel" value={sgn(s.gxmax)} unit="g" />
              <Stat label="Max braking" value={sgn(s.gxmin)} unit="g" />
              <Stat label="Max lateral" value={fmt(s.gymax, 2)} unit="g" />
              <Stat label="Max RPM" value={fmt(s.rpmmax)} />
            </div>}</div>
          <div className="spacer"></div>
          <button className="btn ghost" style={{ height: 34 }} onClick={exportReport}><svg className="i" viewBox="0 0 24 24"><path d="M12 3v12M8 11l4 4 4-4M4 21h16" /></svg>Export lap report</button>
        </aside>
      </div>
      <div className="scrub">
        <button className="iconbtn" onClick={() => setPlaying(!playing)}><svg className="i" viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z" /></svg></button>
        <span className="t">0 s</span>
        <input type="range" min="0" max={A ? A.n - 1 : 0} value={cursor} onChange={e => setCursor(+e.target.value)}
          style={{ '--p': (A ? cursor / (A.n - 1) * 100 : 0) + '%' }} />
        <span className="t">{A ? A.n - 1 : 0} s</span><span className="cur">{cursor} s</span>
      </div>
    </section>
  );
}

// ============================================================ compare
export function Compare({ laps, sel, hidden }) {
  const lapOf = finder(laps);
  const rows = sel.map(s => ({ ...lapOf(s.id), color: s.color }));   // selected laps, with their colour

  const charts = useMemo(() => {
    const dmax = Math.max(1, ...rows.map(l => l.stats.dist));
    const mk = (key, yrange) => ({
      traces: rows.map(l => line(l.d, l[key], l.color, `Lap ${l.id}`)),
      layout: layout({ yaxis: { gridcolor: C.grid, zeroline: false, range: yrange, fixedrange: true }, xaxis: { gridcolor: C.grid, zeroline: false, fixedrange: true, range: [0, dmax], ticksuffix: ' m' } }),
    });
    return { speed: mk('sp', [0, 100]), rpm: mk('rpm', rpmRange(rows)) };
  }, [laps, sel]);

  // table columns: [title, value of a lap, decimals, which is best ('max' / 'min' / none), unit]
  const cols = [['Samples', l => l.n, 0, null], ['Distance', l => l.stats.dist, 0, 'max', ' m'], ['Max speed', l => l.stats.vmax, 0, 'max', ' km/h'], ['Avg speed', l => l.stats.vavg, 1, 'max', ' km/h'],
    ['Max accel', l => l.stats.gxmax, 2, 'max', ' g'], ['Max brake', l => l.stats.gxmin, 2, 'min', ' g'], ['Max lat', l => l.stats.gymax, 2, 'max', ' g']];
  const best = cols.map(([, f, , how]) => how ? Math[how](...rows.map(f)) : null);

  return (
    <section className={'view' + (hidden ? ' hidden' : '')} style={{ flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 20px 0' }}>
        <div className="cond" style={{ fontSize: 16, fontWeight: 600 }}>Lap comparison</div>
        <div className="chips">
          {rows.map(l => <span key={l.id} className="chip"><Swatch color={l.color} />Lap {l.id}</span>)}
          <span className="chip" style={{ borderStyle: 'dashed', color: 'var(--muted)' }}>select laps in Session</span>
        </div>
        <div className="spacer"></div><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>X axis · distance (m), integrated from speed</span>
      </div>
      <div className="center" style={{ padding: '12px 20px 16px' }}>
        <div className="panel" style={{ flex: 3 }}><div className="ph"><div className="lbl">Speed vs distance · km/h</div>
          <div className="legend">{rows.map(l => <span key={l.id}><Swatch color={l.color} />Lap {l.id}</span>)}</div></div>
          <Plot {...charts.speed} /></div>
        <div className="panel" style={{ flex: 2 }}><div className="ph"><div className="lbl">RPM vs distance</div></div><Plot {...charts.rpm} /></div>
        <div className="panel"><div className="ph"><div className="lbl">Lap statistics</div><span style={{ fontSize: 11, color: 'var(--muted)' }}>Best in each column in amber</span></div>
          <div style={{ padding: '0 6px 8px' }}><table><tbody>
            <tr><th className="lbl">Lap</th>{cols.map(c => <th key={c[0]} className="lbl">{c[0]}</th>)}</tr>
            {rows.map(l => (
              <tr key={l.id}>
                <td><span style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font)', fontWeight: 500 }}><Swatch color={l.color} />Lap {l.id}</span></td>
                {cols.map(([name, f, d, , u = ''], i) => <td key={name} className={best[i] !== null && f(l) === best[i] ? 'best' : ''}>{f(l).toFixed(d) + u}</td>)}
              </tr>
            ))}
          </tbody></table></div></div>
      </div>
    </section>
  );
}
