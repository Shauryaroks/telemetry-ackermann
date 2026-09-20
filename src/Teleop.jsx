// Teleop tab: live telemetry viewer.
// server.js streams one logger row at a time over a WebSocket; every browser on the Wi-Fi
// that opens this tab sees the same live data.
import { useEffect, useState } from 'react';
import * as Core from './core.js';
import Plot from './Plot.jsx';
import { C, fmt, sgn, layout, line } from './charts.js';

const KEEP = 120;       // how many recent samples the charts show (the "rolling window")

// One live number tile
function Tile({ label, value, unit }) {
  return <div className="panel" style={{ padding: 10 }}><div className="lbl">{label}</div>
    <div className="mono" style={{ fontSize: 22, color: 'var(--ink)' }}>{value}<span style={{ fontSize: 11, color: 'var(--muted)' }}> {unit}</span></div></div>;
}

export default function Teleop({ hidden }) {
  const [rows, setRows] = useState([]);           // the last KEEP rows received
  const [connected, setConnected] = useState(false);

  // Open the WebSocket once when the app starts; reconnect every 2 s if it drops.
  useEffect(() => {
    if (!location.protocol.startsWith('http')) return;   // page opened as a file: no server to talk to
    let ws, retry, stopped = false;
    function connect() {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      ws.onopen = () => setConnected(true);
      // new row in, oldest row out once we have more than KEEP
      ws.onmessage = e => setRows(prev => [...prev, JSON.parse(e.data)].slice(-KEEP));
      ws.onclose = () => { setConnected(false); if (!stopped) retry = setTimeout(connect, 2000); };
    }
    connect();
    return () => { stopped = true; clearTimeout(retry); ws.close(); };   // clean up if the component is removed
  }, []);

  const r = rows.at(-1);                          // newest row
  const bad = r && r.Speed > Core.SPEED_MAX;      // same 97 km/h glitch rule as the session view
  const x = rows.map(row => row.PacketID);

  return (
    <section className={'view' + (hidden ? ' hidden' : '')} style={{ flexDirection: 'column', padding: 16, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div className="cond" style={{ fontSize: 16, fontWeight: 600 }}>Live telemetry</div>
        <span style={{ fontSize: 12, color: connected ? C.accel : C.muted }}>{connected ? '● connected · receiving' : 'not connected · run npm start'}</span>
      </div>
      {r && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8 }}>
          <Tile label="Lap" value={r.Lap} unit="" />
          <Tile label="Speed" value={bad ? '—' : fmt(r.Speed, 0)} unit="km/h" />
          <Tile label="RPM" value={fmt(r.RPM, 0)} unit="" />
          <Tile label="Battery" value={fmt(r.BatTemp, 0)} unit="°C" />
          <Tile label="Motor" value={fmt(r.MotorTemp, 0)} unit="°C" />
          <Tile label="Volts" value={fmt(r.Volts, 1)} unit="V" />
          <Tile label="Gx / Gy" value={sgn(r.Gx) + ' / ' + sgn(r.Gy)} unit="g" />
        </div>
      )}
      <div className="panel" style={{ flex: 1, minHeight: 160 }}><div className="ph"><div className="lbl">Speed · km/h</div></div>
        <Plot style={{ flex: 1 }} layout={layout()} traces={[line(x, rows.map(row => row.Speed > Core.SPEED_MAX ? null : row.Speed), C.cy, 'Speed')]} /></div>
      <div className="panel" style={{ flex: 1, minHeight: 160 }}><div className="ph"><div className="lbl">G-forces · Gx Gy Gz</div></div>
        <Plot style={{ flex: 1 }} layout={layout()} traces={[line(x, rows.map(row => row.Gx), C.brake, 'Gx'), line(x, rows.map(row => row.Gy), C.corner, 'Gy'), line(x, rows.map(row => row.Gz), C.am, 'Gz')]} /></div>
    </section>
  );
}
