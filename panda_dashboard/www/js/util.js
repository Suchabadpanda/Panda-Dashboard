/* Formatting + DOM helpers shared by every view. */
window.HD = window.HD || {};

(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const kw = (v) => (v == null ? '–' : Math.abs(v) < 1 ? `${Math.round(Math.abs(v) * 1000)} W` : `${Math.abs(v).toFixed(2)} kW`);
  const kwh = (v, dp = 1) => (v == null ? '–' : `${v.toFixed(dp)} kWh`);
  const gbp = (v, dp = 2) => (v == null || !Number.isFinite(v) ? '–' : `${v < 0 ? '−' : ''}£${Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
  const pence = (v) => `${parseFloat((v * 100).toFixed(2))}p`;
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const temp = (v) => (v == null ? '–' : `${v.toFixed(1)}°`);
  const pct = (v) => (v == null ? '–' : `${Math.round(v)}%`);
  // To a tenth, for the house battery: 0.1% and 0% aren't the same there
  const pct1 = (v) => (v == null ? '–' : `${v >= 99.95 || v <= 0 ? Math.round(v) : v.toFixed(1)}%`);
  // Date formatting: an Intl.DateTimeFormat is costly to build and toLocale*String builds a
  // new one on every call, so formatters are made once per option set and reused.
  const fmts = new Map();
  const fmt = (d, opts) => {
    const at = d instanceof Date ? d : new Date(d);
    if (isNaN(at)) return '–';   // a time sensor that's unavailable: format() would throw and stop the page
    const k = JSON.stringify(opts);
    let f = fmts.get(k); if (!f) { f = new Intl.DateTimeFormat('en-GB', opts); fmts.set(k, f); }
    return f.format(at);
  };
  // The dashboard's clock: the snapshot's time in demo mode, so demo data always looks current
  const now = () => (HD.store && HD.store.mode === 'demo' && HD.demo ? HD.demo.snapshotTime : Date.now());
  const time = (d) => fmt(d, { hour: '2-digit', minute: '2-digit' });
  const dur = (mins) => {
    if (mins == null || !Number.isFinite(mins)) return '–';
    const h = Math.floor(mins / 60); const m = Math.round(mins % 60);
    return h ? `${h} h ${m} min` : `${m} min`;
  };
  const ago = (iso) => {
    const d = (Date.now() - Date.parse(iso)) / 60000;
    if (!Number.isFinite(d)) return '–';
    if (d < 1) return 'just now';
    if (d < 60) return `${Math.round(d)} min ago`;
    if (d < 1440) return `${Math.round(d / 60)} h ago`;
    return `${Math.round(d / 1440)} days ago`;
  };
  const until = (iso) => {
    const d = (Date.parse(iso) - Date.now()) / 60000;
    if (!Number.isFinite(d)) return '–';
    if (d < 60) return `in ${Math.max(0, Math.round(d))} min`;
    if (d < 1440) return `in ${Math.round(d / 60)} h`;
    return `in ${Math.round(d / 1440)} days`;
  };

  // Tiny inline icons (24px grid, stroke = currentColor)
  const I = {
    refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>',
    fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
    motion: '<circle cx="13" cy="4" r="2"/><path d="M7 21l3-6 3 2v4M10 15l1-5 4 3 3 1M8 10l3-1"/>',
    motionOff: '<circle cx="13" cy="4" r="2"/><path d="M7 21l3-6 3 2v4M10 15l1-5 4 3 3 1M8 10l3-1M3 3l18 18"/>',
    plug: '<path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5"/>',
    snow: '<path d="M12 2v20M4.9 7l14.2 10M19.1 7L4.9 17"/>',
    flame: '<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-4 5-4 7-1-1-2-2-2-4-2 2-3 5-3 9 0 4 3 7 7 7z"/>',
    gauge: '<path d="M12 14l4-6M3.5 17a9 9 0 1 1 17 0"/>',
    pc: '<rect x="2.5" y="4" width="13" height="10" rx="1.5"/><path d="M9 14v4M6 18h6"/><rect x="18" y="4" width="4" height="14" rx="1"/><path d="M20 7h.01"/>',
    tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>',
    power: '<path d="M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    alert: '<path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    drop: '<path d="M12 2.7l5.7 5.6a8 8 0 1 1-11.4 0z"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.9-1"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    window: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16"/>',
    door: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16M14 12h.01"/>',
    thermo: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/><path d="M12 17.5v-6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7 18z"/>',
    fan: '<path d="M12 12c0-3 1-7 4-7s3 4 0 5M12 12c3 0 7 1 7 4s-4 3-5 0M12 12c0 3-1 7-4 7s-3-4 0-5M12 12c-3 0-7-1-7-4s4-3 5 0"/>',
    box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    flash: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3zM4 4l2 2M20 4l-2 2M2 11h2M20 11h2"/>',
    pin: '<path d="M12 21s-7-6.3-7-11a7 7 0 0 1 14 0c0 4.7-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    mute: '<path d="M11 5L6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6"/>',
    lightsoff: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3zM3 3l18 18"/>',
    washer: '<rect x="4" y="2.5" width="16" height="19" rx="2"/><path d="M4 7h16M7 4.8h.01M10 4.8h.01"/><circle cx="12" cy="14" r="4.5"/><path d="M9.2 14.6c1-.9 1.9.9 2.8 0s1.9.9 2.8 0"/>',
    dryer: '<rect x="4" y="2.5" width="16" height="19" rx="2"/><path d="M4 7h16M7 4.8h.01M15 4.8h2"/><circle cx="12" cy="14" r="4.5"/><path d="M10.5 12.2c-.6.6.6 1.2 0 1.8s.6 1.2 0 1.8M13.5 12.2c-.6.6.6 1.2 0 1.8s.6 1.2 0 1.8"/>',
    dish: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 8h16M7 5.5h.01M10 5.5h.01"/><circle cx="12" cy="14.5" r="3.5"/>',
    lux: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
    house: '<path d="M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-5h4v5"/>',
    rooms: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h9M12 4v16M16 12v8"/>',
    car: '<path d="M5 16l1.5-5.5A2 2 0 0 1 8.4 9h7.2a2 2 0 0 1 1.9 1.5L19 16M4 16h16v3H4zM7 19v1.5M17 19v1.5"/><circle cx="8" cy="17.5" r=".6"/><circle cx="16" cy="17.5" r=".6"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    leaf: '<path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15M5 19l7-7"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
    radiator: '<path d="M4 7v11M8 6v13M12 6v13M16 6v13M20 7v11M3 10h18M3 16h18"/>',
    tap: '<path d="M4 9h9a3 3 0 0 1 3 3v1M7 9V6M4 6h6M16 16v.01M16 19.5v.01"/>',
    toilet: '<path d="M6 3h5v8H6zM4 11h14a1 1 0 0 1 1 1 6 6 0 0 1-6 6h-1l1 3H8l1-3.4A6 6 0 0 1 3 12a1 1 0 0 1 1-1z"/>',
    chart: '<path d="M4 20V11M10 20V4M16 20v-6M21 20H3"/>',
    server: '<rect x="4" y="3" width="16" height="7" rx="2"/><rect x="4" y="14" width="16" height="7" rx="2"/><path d="M8 6.5h.01M8 17.5h.01M12 6.5h4M12 17.5h4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h3M7 17h3M14 14h3"/>',
    update: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
    vacuum: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M5 17.5h14"/>',
    'grid-in': '<path d="M8 3L4 21M8 3l4 18M2.5 9h11M5 16h6M21.5 12H15M17.5 9.5L15 12l2.5 2.5"/>',
    'grid-out': '<path d="M8 3L4 21M8 3l4 18M2.5 9h11M5 16h6M15 12h6.5M19 9.5l2.5 2.5-2.5 2.5"/>',
    pound: '<path d="M17.5 8a4.3 4.3 0 0 0-8.4 1.4c0 2.6 1.4 4.2.9 6.6-.4 2-1.5 3.2-3 4h11M6.5 13h7.5"/>',
    tank: '<rect x="6" y="3" width="12" height="18" rx="4"/><path d="M6 12c2-1.6 4-1.6 6 0s4 1.6 6 0"/>',
    waves: '<path d="M3 8c3-3 6-3 9 0s6 3 9 0M3 16c3-3 6-3 9 0s6 3 9 0"/>',
    star: '<path d="M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z"/>',
    arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    'chevron-left': '<path d="M15 5l-7 7 7 7"/>',
    'chevron-right': '<path d="M9 5l7 7-7 7"/>',
  };
  const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[name] || ''}</svg>`;

  // Write HTML only when it differs from what was last written there, so updates that
  // change nothing don't rebuild (and repaint) the page. `keep` names an <img> to carry
  // over when its src is unchanged, so pictures aren't re-fetched.
  let epoch = 0;
  function setHTML(el, html, keep) {
    if (!el || (el._html === html && el._epoch === epoch)) return false;
    const old = keep ? el.querySelector(keep) : null;
    el.innerHTML = html; el._html = html; el._epoch = epoch;
    if (old) { const fresh = el.querySelector(keep); if (fresh && fresh.getAttribute('src') === old.getAttribute('src')) fresh.replaceWith(old); }
    return true;
  }
  // As setHTML, but changes only what differs and leaves the rest of the page's elements where
  // they are, so what's under the pointer keeps its hover effect and focus isn't lost
  function patchHTML(el, html) {
    if (!el || (el._html === html && el._epoch === epoch)) return false;
    const t = document.createElement('template'); t.innerHTML = html;
    patchKids(el, t.content); el._html = html; el._epoch = epoch;
    return true;
  }
  function patchKids(from, to) {
    const old = [...from.childNodes]; const next = [...to.childNodes];
    next.forEach((n, i) => {
      const o = old[i];
      if (!o) from.appendChild(n);
      else if (o.nodeName !== n.nodeName) o.replaceWith(n);
      else if (n.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; }
      else {
        [...o.attributes].forEach((a) => { if (!n.hasAttribute(a.name)) o.removeAttribute(a.name); });
        [...n.attributes].forEach((a) => { if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value); });
        patchKids(o, n);
      }
    });
    old.slice(next.length).forEach((o) => o.remove());
  }

  // Rewriting a panel starts its animations over, which shows as a jump each time a number in
  // it changes. Counting the endless ones from when the page opened keeps them in step.
  function keepMoving(el) {
    if (!el.getAnimations) return;
    el.getAnimations({ subtree: true }).forEach((a) => { if (a.effect && a.effect.getTiming().iterations === Infinity) a.startTime = 0; });
  }
  const invalidate = () => { epoch++; };   // next update redraws everything (e.g. after a failed toggle)

  // An energy sensor's live state in kWh, whatever unit it reports in (statistics are
  // always fetched in kWh, but a state can be Wh or MWh: Sigenergy's PV counters are MWh)
  const ENERGY = { wh: 1e-3, kwh: 1, mwh: 1e3, gwh: 1e6 };
  function stateKwh(id) {
    const v = HD.store.num(id); if (v == null) return null;
    const u = String(HD.store.attr(id, 'unit_of_measurement') || 'kWh').toLowerCase();
    return v * (ENERGY[u] ?? 1);
  }
  // Sigenergy 2.0 stores EMS work mode keys (ai_mode); 1.x stored labels (AI Mode)
  const EMS_LABELS = { max_self_consumption: 'Maximum Self Consumption', ai_mode: 'AI Mode', tou: 'Time of Use',
    full_feed_in_to_grid: 'Full Feed-In to Grid', vpp_scheduling: 'VPP Scheduling', remote_ems: 'Remote EMS', custom: 'Custom' };
  const emsLabel = (s) => (s && EMS_LABELS[s]) || s;
  // Same for the grid connection status (on_grid)
  const GRID_LABELS = { on_grid: 'On Grid', off_grid_auto: 'Off Grid (Auto)', off_grid_manual: 'Off Grid (Manual)' };
  const gridLabel = (s) => (s && GRID_LABELS[s]) || s;
  // A small battery, filled to v%
  const cell = (v) => `<svg class="cell-ic" viewBox="0 0 26 14" aria-hidden="true"><rect class="shell" x="1" y="1" width="21" height="12" rx="3"/><path class="shell" d="M24.5 5v4"/><rect x="3" y="3" width="${((Math.max(0, Math.min(100, v || 0)) / 100) * 17).toFixed(1)}" height="8" rx="1.5"/></svg>`;
  HD.u = { now, fmt, cap, esc, kw, kwh, gbp, pence, temp, pct, pct1, time, dur, ago, until, icon, setHTML, patchHTML, keepMoving, invalidate, stateKwh, emsLabel, gridLabel, cell };
})();
