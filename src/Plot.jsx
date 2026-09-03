// Tiny wrapper that lets React components draw a Plotly chart.
// Usage: <Plot traces={[...]} layout={{...}} onClick={fn} />
import { useEffect, useRef, useState } from 'react';
import Plotly from 'plotly.js-dist-min';

const CONFIG = { displayModeBar: false };   // hide Plotly's toolbar

export default function Plot({ traces, layout, onClick, style }) {
  const box = useRef(null);                       // outer <div>: takes its size from the page layout
  const ref = useRef(null);                       // inner <div>: Plotly draws into this one
  const [size, setSize] = useState({ w: 0, h: 0 });

  // Watch the div's size. Plotly's own autosize misreads flex children, so we size it ourselves.
  useEffect(() => {
    const obs = new ResizeObserver(() => setSize({ w: box.current.clientWidth, h: box.current.clientHeight }));
    obs.observe(box.current);
    return () => obs.disconnect();                // stop watching when the chart is removed
  }, []);

  // Redraw whenever the data, layout or size changes. Plotly.react only updates what changed.
  useEffect(() => {
    const el = ref.current;
    if (!size.w || !size.h) return;               // hidden tab (0 px): nothing to draw yet
    Plotly.react(el, traces, { ...layout, autosize: false, width: size.w, height: size.h }, CONFIG).then(() => {
      el.removeAllListeners('plotly_click');      // replace the old click handler, do not stack them
      if (onClick) el.on('plotly_click', onClick);
    });
  }, [traces, layout, size, onClick]);

  // Free Plotly's memory when the component goes away
  useEffect(() => () => Plotly.purge(ref.current), []);

  // The inner div is absolutely positioned, so the chart can never push its box bigger
  // (otherwise: chart grows -> box grows -> chart grows again...).
  return (
    <div ref={box} className="plot" style={{ position: 'relative', ...style }}>
      <div ref={ref} style={{ position: 'absolute', inset: 0 }} />
    </div>
  );
}
