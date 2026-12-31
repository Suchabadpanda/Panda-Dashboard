/*
 * Heat pump cycling (Energy page): hourly kWh bars and the 5-minute power trace under
 * them, so you can see how often the compressor starts and how long each run lasts.
 *
 * Data (config.heatPump):
 *   power      kW sensor; its 5-minute statistics give the trace and the runs. `subtract`
 *              loads on the same circuit are taken off each 5-minute reading.
 *   energy     kWh lifetime counter for the hourly bars (default energy.totals.heatPump).
 *              Hours the counter hasn't got yet (the current one) come from the power trace.
 *   runningAbove  kW above which a 5-minute reading counts as running (default 0.1)
 *   shortRun   minutes; a run this short or shorter… (default 20)
 *   shortRest  …followed by a restart within this many minutes is a short cycle (default 15).
 *              A short run followed by a long rest isn't counted. Nor is one where the hot
 *              water (waterHeater) started or finished between the two starts: the compressor
 *              stopped to change over between the tank and the heating, not because it cycled.
 *   compressor binary sensor that is on while the compressor runs (default
 *              binary_sensor.heat_pump_compressor; false turns it off). When Home Assistant
 *              has it, runs come from its on/off history, to the second, not from power.
 *   cyclesPower  power sensor for this card's trace and the current hour's bar instead of
 *              `power` (W or kW; `subtract` isn't applied to it), e.g. the heat pump's own
 *              reading when `power` is a shared circuit.
 *
 * Without the compressor sensor, runs are found from 5-minute power averages, so a run is
 * at least 5 minutes long and two runs less than 5 minutes apart look like one. Home
 * Assistant keeps 5-minute statistics and state history for as long as the recorder keeps
 * history (10 days by default), plenty for 48 hours.
 */
window.HD = window.HD || {};

(function () {
  const S = () => HD.store;
  const C = () => HD.config.heatPump || {};
  const nowTs = HD.u.now;
  const H = 3600e3; const M5 = 5 * 60e3;

  let range = 24;            // 'today' (since midnight) | 24 | 48 hours
  // Loaded data per range, so switching back is instant. While a range loads for the first
  // time the last one shown stays on screen (dimmed): swapping it for a one-line "Loading…"
  // shrank the page by a few hundred pixels and made everything jump.
  const cache = {};          // range → { data, at }
  let data = null;           // what the panel is showing (its own range in data.range)
  let loading = false;

  const energyId = () => C().energy || ((HD.config.energy || {}).totals || {}).heatPump;
  const subtractIds = () => (C().cyclesPower ? [] : [].concat(C().subtract || []).filter(Boolean));
  const powerId = () => C().cyclesPower || C().power;
  const compressorId = () => (C().compressor === false ? null : C().compressor || 'binary_sensor.heat_pump_compressor');
  const BLIP = 60e3;          // compressor offs shorter than this are a glitch, not a rest
  const GAP = 5 * 60e3;       // unavailable for longer than this ends a run

  // When the water heater went between heating the tank and not, oldest first [ms]. Its history
  // has a row for every change of any attribute, so only changes of what it's doing count;
  // unavailable spells are passed over.
  const TANK_OFF = new Set(['off', 'idle', 'standby']); const NO_STATE = new Set(['unavailable', 'unknown', '']);
  function changeovers(rows) {
    const out = []; let was = null;
    rows.forEach(([t, s]) => {
      if (NO_STATE.has(s)) return;
      const on = !TANK_OFF.has(s);
      if (was != null && on !== was) out.push(t);
      was = on;
    });
    return out;
  }
  // The water heater is reported by the minute or so, the compressor every 30 s, so a
  // changeover may show a little before or after the stop it caused
  const LATE = 3 * 60e3;

  // Short cycles: a short run that the compressor restarts soon after. A run still waiting
  // for its next start isn't counted (yet); one on at the window's start has no known length.
  function shortCycles(runs, swaps, shortRun, shortRest) {
    let short = 0; let swapped = 0;
    runs.forEach((r, i) => {
      const next = runs[i + 1];
      if (r.open || r.ongoing || !next || (r.end - r.start) / 60e3 > shortRun || (next.start - r.end) / 60e3 > shortRest) return;
      if (swaps.some((t) => t >= r.start - LATE && t <= next.start + LATE)) swapped += 1; else short += 1;
    });
    return { short, swapped };
  }

  // Runs from the compressor's on/off history. rows: [ms, state], oldest first; the first
  // row is the state at the window's start. A run on at the start is `open` (not a start);
  // one still on now is `ongoing`. Short unavailable spells inside a run are bridged.
  function compressorRuns(rows, start, ts) {
    const runs = []; let cur = null; let unk = null;
    const close = (at) => { cur.end = at; cur = null; };
    rows.forEach(([t0, s]) => {
      const t = Math.max(t0, start);
      if (s === 'on') {
        if (cur && unk != null && t - unk > GAP) close(unk);
        unk = null;
        if (cur) return;
        const last = runs[runs.length - 1];
        if (last && t - last.end < BLIP) { cur = last; cur.end = null; return; }   // a glitch, not a rest
        cur = { start: t, end: null, open: t <= start }; runs.push(cur);
      } else if (s === 'off') {
        if (cur) close(unk != null && t - unk > GAP ? unk : t);
        unk = null;
      } else if (cur && unk == null) unk = t;      // unavailable / unknown
    });
    if (cur) { if (unk != null && ts - unk > GAP) close(unk); else { cur.end = ts; cur.ongoing = true; } }
    return runs;
  }

  async function load(force) {
    if (loading || !C().power) return;
    if (!force && !stale()) return;
    loading = true;
    const want = range;                         // the range can be switched while this is loading
    const ts = nowTs();
    // Today runs midnight to midnight (hours still to come stay empty); 24/48 end with this hour
    const day = new Date(ts); day.setHours(0, 0, 0, 0);
    const start = want === 'today' ? day.getTime() : Math.ceil(ts / H) * H - want * H;
    const end = want === 'today' ? new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime() : Math.ceil(ts / H) * H;
    const pid = powerId(); const sub = subtractIds(); const eid = energyId();
    const cid = compressorId(); const useCp = !!(cid && S().states[cid]);
    const wid = C().waterHeater && S().states[C().waterHeater] ? C().waterHeater : null;
    // A power sensor in W (Samsung's own reading) is shown in kW like the rest
    const scale = String(S().attr(pid, 'unit_of_measurement') || 'kW').toLowerCase() === 'w' ? 1e-3 : 1;
    try {
      const [fine, hourly, hist] = await Promise.all([
        HD.ha.stats([pid, ...sub], start, ts, '5minute', ['mean']),
        eid ? HD.ha.stats([eid], start, ts, 'hour', ['change']).catch(() => ({})) : Promise.resolve({}),
        useCp ? HD.ha.callWS({ type: 'history/history_during_period', start_time: new Date(start).toISOString(), end_time: new Date(ts).toISOString(),
          entity_ids: [cid, wid].filter(Boolean), minimal_response: true, no_attributes: true, significant_changes_only: false }).catch((e) => { console.warn('Compressor history unavailable', e); return null; })
          : Promise.resolve(null),
      ]);
      // 5-minute heat pump power, the other loads on its circuit taken off
      const others = sub.map((id) => new Map((fine[id] || []).map((r) => [r.start, r.mean || 0])));
      const pts = (fine[pid] || []).filter((r) => r.mean != null)
        .map((r) => [r.start, Math.max(0, r.mean * scale - others.reduce((a, m) => a + (m.get(r.start) || 0), 0))]);

      const on = C().runningAbove ?? 0.1;
      const states = (id) => ((hist || {})[id] || [])
        .map((x) => [((x.lu || x.lc) * 1000) || Date.parse(x.last_changed), String(x.s ?? x.state).toLowerCase()])
        .filter(([t]) => !isNaN(t)).sort((a, b) => a[0] - b[0]);
      const cpRows = states(cid);
      const swaps = wid ? changeovers(states(wid)) : [];
      let runs; let source;
      if (cpRows.length) {
        // Runs: the compressor's own on/off record
        runs = compressorRuns(cpRows, start, ts); source = 'compressor';
      } else {
        // Runs: consecutive 5-minute readings above the running line
        runs = []; let cur = null; source = 'power';
        pts.forEach(([t, kw], i) => {
          const gap = i > 0 && t - pts[i - 1][0] > M5;    // missing readings end a run
          if (kw > on && cur && !gap) cur.end = t + M5;
          else if (kw > on) { cur = { start: t, end: t + M5, open: i === 0 }; runs.push(cur); }
          else cur = null;
        });
        // A run still going at the last reading hasn't finished yet
        if (runs.length && pts.length && runs[runs.length - 1].end === pts[pts.length - 1][0] + M5 && ts - pts[pts.length - 1][0] < 15 * 60e3) runs[runs.length - 1].ongoing = true;
      }

      // Hourly bars: the counter where it has the hour, otherwise the power trace
      const counter = new Map(((hourly || {})[eid] || []).map((r) => [r.start, Math.max(0, r.change || 0)]));
      const hours = [];
      for (let t = start; t < end; t += H) {
        const p = pts.filter(([x]) => x >= t && x < t + H);
        const est = p.length ? p.reduce((a, [, v]) => a + v / 12, 0) : null;
        const hrRuns = runs.filter((r) => r.start >= t && r.start < t + H && !r.open);
        const runMin = source === 'compressor'
          ? Math.round(runs.reduce((a, r) => a + Math.max(0, Math.min(r.end, t + H) - Math.max(r.start, t)), 0) / 60e3)
          : p.filter(([, v]) => v > on).length * 5;
        hours.push({ t, kwh: counter.has(t) ? counter.get(t) : est, fromCounter: counter.has(t), starts: hrRuns.length, runMin, current: t <= ts && ts < t + H });
      }
      cache[want] = { data: { range: want, pts, runs, swaps, hours, start, end, ts, source }, at: Date.now() };
      return true;
    } catch (e) { console.warn('Heat pump cycling unavailable', e); } finally { loading = false; }
  }

  const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min` : `${Math.round(m)} min`);
  const runMins = (r) => (r.end - r.start) / 60e3;

  function summary() {
    const shortRun = C().shortRun ?? 20;
    const shortRest = C().shortRest ?? 15;
    const done = data.runs.filter((r) => !r.open);
    const finished = done.filter((r) => !r.ongoing);
    const lens = finished.map(runMins);
    const kwhTotal = data.hours.reduce((a, h) => a + (h.kwh || 0), 0);
    const { short, swapped } = shortCycles(data.runs, data.swaps, shortRun, shortRest);
    const offs = [];
    for (let i = 1; i < data.runs.length; i++) offs.push((data.runs[i].start - data.runs[i - 1].end) / 60e3);
    const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
    const busiest = data.hours.reduce((b, h) => (h.starts > (b ? b.starts : 0) ? h : b), null);
    return { kwhTotal, starts: done.length, avgRun: avg(lens), longest: lens.length ? Math.max(...lens) : null, short, swapped, shortRun, shortRest, avgOff: avg(offs), busiest, onMin: data.hours.reduce((a, h) => a + h.runMin, 0) };
  }

  // Hours the figures cover: since midnight for Today, else the chosen range
  const spanHours = () => (data.range === 'today' ? Math.max((data.ts - data.start) / H, 1 / 12) : data.range);
  const period = () => (data.range === 'today' ? 'today' : `last ${data.range} hours`);

  function html() {
    if (!C().power) return '';
    const { esc, kwh } = HD.u;
    const seg = `<div class="seg pv-range" role="radiogroup" aria-label="Range">${[['today', 'Today'], [24, '24 hours'], [48, '48 hours']].map(([k, t]) =>
      `<button class="${range === k ? 'on' : ''}" role="radio" aria-checked="${range === k}" data-hpc-range="${k}">${t}</button>`).join('')}</div>`;
    let body = '<p class="sub">Loading…</p>';
    if (cache[range]) data = cache[range].data;
    if (data) {
      const s = summary();
      const m = HD.heatpump ? HD.heatpump.mode() : null;
      const span = spanHours();
      const cyc = (s.starts / span).toFixed(1);
      body = `<div class="hpc-body${data.range !== range ? ' is-loading' : ''}" aria-busy="${data.range !== range}"><dl class="kv hpc-kv">
          <div><dt>Now</dt><dd>${m ? esc(m.label) : '–'} <small>${HD.u.kw(HD.heatpump ? HD.heatpump.kw() : S().num(C().power))}</small></dd></div>
          <div><dt>Used</dt><dd>${kwh(s.kwhTotal, 1)}</dd></div>
          <div><dt>Starts</dt><dd>${s.starts} <small>${cyc} an hour</small></dd></div>
          <div><dt>Average run</dt><dd>${s.avgRun != null ? mins(s.avgRun) : '–'}</dd></div>
          <div><dt>Longest run</dt><dd>${s.longest != null ? mins(s.longest) : '–'}</dd></div>
          <div><dt>Average rest</dt><dd>${s.avgOff != null ? mins(s.avgOff) : '–'}</dd></div>
          <div class="${s.short >= 3 ? 'warn' : ''}" title="A run of ${s.shortRun} min or less followed by a restart within ${s.shortRest} min.${s.swapped ? ` ${s.swapped} more ${s.swapped === 1 ? 'was' : 'were'} a change between hot water and heating, so not counted.` : ' Changes between hot water and heating aren\'t counted.'}"><dt>Short cycles</dt><dd>${s.short} <small>≤${s.shortRun} min on, ≤${s.shortRest} min off</small></dd></div>
          <div><dt>Running</dt><dd>${mins(s.onMin)} <small>${Math.round(Math.min(1, s.onMin / (span * 60)) * 100)}% of the time</small></dd></div>
        </dl>
        <p class="sub hpc-src">${data.source === 'compressor' ? 'Runs and rests from the compressor\'s on/off record.' : 'Runs estimated from 5-minute power averages.'}</p>
        <div id="chart-hpc" class="chart-box"></div>
        <div id="chart-hpc-power" class="chart-box"></div></div>`;
    }
    return `<header><h2>Heat pump cycling</h2>${seg}</header>${body}`;
  }

  // Fills the page's <section id="hpc">. Live values re-render it every second or so; the
  // charts are carried over rather than redrawn each time, and only redrawn when their data changes.
  const IDS = ['chart-hpc', 'chart-hpc-power'];
  function render() {
    const host = document.getElementById('hpc'); if (!host) return;
    const old = IDS.map((id) => host.querySelector(`#${id}`));
    if (HD.u.setHTML(host, html())) IDS.forEach((id, i) => { const fresh = host.querySelector(`#${id}`); if (fresh && old[i]) fresh.replaceWith(old[i]); });
    draw();
    // Reload only when no load is running, and after a failed one wait before trying again.
    // render() runs on every live update: chaining another render onto a load that returned
    // straight away (one already running, or Home Assistant not connected) made a loop that
    // never let go of the page, so the answer being waited for could never arrive.
    if (stale() && !loading && Date.now() - triedAt > RETRY) {
      triedAt = Date.now();
      // A load that worked but was for a range since switched away from: fetch the new one now
      load().then((ok) => { if (ok && stale()) triedAt = 0; if (document.getElementById('hpc')) render(); });
    }
  }
  const RETRY = 30e3; let triedAt = 0;
  const stale = () => !cache[range] || Date.now() - cache[range].at > 5 * 60e3;

  function draw() {
    const box = document.getElementById('chart-hpc'); const pbox = document.getElementById('chart-hpc-power');
    if (!box || !pbox || !data) return;
    const key = `${data.range}|${data.ts}`;
    if (box._key === key) return;
    box._key = key;
    const hrs = data.hours;
    const twoDays = data.range === 48;
    const cats = hrs.map((h) => HD.u.fmt(h.t, { hour: '2-digit' }));
    const tips = hrs.map((h) => `${HD.u.fmt(h.t, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}–${HD.u.fmt(h.t + H, { hour: '2-digit', minute: '2-digit' })}${h.current ? ' (so far)' : ''}`);
    HD.chart.bars(box, {
      label: `Heat pump energy per hour, ${period()}`, height: 190, categories: cats, tipLabels: tips,
      format: (v, tick) => (tick ? `${v}` : `${v.toFixed(2)} kWh`),
      series: [{ name: 'Heat pump', values: hrs.map((h) => h.kwh), color: 'var(--c2)',
        colors: hrs.map((h) => (h.starts >= 3 ? 'var(--warning)' : null)),
        faded: hrs.map((h) => h.current) }],
      tipExtra: (i) => {
        const h = hrs[i];
        return `<div class="tip-note">${h.starts} start${h.starts === 1 ? '' : 's'} · running ${h.runMin} min</div>`;
      },
      empty: 'No heat pump data for this period yet.',
    });
    HD.chart.line(pbox, {
      label: `Heat pump power, 5-minute averages, ${period()}`, height: 150, endLabels: false, ticks: 3,
      xMin: data.start, xMax: data.end, xTicks: window.innerWidth <= 820 ? 4 : twoDays ? 8 : 6, zero: true,
      xFormat: (t) => HD.u.fmt(t, twoDays ? { weekday: 'short', hour: '2-digit' } : { hour: '2-digit', minute: '2-digit' }),
      tipX: (t) => HD.u.fmt(t, { weekday: 'short', hour: '2-digit', minute: '2-digit' }),
      format: (v, tick) => (tick ? `${v}` : `${v.toFixed(2)} kW`),
      series: [(() => { const g = gapped(data.pts); return { name: 'Power', points: g, color: 'var(--c2)', area: g.every((p) => p[1] != null) }; })()],
      empty: 'No heat pump power readings for this period yet.',
    });
  }

  // Break the line where readings are missing rather than drawing across the gap
  function gapped(pts) {
    const out = [];
    pts.forEach((p, i) => { if (i && p[0] - pts[i - 1][0] > 2 * M5) out.push([pts[i - 1][0] + M5, null]); out.push(p); });
    return out;
  }

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-hpc-range]'); if (!b) return;
    const v = b.dataset.hpcRange; const r = v === 'today' ? 'today' : Number(v); if (r === range) return;
    range = r; triedAt = 0;
    render();
  });

  HD.hpCycles = { render, changeovers, shortCycles, enabled: () => !!C().power };
})();
