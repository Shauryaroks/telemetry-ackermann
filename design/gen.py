#!/usr/bin/env python3
"""Generates the four design artboards (.dc.html) from real LOG_03 data.
Re-run after editing; then seed + publish. ponytail: string templating, no jinja."""
import json, math, os
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open('/tmp/claude-1000/-home-shaurya-Projects-telemetry-ackermann/d08479c8-6b01-4eae-8d2f-e332ef65f42b/scratchpad/laps.json'))

# ---- tokens -------------------------------------------------------------
BG, SURF, SURF2 = '#0d0d0d', '#141414', '#1b1b1a'
INK, INK2, MUTED, GRID, AXIS = '#f4f3ee', '#c3c2b7', '#898781', '#242422', '#383835'
BORDER = 'rgba(255,255,255,0.10)'
CY, AM, MG, VI = '#1a9db0', '#c98500', '#d55181', '#9085e9'   # validated categorical
BRAKE, ACCEL, CORNER = '#ec835a', '#0ca30c', VI                 # region bands
CURSOR = '#f4f3ee'
FONT = "'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif"
MONO = "'JetBrains Mono', 'SF Mono', Menlo, Consolas, monospace"

HEAD = f"""<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Sans+Condensed:wght@500;600&family=JetBrains+Mono:wght@400;500&display=swap">
  <style>
    body {{ margin: 0; background: {BG}; color: {INK}; font-family: {FONT}; font-size: 13px; -webkit-font-smoothing: antialiased; }}
    a {{ color: {AM}; }} a:hover {{ color: #e09a1a; }}
    .mono {{ font-family: {MONO}; font-variant-numeric: tabular-nums; }}
    .cond {{ font-family: 'IBM Plex Sans Condensed', {FONT}; }}
    .lbl {{ font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: {MUTED}; font-weight: 500; }}
    .tick {{ font-family: {MONO}; font-size: 10px; fill: {MUTED}; }}
    .axis-title {{ font-family: {MONO}; font-size: 10px; fill: {INK2}; letter-spacing: 0.06em; }}
    input, button {{ font: inherit; }}
  </style>
</helmet>
"""
TAIL = "</x-dc>\n</body>\n</html>\n"
import re as _re
def fix_delta(html):
    # keep δ lowercase inside uppercase .lbl elements
    return _re.sub(r'(<[^>]*class="lbl"[^>]*>)([^<]*)', lambda m: m.group(1)+m.group(2).replace('δ','<span style="text-transform: none;">δ</span>'), html)

# ---- svg helpers --------------------------------------------------------
def path(xs, ys, x0, x1, y0, y1, W, H, ox=0, oy=0):
    """polyline path; None breaks the line (invalid samples)."""
    pts, out, pen = [], [], False
    for x, y in zip(xs, ys):
        if y is None: pen = False; continue
        px = ox + (x - x0) / (x1 - x0) * W
        py = oy + H - (y - y0) / (y1 - y0) * H
        out.append(('L' if pen else 'M') + f"{px:.1f},{py:.1f}"); pen = True
    return ' '.join(out)

def yticks(y0, y1, n, ox, oy, W, H, fmt=lambda v: f"{v:g}"):
    s = ''
    for i in range(n + 1):
        v = y0 + (y1 - y0) * i / n; py = oy + H - i / n * H
        s += f'<line x1="{ox}" y1="{py:.1f}" x2="{ox+W}" y2="{py:.1f}" stroke="{GRID}" stroke-width="1"></line>'
        s += f'<text class="tick" x="{ox-8}" y="{py+3.5:.1f}" text-anchor="end">{fmt(v)}</text>'
    return s

def xticks(x0, x1, n, ox, oy, W, H, fmt=lambda v: f"{v:g}"):
    s = ''
    for i in range(n + 1):
        v = x0 + (x1 - x0) * i / n; px = ox + i / n * W
        s += f'<text class="tick" x="{px:.1f}" y="{oy+H+16}" text-anchor="middle">{fmt(v)}</text>'
    return s

def panel_open(title, extra_html='', style=''):
    return (f'<div style="display: flex; flex-direction: column; background: {SURF}; border: 1px solid {BORDER}; border-radius: 4px; {style}">'
            f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 14px 6px 14px;">'
            f'<div class="lbl">{title}</div>{extra_html}</div>')
def panel_close(): return '</div>'

def swatch(c): return f'<span style="display: inline-block; width: 10px; height: 10px; border-radius: 2px; background: {c};"></span>'
def legend(items):
    s = '<div style="display: flex; gap: 14px; align-items: center;">'
    for c, t in items:
        s += f'<div style="display: flex; gap: 6px; align-items: center; font-size: 11px; color: {INK2};">{swatch(c)}<span>{t}</span></div>'
    return s + '</div>'

# ---- chrome -------------------------------------------------------------
def icon(name):
    P = {'upload': '<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>',
         'sliders': '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
         'export': '<path d="M12 3v12M8 11l4 4 4-4M4 21h16"/>',
         'play': '<path d="M6 4l14 8-14 8z"/>',
         'chev': '<path d="M9 6l6 6-6 6"/>',
         'cursor': '<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="3"/>'}
    return f'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">{P[name]}</svg>'

def topbar(active):
    def tab(name, on):
        st = (f'color: {INK}; border-bottom: 2px solid {AM};' if on else f'color: {MUTED}; border-bottom: 2px solid transparent;')
        return f'<div class="cond" style="padding: 15px 4px 13px 4px; font-size: 14px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; {st}">{name}</div>'
    return (f'<div style="display: flex; align-items: center; height: 48px; padding: 0 20px; gap: 32px; background: {SURF}; border-bottom: 1px solid {BORDER};">'
            f'<div style="display: flex; align-items: baseline; gap: 10px;"><div class="cond" style="font-size: 18px; font-weight: 600; letter-spacing: 0.18em;">OORJA</div>'
            f'<div class="lbl" style="letter-spacing: 0.12em;">Vehicle System</div></div>'
            f'<div style="display: flex; gap: 24px;">{tab("Telemetry", active=="tel")}{tab("Ackermann", active=="ack")}</div>'
            f'<div style="flex-grow: 1;"></div>'
            f'<div class="mono" style="font-size: 11px; color: {INK2};">LOG_03.CSV · 12,759 samples · 1 Hz</div>'
            f'<button style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; background: {SURF2}; color: {INK}; border: 1px solid {BORDER}; border-radius: 3px; font-size: 12px;">{icon("upload")}Load CSV</button>'
            f'</div>')

def stat(label, value, unit='', color=INK, size=22):
    return (f'<div style="display: flex; flex-direction: column; gap: 2px;">'
            f'<div class="lbl">{label}</div>'
            f'<div style="display: flex; align-items: baseline; gap: 4px;"><span class="mono" style="font-size: {size}px; font-weight: 500; color: {color};">{value}</span>'
            f'<span class="mono" style="font-size: 11px; color: {MUTED};">{unit}</span></div></div>')

# =========================================================================
# 1. Main — telemetry session view
# =========================================================================
def telemetry():
    lap = D['2']; n = len(lap['t']); xs = list(range(n))
    W, ox = 820, 52
    ci = 118                                                  # cursor sample
    cx = ox + ci / (n - 1) * W
    def chart(title, series, y0, y1, H, ytfmt, legend_items=None, show_x=False, bands=False):
        oy = 10; svgH = H + oy + (26 if show_x else 10)
        s = f'<svg width="100%" viewBox="0 0 {ox+W+16} {svgH}" preserveAspectRatio="none" style="display: block;">'
        if bands:
            for a, b, c in [(0, 22, ACCEL), (60, 74, BRAKE), (74, 96, CORNER), (150, 166, BRAKE), (168, 200, CORNER)]:
                s += f'<rect x="{ox+a/(n-1)*W:.1f}" y="{oy}" width="{(b-a)/(n-1)*W:.1f}" height="{H}" fill="{c}" opacity="0.10"></rect>'
        s += yticks(y0, y1, 4, ox, oy, W, H, ytfmt)
        s += f'<line x1="{ox}" y1="{oy+H}" x2="{ox+W}" y2="{oy+H}" stroke="{AXIS}" stroke-width="1"></line>'
        if show_x: s += xticks(0, n - 1, 8, ox, oy, W, H, lambda v: f"{v:.0f}")
        for ys, c in series:
            s += f'<path d="{path(xs, ys, 0, n-1, y0, y1, W, H, ox, oy)}" fill="none" stroke="{c}" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"></path>'
        s += f'<line x1="{cx:.1f}" y1="{oy}" x2="{cx:.1f}" y2="{oy+H}" stroke="{CURSOR}" stroke-width="1" stroke-dasharray="3 3" opacity="0.8"></line>'
        for ys, c in series:
            v = ys[ci]
            if v is None: continue
            py = oy + H - (v - y0) / (y1 - y0) * H
            s += f'<circle cx="{cx:.1f}" cy="{py:.1f}" r="4" fill="{c}" stroke="{SURF}" stroke-width="2"></circle>'
        s += '</svg>'
        return panel_open(title, legend(legend_items) if legend_items else '') + f'<div style="padding: 0 8px 4px 8px;">{s}</div>' + panel_close()

    charts = (chart('Speed · km/h', [(lap['sp'], CY)], 0, 100, 210, lambda v: f"{v:.0f}", bands=True,
                    legend_items=[(ACCEL, 'Acceleration'), (BRAKE, 'Braking'), (CORNER, 'Cornering')])
              + chart('RPM', [(lap['rpm'], CY)], 0, 2000, 140, lambda v: f"{v:.0f}")
              + chart('Acceleration · g', [(lap['gx'], CY), (lap['gy'], AM), (lap['gz'], MG)], -1.2, 0.6, 210, lambda v: f"{v:.1f}",
                      legend_items=[(CY, 'Gx longitudinal'), (AM, 'Gy lateral'), (MG, 'Gz vertical')], show_x=True))

    # left rail
    lapsrows = ''
    for L, dur, on, c in [(1, 32, False, None), (2, 229, True, CY), (3, 56, False, None), (4, 174, False, None), (5, 214, True, AM), (6, 87, False, None), (7, 61, False, None), (8, 219, True, MG)]:
        box = (f'<span style="display: inline-block; width: 12px; height: 12px; border-radius: 2px; background: {c};"></span>' if on
               else f'<span style="display: inline-block; width: 12px; height: 12px; border-radius: 2px; border: 1px solid {AXIS}; box-sizing: border-box;"></span>')
        bg = f'background: {SURF2};' if L == 2 else ''
        lapsrows += (f'<div style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: 3px; {bg}">{box}'
                     f'<span style="flex-grow: 1; font-weight: 500; color: {INK if on else INK2};">Lap {L}</span>'
                     f'<span class="mono" style="font-size: 11px; color: {MUTED};">{dur} s</span></div>')
    seg = lambda a, b: (f'<div style="display: flex; background: {BG}; border: 1px solid {BORDER}; border-radius: 3px; padding: 2px;">'
                        f'<div style="flex-grow: 1; text-align: center; padding: 5px 0; border-radius: 2px; background: {SURF2}; font-size: 12px; font-weight: 500;">{a}</div>'
                        f'<div style="flex-grow: 1; text-align: center; padding: 5px 0; font-size: 12px; color: {MUTED};">{b}</div></div>')
    rail = (f'<div style="display: flex; flex-direction: column; gap: 18px; width: 232px; padding: 16px; background: {SURF}; border-right: 1px solid {BORDER};">'
            f'<div style="display: flex; flex-direction: column; gap: 8px;"><div class="lbl">X axis</div>{seg("Time", "Distance")}</div>'
            f'<div style="display: flex; flex-direction: column; gap: 4px;"><div class="lbl" style="padding: 0 10px 6px 10px;">Laps · select to overlay</div>{lapsrows}</div>'
            f'<div style="flex-grow: 1;"></div>'
            f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 10px; border: 1px solid {BORDER}; border-radius: 3px;">'
            f'<div class="lbl">Validation</div><div style="font-size: 12px; color: {INK2}; line-height: 1.45;">Speed &gt; 97 km/h rejected · <span class="mono">20</span> samples dropped</div></div>'
            f'</div>')

    # right panel
    v = lambda k: lap[k][ci]
    right = (f'<div style="display: flex; flex-direction: column; gap: 16px; width: 260px; padding: 16px; background: {SURF}; border-left: 1px solid {BORDER};">'
             + panel_open('Cursor', f'<span class="mono" style="font-size: 11px; color: {MUTED};">t = {ci} s</span>', 'border: none; background: transparent;')
             + f'<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; padding: 4px 14px 8px 14px;">'
             + stat('Speed', f"{v('sp'):.0f}", 'km/h', CY) + stat('RPM', f"{v('rpm'):.0f}", '')
             + stat('Gx', f"{v('gx'):+.2f}", 'g') + stat('Gy', f"{v('gy'):+.2f}", 'g')
             + stat('Gz', f"{v('gz'):+.2f}", 'g') + stat('Distance', f"{lap['d'][ci]:.0f}", 'm')
             + '</div>' + panel_close()
             + f'<div style="height: 1px; background: {BORDER};"></div>'
             + panel_open('Lap 2 · summary', '', 'border: none; background: transparent;')
             + f'<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; padding: 4px 14px 8px 14px;">'
             + stat('Max speed', f"{lap['stats']['vmax']:.0f}", 'km/h') + stat('Avg speed', f"{lap['stats']['vavg']:.1f}", 'km/h')
             + stat('Max accel', f"+{lap['stats']['gxmax']:.2f}", 'g') + stat('Max braking', f"{lap['stats']['gxmin']:.2f}", 'g')
             + stat('Max lateral', f"{lap['stats']['gymax']:.2f}", 'g') + stat('Max RPM', f"{lap['stats']['rpmmax']:.0f}", '')
             + '</div>' + panel_close()
             + f'<div style="flex-grow: 1;"></div>'
             + f'<button style="display: flex; align-items: center; justify-content: center; gap: 8px; height: 34px; background: transparent; color: {INK2}; border: 1px solid {BORDER}; border-radius: 3px; font-size: 12px;">{icon("export")}Export lap report</button>'
             + '</div>')

    # scrubber
    scrub = (f'<div style="display: flex; align-items: center; gap: 14px; height: 44px; padding: 0 20px; background: {SURF}; border-top: 1px solid {BORDER};">'
             f'<div style="display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border: 1px solid {BORDER}; border-radius: 3px; color: {INK2};">{icon("play")}</div>'
             f'<span class="mono" style="font-size: 11px; color: {MUTED};">0 s</span>'
             f'<div style="position: relative; flex-grow: 1; height: 4px; background: {AXIS}; border-radius: 2px;">'
             f'<div style="position: absolute; left: 0; top: 0; height: 4px; width: {ci/(n-1)*100:.1f}%; background: {AM}; border-radius: 2px;"></div>'
             f'<div style="position: absolute; left: calc({ci/(n-1)*100:.1f}% - 7px); top: -5px; width: 14px; height: 14px; border-radius: 7px; background: {INK}; border: 2px solid {BG};"></div></div>'
             f'<span class="mono" style="font-size: 11px; color: {MUTED};">{n-1} s</span>'
             f'<span class="mono" style="font-size: 12px; color: {INK}; min-width: 64px; text-align: right;">{ci} s</span></div>')

    body = (f'<div style="display: flex; flex-direction: column; width: 1440px; height: 900px; background: {BG}; overflow: hidden;">'
            + topbar('tel')
            + f'<div style="display: flex; flex-grow: 1; min-height: 0;">{rail}'
            + f'<div style="display: flex; flex-direction: column; flex-grow: 1; gap: 10px; padding: 14px 14px 10px 14px; min-width: 0;">{charts}</div>{right}</div>'
            + scrub + '</div>')
    return HEAD + body + TAIL

# =========================================================================
# 2. Lap compare — overlay
# =========================================================================
def compare():
    W, ox = 1060, 52
    sel = [('2', CY), ('5', AM), ('8', MG)]
    dmax = 3900
    def overlay(title, key, y0, y1, H, ytfmt, show_x=False):
        oy = 10; svgH = H + oy + (26 if show_x else 10)
        s = f'<svg width="100%" viewBox="0 0 {ox+W+16} {svgH}" preserveAspectRatio="none" style="display: block;">'
        s += yticks(y0, y1, 4, ox, oy, W, H, ytfmt)
        s += f'<line x1="{ox}" y1="{oy+H}" x2="{ox+W}" y2="{oy+H}" stroke="{AXIS}" stroke-width="1"></line>'
        if show_x: s += xticks(0, dmax, 6, ox, oy, W, H, lambda v: f"{v:.0f}")
        for L, c in sel:
            lap = D[L]
            s += f'<path d="{path(lap["d"], lap[key], 0, dmax, y0, y1, W, H, ox, oy)}" fill="none" stroke="{c}" stroke-width="1.75" stroke-linejoin="round" opacity="0.95"></path>'
        s += '</svg>'
        return panel_open(title, legend([(c, f'Lap {L}') for L, c in sel])) + f'<div style="padding: 0 8px 4px 8px;">{s}</div>' + panel_close()

    charts = overlay('Speed vs distance · km/h', 'sp', 0, 100, 205, lambda v: f"{v:.0f}") + overlay('RPM vs distance', 'rpm', 0, 2000, 140, lambda v: f"{v:.0f}", show_x=True)

    # comparison table
    cols = ['Lap', 'Samples', 'Distance', 'Max speed', 'Avg speed', 'Max accel', 'Max brake', 'Max lat']
    head = ''.join(f'<div class="lbl" style="padding: 8px 12px; text-align: {"left" if i==0 else "right"};">{c}</div>' for i, c in enumerate(cols))
    rows = ''
    for L, c in sel:
        st = D[L]['stats']
        cells = [f'<div style="display: flex; align-items: center; gap: 8px; padding: 9px 12px;">{swatch(c)}<span style="font-weight: 500;">Lap {L}</span></div>']
        for val in [len(D[L]['t']), f"{st['dist']} m", f"{st['vmax']:.0f} km/h", f"{st['vavg']:.1f} km/h", f"+{st['gxmax']:.2f} g", f"{st['gxmin']:.2f} g", f"{st['gymax']:.2f} g"]:
            cells.append(f'<div class="mono" style="padding: 9px 12px; text-align: right; font-size: 12px;">{val}</div>')
        rows += ''.join(cells)
    table = (panel_open('Lap statistics', f'<span style="font-size: 11px; color: {MUTED};">Best in each column highlighted in the app</span>')
             + f'<div style="display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); padding: 0 6px 8px 6px;">{head}{rows}</div>' + panel_close())

    body = (f'<div style="display: flex; flex-direction: column; width: 1440px; height: 900px; background: {BG}; overflow: hidden;">'
            + topbar('tel')
            + f'<div style="display: flex; align-items: center; gap: 16px; padding: 12px 20px 0 20px;">'
            + f'<div class="cond" style="font-size: 16px; font-weight: 600;">Lap comparison</div>'
            + f'<div style="display: flex; gap: 8px;">' + ''.join(f'<div style="display: flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid {BORDER}; border-radius: 12px; font-size: 12px;">{swatch(c)}Lap {L}<span style="color: {MUTED};">×</span></div>' for L, c in sel)
            + f'<div style="display: flex; align-items: center; padding: 4px 10px; border: 1px dashed {AXIS}; border-radius: 12px; font-size: 12px; color: {MUTED};">+ add lap</div></div>'
            + f'<div style="flex-grow: 1;"></div><span class="mono" style="font-size: 11px; color: {MUTED};">X axis · distance (m), integrated from speed</span></div>'
            + f'<div style="display: flex; flex-direction: column; flex-grow: 1; gap: 10px; padding: 12px 20px 16px 20px; min-height: 0;">{charts}{table}</div></div>')
    return HEAD + body + TAIL

# =========================================================================
# Ackermann helpers
# =========================================================================
L_MM, W_MM = 1060, 750
def ideal(di, L=L_MM, w=W_MM):
    return math.degrees(math.atan(1 / (w / L + 1 / math.tan(math.radians(di)))))
ACT_I = list(range(1, 46))
ACT_O = [0.99, 1.97, 2.94, 3.89, 4.83, 5.75, 6.66, 7.56, 8.44, 9.31, 10.17, 11.01, 11.84, 12.66, 13.46, 14.25, 15.02, 15.77, 16.51, 17.23, 17.94, 18.63, 19.3, 19.95, 20.58, 21.19, 21.78, 22.35, 22.9, 23.42, 23.91, 24.38, 24.82, 25.22, 25.6, 25.94, 26.25, 26.51, 26.73, 26.91, 27.04, 27.11, 27.12, 27.05, 26.91]
DEV = [o - ideal(i) for i, o in zip(ACT_I, ACT_O)]

def slider(label, value, unit, lo, hi, frac):
    return (f'<div style="display: flex; flex-direction: column; gap: 8px;">'
            f'<div style="display: flex; justify-content: space-between; align-items: baseline;"><span class="lbl">{label}</span>'
            f'<span class="mono" style="font-size: 14px; color: {INK}; background: {BG}; border: 1px solid {BORDER}; border-radius: 3px; padding: 3px 8px;">{value} <span style="color: {MUTED}; font-size: 11px;">{unit}</span></span></div>'
            f'<div style="position: relative; height: 4px; background: {AXIS}; border-radius: 2px;">'
            f'<div style="position: absolute; left: 0; top: 0; height: 4px; width: {frac*100:.0f}%; background: {AM}; border-radius: 2px;"></div>'
            f'<div style="position: absolute; left: calc({frac*100:.0f}% - 7px); top: -5px; width: 14px; height: 14px; border-radius: 7px; background: {INK}; border: 2px solid {SURF};"></div></div>'
            f'<div style="display: flex; justify-content: space-between;"><span class="mono" style="font-size: 10px; color: {MUTED};">{lo}</span><span class="mono" style="font-size: 10px; color: {MUTED};">{hi}</span></div></div>')

def ack_plot(W, H, ox, oy, series, points, show_actual=False):
    """δi vs δo square plot 0–45."""
    s = f'<svg width="100%" viewBox="0 0 {ox+W+20} {oy+H+34}" style="display: block;">'
    for i in range(0, 46, 5):
        px = ox + i / 45 * W; py = oy + H - i / 45 * H
        s += f'<line x1="{px:.1f}" y1="{oy}" x2="{px:.1f}" y2="{oy+H}" stroke="{GRID}"></line><line x1="{ox}" y1="{py:.1f}" x2="{ox+W}" y2="{py:.1f}" stroke="{GRID}"></line>'
        s += f'<text class="tick" x="{px:.1f}" y="{oy+H+16}" text-anchor="middle">{i}</text><text class="tick" x="{ox-8}" y="{py+3.5:.1f}" text-anchor="end">{i}</text>'
    s += f'<line x1="{ox}" y1="{oy+H}" x2="{ox+W}" y2="{oy+H}" stroke="{AXIS}"></line><line x1="{ox}" y1="{oy}" x2="{ox}" y2="{oy+H}" stroke="{AXIS}"></line>'
    s += f'<path d="{path([0,45],[0,45],0,45,0,45,W,H,ox,oy)}" stroke="{AXIS}" stroke-dasharray="4 4" fill="none"></path>'
    s += f'<text class="tick" x="{ox+W-4}" y="{oy+H-W*0.96+2}" text-anchor="end" opacity="0.7">parallel steer</text>'
    for xs, ys, c, w, dash in series:
        s += f'<path d="{path(xs, ys, 0, 45, 0, 45, W, H, ox, oy)}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linejoin="round"{dash}></path>'
    for x, y, c, lab in points:
        px = ox + x / 45 * W; py = oy + H - y / 45 * H
        s += f'<line x1="{px:.1f}" y1="{oy}" x2="{px:.1f}" y2="{oy+H}" stroke="{CURSOR}" stroke-dasharray="3 3" opacity="0.5"></line>'
        s += f'<circle cx="{px:.1f}" cy="{py:.1f}" r="5" fill="{c}" stroke="{SURF}" stroke-width="2"></circle>'
        if lab: s += f'<text class="tick" x="{px+10:.1f}" y="{py-8:.1f}" fill="{INK}" font-size="11">{lab}</text>'
    s += f'<text class="axis-title" x="{ox+W/2}" y="{oy+H+32}" text-anchor="middle">INNER WHEEL ANGLE δi (deg)</text>'
    s += f'<text class="axis-title" transform="translate(14,{oy+H/2}) rotate(-90)" text-anchor="middle">OUTER WHEEL ANGLE δo (deg)</text>'
    return s + '</svg>'

def car_schematic(di, do, size=230):
    """Top-view bicycle-ish geometry: 4 wheels, steered fronts, turn-centre rays."""
    L, w = L_MM, W_MM; sc = size / 1400
    cx, cy = size / 2 + 10, size / 2 + 20
    fx = lambda x: cx + x * sc; fy = lambda y: cy - y * sc
    s = f'<svg width="{size+20}" height="{size+40}" viewBox="0 0 {size+20} {size+40}" style="display: block;">'
    # chassis
    s += f'<rect x="{fx(-w/2)}" y="{fy(L/2)}" width="{w*sc}" height="{L*sc}" fill="none" stroke="{AXIS}" stroke-dasharray="3 3"></rect>'
    def wheel(x, y, ang, c):
        return f'<rect x="-6" y="-16" width="12" height="32" rx="2" fill="{c}" transform="translate({fx(x):.1f},{fy(y):.1f}) rotate({-ang:.1f})"></rect>'
    s += wheel(-w/2, -L/2, 0, AXIS) + wheel(w/2, -L/2, 0, AXIS)
    s += wheel(-w/2, L/2, di, AM) + wheel(w/2, L/2, do, CY)  # inner = left (turning left)
    # turn centre on rear axle line
    R = L / math.tan(math.radians(di)); tcx = -w/2 - R
    if abs(tcx * sc) < 420:
        s += f'<line x1="{fx(-w/2):.1f}" y1="{fy(L/2):.1f}" x2="{fx(tcx):.1f}" y2="{fy(-L/2):.1f}" stroke="{AM}" stroke-width="1" opacity="0.6"></line>'
        s += f'<line x1="{fx(w/2):.1f}" y1="{fy(L/2):.1f}" x2="{fx(tcx):.1f}" y2="{fy(-L/2):.1f}" stroke="{CY}" stroke-width="1" opacity="0.6"></line>'
        s += f'<circle cx="{fx(tcx):.1f}" cy="{fy(-L/2):.1f}" r="3" fill="{INK}"></circle>'
    s += f'<text class="tick" x="{fx(0)}" y="{fy(-L/2)+26}" text-anchor="middle" fill="{INK2}">turn centre on rear axle</text>'
    return s + '</svg>'

# =========================================================================
# 3. Ackermann — ideal mode
# =========================================================================
def ack_ideal():
    di = 20; do = ideal(di)
    xs = [i / 2 for i in range(2, 91)]; ys = [ideal(x) for x in xs]
    left = (f'<div style="display: flex; flex-direction: column; gap: 24px; width: 340px; padding: 20px; background: {SURF}; border-right: 1px solid {BORDER};">'
            f'<div style="display: flex; flex-direction: column; gap: 4px;"><div class="cond" style="font-size: 16px; font-weight: 600;">Vehicle geometry</div>'
            f'<div style="font-size: 12px; color: {MUTED};">OORJA defaults · drag or type</div></div>'
            + slider('Wheelbase L', L_MM, 'mm', 900, 1300, (L_MM-900)/400)
            + slider('Track / kingpin w', W_MM, 'mm', 450, 1050, (W_MM-450)/600)
            + f'<div style="height: 1px; background: {BORDER};"></div>'
            + slider('Inner wheel angle δi', di, 'deg', 1, 45, (di-1)/44)
            + f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 16px; background: {BG}; border: 1px solid {BORDER}; border-radius: 4px;">'
            + f'<div class="lbl">Ideal outer angle δo</div>'
            + f'<div style="display: flex; align-items: baseline; gap: 6px;"><span class="mono" style="font-size: 40px; font-weight: 500; color: {INK};">{do:.2f}</span><span class="mono" style="font-size: 14px; color: {MUTED};">deg</span></div>'
            + f'<div class="mono" style="font-size: 11px; color: {MUTED}; line-height: 1.6;">cot δo = w/L + cot δi<br>w/L = {W_MM/L_MM:.4f} · Δ = {di-do:.2f}°</div></div>'
            + f'<div style="flex-grow: 1;"></div>'
            + f'<div style="display: flex; flex-direction: column; gap: 8px;"><div class="lbl">Derived</div>'
            + f'<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;">'
            + stat('Turn radius', f"{L_MM/math.tan(math.radians(di))/1000:.2f}", 'm', INK, 18) + stat('Centre offset', f"{(L_MM/math.tan(math.radians(di))+W_MM/2)/1000:.2f}", 'm', INK, 18) + '</div></div>'
            + '</div>')
    mode = (f'<div style="display: flex; background: {BG}; border: 1px solid {BORDER}; border-radius: 3px; padding: 2px;">'
            f'<div style="padding: 5px 14px; border-radius: 2px; background: {SURF2}; font-size: 12px; font-weight: 500;">Ideal</div>'
            f'<div style="padding: 5px 14px; font-size: 12px; color: {MUTED};">Ideal vs actual</div></div>')
    plot = ack_plot(560, 560, 60, 20, [(xs, ys, INK, 2, '')], [(di, do, AM, f'δi {di}° → δo {do:.2f}°')])
    center = (f'<div style="display: flex; flex-direction: column; flex-grow: 1; gap: 12px; padding: 16px 20px;">'
              f'<div style="display: flex; align-items: center; gap: 16px;"><div class="cond" style="font-size: 16px; font-weight: 600;">Ackermann steering geometry</div>{mode}<div style="flex-grow: 1;"></div>{legend([(INK, "Ideal Ackermann curve"), (AM, "Operating point")])}</div>'
              f'<div style="display: flex; gap: 12px; flex-grow: 1; min-height: 0;">'
              + panel_open('Inner vs outer wheel angle', '', 'flex-grow: 1; min-width: 0;') + f'<div style="padding: 0 8px 4px 8px; max-width: 660px;">{plot}</div>' + panel_close()
              + f'<div style="display: flex; flex-direction: column; gap: 12px; width: 300px;">'
              + panel_open('Top view · δi 20°') + f'<div style="display: flex; justify-content: center; padding: 4px 8px 8px 8px;">{car_schematic(di, do)}</div>' + panel_close()
              + panel_open('Reference table') + f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 0 14px 10px 14px; font-size: 12px;">'
              + f'<div class="lbl" style="padding: 4px 0;">δi</div><div class="lbl" style="padding: 4px 0; text-align: right;">δo</div><div class="lbl" style="padding: 4px 0; text-align: right;">δi − δo</div>'
              + ''.join(f'<div class="mono" style="padding: 4px 0; color: {INK2};">{i}°</div><div class="mono" style="padding: 4px 0; text-align: right;">{ideal(i):.2f}°</div><div class="mono" style="padding: 4px 0; text-align: right; color: {MUTED};">{i-ideal(i):.2f}°</div>' for i in [5, 10, 15, 20, 25, 30, 35, 40, 45])
              + '</div>' + panel_close()
              + '</div></div></div>')
    body = (f'<div style="display: flex; flex-direction: column; width: 1440px; height: 900px; background: {BG}; overflow: hidden;">' + topbar('ack')
            + f'<div style="display: flex; flex-grow: 1; min-height: 0;">{left}{center}</div></div>')
    return HEAD + body + TAIL

# =========================================================================
# 4. Ackermann — ideal vs actual
# =========================================================================
def ack_actual():
    si = 20; ideal_o = ideal(si); act_o = ACT_O[si-1]; dev = act_o - ideal_o
    rmin, rmax = 0, 45
    k = max(range(len(DEV)), key=lambda j: abs(DEV[j]) if rmin <= ACT_I[j] <= rmax else -1)
    xs = [i / 2 for i in range(2, 91)]; ys = [ideal(x) for x in xs]
    mode = (f'<div style="display: flex; background: {BG}; border: 1px solid {BORDER}; border-radius: 3px; padding: 2px;">'
            f'<div style="padding: 5px 14px; font-size: 12px; color: {MUTED};">Ideal</div>'
            f'<div style="padding: 5px 14px; border-radius: 2px; background: {SURF2}; font-size: 12px; font-weight: 500;">Ideal vs actual</div></div>')
    main = ack_plot(440, 440, 56, 16, [(xs, ys, INK, 2, ''), (ACT_I, ACT_O, CY, 2, '')], [(si, act_o, AM, f'actual {act_o:.2f}°')])
    # deviation plot
    W, H, ox, oy = 440, 440, 56, 16; y0, y1 = -4, 3
    d = f'<svg width="100%" viewBox="0 0 {ox+W+20} {oy+H+34}" style="display: block;">'
    d += yticks(y0, y1, 14, ox, oy, W, H, lambda v: f"{v:+.1f}" if abs(v - round(v)) < 0.01 else '')
    for i in range(0, 46, 5):
        px = ox + i / 45 * W
        d += f'<line x1="{px:.1f}" y1="{oy}" x2="{px:.1f}" y2="{oy+H}" stroke="{GRID}"></line><text class="tick" x="{px:.1f}" y="{oy+H+16}" text-anchor="middle">{i}</text>'
    zy = oy + H - (0 - y0) / (y1 - y0) * H
    d += f'<line x1="{ox}" y1="{zy:.1f}" x2="{ox+W}" y2="{zy:.1f}" stroke="{INK2}" stroke-dasharray="4 4" opacity="0.6"></line>'
    # range shading
    d += f'<rect x="{ox+rmin/45*W:.1f}" y="{oy}" width="{(rmax-rmin)/45*W:.1f}" height="{H}" fill="{AM}" opacity="0.05"></rect>'
    d += f'<path d="{path(ACT_I, DEV, 0, 45, y0, y1, W, H, ox, oy)}" fill="none" stroke="{CY}" stroke-width="2" stroke-linejoin="round"></path>'
    mx = ox + ACT_I[k] / 45 * W; my = oy + H - (DEV[k] - y0) / (y1 - y0) * H
    d += f'<path d="M{mx-6},{my-6}L{mx+6},{my+6}M{mx+6},{my-6}L{mx-6},{my+6}" stroke="{BRAKE}" stroke-width="2.5"></path>'
    d += f'<text class="tick" x="{mx-10:.1f}" y="{my-10:.1f}" text-anchor="end" fill="{INK}" font-size="11">max {DEV[k]:+.2f}° @ {ACT_I[k]}°</text>'
    sx = ox + si / 45 * W; sy = oy + H - (dev - y0) / (y1 - y0) * H
    d += f'<line x1="{sx:.1f}" y1="{oy}" x2="{sx:.1f}" y2="{oy+H}" stroke="{CURSOR}" stroke-dasharray="3 3" opacity="0.5"></line>'
    d += f'<circle cx="{sx:.1f}" cy="{sy:.1f}" r="5" fill="{AM}" stroke="{SURF}" stroke-width="2"></circle>'
    d += f'<text class="axis-title" x="{ox+W/2}" y="{oy+H+32}" text-anchor="middle">INNER WHEEL ANGLE δi (deg)</text>'
    d += f'<text class="axis-title" transform="translate(14,{oy+H/2}) rotate(-90)" text-anchor="middle">Δδo = ACTUAL − IDEAL (deg)</text></svg>'

    plots = (f'<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; flex-grow: 1; min-height: 0;">'
             + panel_open('Inner vs outer wheel angle', legend([(INK, 'Ideal'), (CY, 'Actual geometry'), (AM, 'Scrubber')])) + f'<div style="padding: 0 8px 4px 8px;">{main}</div>' + panel_close()
             + panel_open('Ackermann deviation', legend([(CY, 'Δδo'), (BRAKE, 'Max |Δ| in range')])) + f'<div style="padding: 0 8px 4px 8px;">{d}</div>' + panel_close()
             + '</div>')
    # scrubber + readouts
    scrub = (f'<div style="display: flex; align-items: center; gap: 16px; padding: 12px 16px; background: {SURF}; border: 1px solid {BORDER}; border-radius: 4px;">'
             f'<div class="lbl" style="white-space: nowrap;">Scrub δi</div>'
             f'<div style="position: relative; flex-grow: 1; height: 4px; background: {AXIS}; border-radius: 2px;">'
             f'<div style="position: absolute; left: 0; top: 0; height: 4px; width: {si/45*100:.1f}%; background: {AM}; border-radius: 2px;"></div>'
             f'<div style="position: absolute; left: calc({si/45*100:.1f}% - 7px); top: -5px; width: 14px; height: 14px; border-radius: 7px; background: {INK}; border: 2px solid {SURF};"></div></div>'
             f'<span class="mono" style="font-size: 12px; min-width: 40px; text-align: right;">{si}.0°</span></div>')
    readouts = (f'<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px;">'
                + ''.join(f'<div style="display: flex; flex-direction: column; gap: 4px; padding: 12px 16px; background: {SURF}; border: 1px solid {BORDER}; border-radius: 4px; border-top: 2px solid {c};">{stat(l, v, "deg", INK, 26)}</div>'
                          for l, v, c in [('Inner angle δi', f'{si:.1f}', AM), ('Ideal outer δo', f'{ideal_o:.2f}', INK), ('Actual outer δo', f'{act_o:.2f}', CY), ('Deviation Δδo', f'{dev:+.2f}', BRAKE if abs(dev) > 1 else INK)])
                + '</div>')
    inp = lambda v: f'<span class="mono" style="font-size: 13px; padding: 5px 10px; background: {BG}; border: 1px solid {BORDER}; border-radius: 3px; min-width: 36px; text-align: center;">{v}</span>'
    rng = (f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 16px; background: {SURF}; border: 1px solid {BORDER}; border-radius: 4px;">'
           f'<div class="lbl">Max deviation search range δi</div>{inp(rmin)}<span style="color: {MUTED};">to</span>{inp(rmax)}<span class="mono" style="font-size: 11px; color: {MUTED};">deg</span>'
           f'<div style="flex-grow: 1;"></div>'
           f'<div style="display: flex; align-items: baseline; gap: 8px;"><span class="lbl">Max deviation</span><span class="mono" style="font-size: 20px; font-weight: 500; color: {BRAKE};">{DEV[k]:+.2f}°</span><span class="mono" style="font-size: 12px; color: {INK2};">at δi = {ACT_I[k]}°</span></div></div>')
    # right: editable table
    trows = ''.join(f'<div class="mono" style="padding: 5px 8px; color: {INK2}; {"background: "+SURF2+";" if i==si else ""}">{i}</div>'
                    f'<div class="mono" style="padding: 5px 8px; text-align: right; border-bottom: 1px solid {GRID}; {"background: "+SURF2+";" if i==si else ""}">{o:.2f}</div>'
                    f'<div class="mono" style="padding: 5px 8px; text-align: right; color: {MUTED}; {"background: "+SURF2+";" if i==si else ""}">{v:+.2f}</div>'
                    for i, o, v in zip(ACT_I, ACT_O, DEV) if i <= 24)
    table = (f'<div style="display: flex; flex-direction: column; width: 250px; background: {SURF}; border-left: 1px solid {BORDER};">'
             f'<div style="display: flex; flex-direction: column; gap: 4px; padding: 16px 16px 10px 16px;"><div class="cond" style="font-size: 14px; font-weight: 600;">Actual steering data</div>'
             f'<div style="font-size: 11px; color: {MUTED}; line-height: 1.5;">45 points from the MATLAB model. Click a cell to edit; paste a column to replace.</div></div>'
             f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 0 8px; font-size: 12px;">'
             f'<div class="lbl" style="padding: 6px 8px;">δi</div><div class="lbl" style="padding: 6px 8px; text-align: right;">δo act</div><div class="lbl" style="padding: 6px 8px; text-align: right;">Δ</div>{trows}</div>'
             f'<div style="padding: 6px 16px; font-size: 11px; color: {MUTED};">… 21 more rows</div>'
             f'<div style="flex-grow: 1;"></div>'
             f'<div style="display: flex; gap: 8px; padding: 12px 16px;"><button style="flex-grow: 1; height: 32px; background: {SURF2}; color: {INK}; border: 1px solid {BORDER}; border-radius: 3px; font-size: 12px;">Reset to MATLAB</button>'
             f'<button style="flex-grow: 1; height: 32px; background: transparent; color: {INK2}; border: 1px solid {BORDER}; border-radius: 3px; font-size: 12px;">Import CSV</button></div></div>')
    center = (f'<div style="display: flex; flex-direction: column; flex-grow: 1; gap: 12px; padding: 16px 20px; min-width: 0;">'
              f'<div style="display: flex; align-items: center; gap: 16px;"><div class="cond" style="font-size: 16px; font-weight: 600;">Ackermann steering geometry</div>{mode}<div style="flex-grow: 1;"></div>'
              f'<span class="mono" style="font-size: 11px; color: {MUTED};">L = {L_MM} mm · w = {W_MM} mm</span></div>'
              f'{plots}{scrub}{readouts}{rng}</div>')
    body = (f'<div style="display: flex; flex-direction: column; width: 1440px; height: 900px; background: {BG}; overflow: hidden;">' + topbar('ack')
            + f'<div style="display: flex; flex-grow: 1; min-height: 0;">{center}{table}</div></div>')
    return HEAD + body + TAIL

# =========================================================================
files = {'Main.dc.html': telemetry(), 'LapCompare.dc.html': compare(), 'AckermannIdeal.dc.html': ack_ideal(), 'AckermannActual.dc.html': ack_actual()}
for name, html in files.items():
    open(os.path.join(HERE, name), 'w').write(fix_delta(html))
canvas = {"artboards": [
    {"file": "Main.dc.html", "title": "Telemetry · session", "x": 0, "y": 0, "w": 1440, "h": 900},
    {"file": "LapCompare.dc.html", "title": "Telemetry · lap comparison", "x": 1560, "y": 0, "w": 1440, "h": 900},
    {"file": "AckermannIdeal.dc.html", "title": "Ackermann · ideal", "x": 0, "y": 1060, "w": 1440, "h": 900},
    {"file": "AckermannActual.dc.html", "title": "Ackermann · ideal vs actual", "x": 1560, "y": 1060, "w": 1440, "h": 900}],
    "annotations": [{"id": "brief", "x": 0, "y": -170, "w": 520, "text": "OORJA Vehicle System — dark pit-wall direction.\nCharts drawn from real LOG_03 data (lap 2, 5, 8). Cyan / amber / magenta / violet lap palette validated for colour-blind separation on the dark surface.\nStatic mockups: sliders, tabs and table cells are non-functional here."}],
    "launch": {"view": "canvas"}}
json.dump(canvas, open(os.path.join(HERE, 'canvas.json'), 'w'), indent=1)
print('wrote', list(files), {k: len(v)//1024 for k, v in files.items()}, 'KB')
