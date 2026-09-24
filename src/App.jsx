// The whole app: top bar, which tab is showing, deep links, and the loaded CSV.
// Every view stays mounted and is only hidden with CSS, so switching tabs keeps its state
// (selected laps, sliders, the live connection) just like before.
import { useEffect, useState } from 'react';
import * as Core from './core.js';
import { LAP_COLORS } from './charts.js';
import { Session, Compare } from './Telemetry.jsx';
import Ackermann from './Ackermann.jsx';
import Teleop from './Teleop.jsx';

// Deep links: #compare, #ack, #ack-actual, #teleop (read once when the page opens)
const hash = location.hash.slice(1);
const START = {
  mod: hash === 'teleop' ? 'teleop' : hash.startsWith('ack') ? 'ack' : 'tel',
  sub: hash === 'compare' ? 'compare' : 'session',
  ackMode: hash === 'ack-actual' ? 'actual' : 'ideal',
};

export default function App() {
  const [mod, setMod] = useState(START.mod);       // which tab: 'tel', 'ack' or 'teleop'
  const [sub, setSub] = useState(START.sub);       // telemetry sub view: 'session' or 'compare'

  // ---- telemetry data, shared by Session and Compare ----
  const [laps, setLaps] = useState([]);            // laps from Core.segment
  const [info, setInfo] = useState(null);          // { name, total, dropped } of the loaded file
  const [sel, setSel] = useState([]);              // selected (overlaid) laps: [{ id, color }]
  const [active, setActiveId] = useState(null);    // lap id the cursor is on
  const [cursor, setCursor] = useState(0);         // sample index of the cursor

  // Make a lap active, keeping the cursor inside that lap
  function setActive(id) {
    setActiveId(id);
    const l = laps.find(x => x.id === id);
    setCursor(c => Math.min(c, l ? l.n - 1 : 0));
  }

  // Parse a CSV, split it into laps, and pick sensible defaults
  function loadText(text, name) {
    const r = Core.segment(Core.parseCSV(text));
    setLaps(r.laps);
    setInfo({ name, total: r.total, dropped: r.dropped });
    // default: overlay the two longest laps, cursor in the middle of the longest
    const longest = [...r.laps].sort((a, b) => b.n - a.n).slice(0, 2);
    setSel(longest.map((l, i) => ({ id: l.id, color: LAP_COLORS[i] })));
    setActiveId(longest[0]?.id ?? null);
    setCursor(longest[0] ? Math.floor(longest[0].n / 2) : 0);
  }

  // Load the bundled log once at start (works when served; opened as a file you use "Load CSV" instead)
  useEffect(() => {
    fetch('LOG_03.CSV').then(r => r.ok ? r.text() : Promise.reject()).then(t => loadText(t, 'LOG_03.CSV')).catch(() => {});
  }, []);

  // ---- session history, stored in the server's database ----
  const [history, setHistory] = useState([]);      // [{ id, filename, ingested_at, ... }]
  const [picker, setPicker] = useState(false);     // is the "Logs" panel open?
  const [saveMsg, setSaveMsg] = useState('');      // result of the last upload, shown in the panel
  const refreshHistory = () => fetch('api/sessions').then(r => r.ok ? r.json() : []).then(setHistory).catch(() => {});
  useEffect(() => { refreshHistory(); }, []);

  // A new file: show it, then store it in the database (if the server is running)
  function onPickFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then(t => {
      loadText(t, f.name);
      fetch('api/sessions?name=' + encodeURIComponent(f.name), { method: 'POST', body: t })
        .then(r => r.json())
        .then(r => { setSaveMsg(r.error ? 'Not saved: ' + r.error : r.duplicate ? `Already stored as #${r.id}` : `Saved as #${r.id}`); refreshHistory(); })
        .catch(() => setSaveMsg('Opened, not saved (no server running)'));   // static hosting: just analyse
      setPicker(false);
    });
    e.target.value = '';                           // so picking the same file again still fires
  }

  // An old upload picked from History: fetch its original CSV back from the database
  function openSession(id) {
    const s = history.find(h => h.id === id);
    fetch(`api/sessions/${id}/csv`).then(r => r.text()).then(t => loadText(t, `#${id} ${s.filename}`));
    setPicker(false);
  }
  const when = iso => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

  const tab = (id, label) => <button className={mod === id ? 'on' : ''} onClick={() => setMod(id)}>{label}</button>;

  return (
    <>
      <header>
        <div className="brand"><b>OORJA</b><span className="lbl" style={{ letterSpacing: '.12em' }}>Vehicle System</span></div>
        <nav>{tab('tel', 'Telemetry')}{tab('ack', 'Ackermann')}{tab('teleop', 'Teleop')}</nav>
        {mod === 'tel' && <div className="seg">
          <button className={sub === 'session' ? 'on' : ''} onClick={() => setSub('session')}>Session</button>
          <button className={sub === 'compare' ? 'on' : ''} onClick={() => setSub('compare')}>Compare</button>
        </div>}
        <div className="spacer"></div>
        <span id="fileinfo">{info ? `${info.name} · ${info.total.toLocaleString()} samples · 1 Hz` : 'no log loaded'}</span>
        <button className="btn" onClick={() => { setSaveMsg(''); refreshHistory(); setPicker(true); }}>
          <svg className="i" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10" /></svg>Logs</button>
      </header>
      <main>
        <Session hidden={!(mod === 'tel' && sub === 'session')} laps={laps} info={info} sel={sel} setSel={setSel}
          active={active} setActive={setActive} cursor={cursor} setCursor={setCursor} />
        <Compare hidden={!(mod === 'tel' && sub === 'compare')} laps={laps} sel={sel} />
        <Ackermann hidden={mod !== 'ack'} initialMode={START.ackMode} />
        <Teleop hidden={mod !== 'teleop'} />
      </main>

      {/* ---- Logs panel: upload a new CSV, or reopen one stored in the database ---- */}
      {picker && (
        <div className="overlay" onClick={() => setPicker(false)}>
          <div className="panel picker" onClick={e => e.stopPropagation()}>
            <div className="ph" style={{ justifyContent: 'space-between' }}>
              <div className="cond" style={{ fontSize: 16, fontWeight: 600 }}>Open a log</div>
              <button className="btn ghost" onClick={() => setPicker(false)}>Close</button>
            </div>
            <label className="btn upload">
              <svg className="i" viewBox="0 0 24 24"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg>Upload new CSV
              <input type="file" accept=".csv,text/csv" hidden onChange={onPickFile} />
            </label>
            {saveMsg && <div style={{ fontSize: 12, color: 'var(--muted)', padding: '0 16px 8px' }}>{saveMsg}</div>}
            <div className="lbl" style={{ padding: '8px 16px' }}>Previously uploaded · {history.length}</div>
            <div style={{ overflow: 'auto', padding: '0 8px 8px' }}>
              {history.length === 0
                ? <div style={{ padding: 16, color: 'var(--muted)', fontSize: 12 }}>Nothing stored yet. Uploads are saved when the app runs with <span className="mono">npm start</span>.</div>
                : <table><tbody>
                    <tr><th className="lbl">#</th><th className="lbl">File</th><th className="lbl">Uploaded</th><th className="lbl">Laps</th><th className="lbl">Samples</th><th className="lbl">Rejected</th></tr>
                    {history.map(h => (
                      <tr key={h.id} className="pick" onClick={() => openSession(h.id)} title={'SHA-256 ' + h.sha256}>
                        <td className="mono">{h.id}</td><td>{h.filename}</td><td className="mono">{when(h.ingested_at)}</td>
                        <td className="mono">{h.laps}</td><td className="mono">{h.total_rows.toLocaleString()}</td><td className="mono">{h.dropped}</td>
                      </tr>
                    ))}
                  </tbody></table>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
