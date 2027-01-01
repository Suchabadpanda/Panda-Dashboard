/*
 * Smart plugs and appliances (Devices page): what each used and cost today, this week, this
 * month, this year and in its lifetime, a switch for the ones on a plug, and a History dialog
 * with charts.
 *
 * The list is config.devices.plugs, then config.devices.appliances (things that report their
 * own energy but aren't on a plug): { name, icon,
 *   switch | switchSelect, power, confirm, guard,   // as before; none needed for an appliance
 *   energy,        // kWh counter to follow; default: total, else month, else today
 *   total, month, today,
 *   lifetime,      // counter that never goes back to zero (default: total, else energy; false: none)
 *   since,         // 'YYYY-MM' or 'YYYY-MM-DD', when it was first used: prices the use from before
 *                  // it was recorded here (an estimate)
 *   maxKw }        // most it can draw (default 3.5): an hour above it is a counter glitch, left out
 *
 * Use comes from Home Assistant's long-term statistics, by the hour, so it goes back as far
 * as the counter has been recorded. Counters that go back to zero (daily, monthly) are fine.
 *
 * Cost follows where the house's power came from in that hour, like the Car page: from the
 * grid at that hour's rate, from the battery at the cheap rate it was charged at, and from
 * solar free. Pricing a computer at the day rate would be far too much when the battery ran
 * the house. Without the house's own totals for an hour it's all grid.
 *
 * Lifetime is the device's own counter where it has one that has seen more than Home Assistant
 * has, such as a washing machine used for years before it was added. That earlier use has no
 * dates, so it isn't priced, and the cost says since when, unless config says when the device
 * was first used (`since`). Then it's estimated: spread evenly over the days from there, all of
 * it bought from the grid at the day rate, as with no battery or solar (estimate()). Otherwise
 * lifetime is all that's recorded.
 *
 * Days more than RECENT days ago are worked out once and kept in this browser.
 */
window.HD = window.HD || {};

(function () {
  const { esc, icon, gbp } = HD.u;
  const S = () => HD.store;
  const H = 3600e3; const DAY = 864e5;
  const RECENT = 35;          // days worked out afresh on opening (covers the week and month)
  const CHUNK = 60;           // days of older hours asked for at a time
  const KEEP = 'hd.appliances';

  const list = () => {
    const d = HD.config.devices || {};
    return [...(d.plugs || []), ...(d.appliances || [])].map((p, i) => ({ ...p, key: `a${i}`, id: p.energy || p.total || p.month || p.today || null, sw: p.switch || p.switchSelect || null,
      life: p.lifetime === false ? null : p.lifetime || p.total || (p.energy && ![p.month, p.today].includes(p.energy) ? p.energy : null) }));
  };
  const extraIds = () => [...new Set(list().flatMap((p) => [p.id, p.life]).filter(Boolean))];
  const statIds = () => list().map((p) => p.id).filter(Boolean);

  const midnight = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const addDays = (ts, n) => { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); };
  const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const monthStart = (ts, back = 0) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth() - back, 1).getTime(); };
  const starts = (now) => {
    const t = midnight(now); const d = new Date(t);
    return { today: t, week: addDays(t, -((d.getDay() + 6) % 7)), month: monthStart(t), year: new Date(d.getFullYear(), 0, 1).getTime() };
  };

  // ── Prices ──
  // £ for a kWh used in the house in one hour, from the house's totals for it (kWh)
  function housePrice(rate, cheap, load, imp, dis) {
    if (!(load > 0) || imp == null) return rate;
    const battery = Math.min(1, Math.max(0, dis || 0) / load);
    const grid = Math.min(1 - battery, Math.max(0, imp) / load);
    return grid * rate + battery * cheap;
  }

  // What a kWh cost the average UK home, in pence with VAT, standing charge left out: the average
  // over all suppliers and tariffs, fixed deals included, paid by Direct Debit. DESNZ Quarterly
  // Energy Prices, table 2.2.4 (Dec 2026). For years the tariff rows don't cover.
  const AVERAGE = { 2018: 15.36, 2019: 16.70, 2020: 16.86, 2021: 18.62, 2022: 28.15, 2023: 30.28, 2024: 25.84, 2025: 25.51, 2026: 25.04 };
  const averageRate = (ts) => AVERAGE[Math.min(2026, Math.max(2018, new Date(ts).getFullYear()))] / 100;
  // £ for kWh used evenly from one day to another with no battery or solar: at the day rate in
  // the tariff rows, and the UK average before they begin
  function estimate(kwh, from, to) {
    let sum = 0; let n = 0;
    for (let d = midnight(from); d < to; d = addDays(d, 1)) { sum += HD.tariff.dayRate(d) ?? averageRate(d); n += 1; }
    return n ? (kwh * sum) / n : 0;
  }
  const sinceOf = (p) => { const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(p.since || ''); return m ? new Date(+m[1], m[2] - 1, +(m[3] || 1)).getTime() : null; };

  // ── Working it out ──
  // days: id → { 'YYYY-MM-DD': [kWh, £] } · hours: id → { hour start: [kWh, £] } for today
  let days = {}; let hours = {}; let first = {};
  let loadedAt = 0; let recentDay = 0; let full = false; let kept = null; let busy = null; let builtFor = '';

  // Rows of hourly statistics → kWh and £ added to the days they're in
  function addRows(res, from, to) {
    const t = (HD.config.energy || {}).totals || {};
    const map = (id) => (id && res[id] ? new Map(res[id].map((r) => [r.start, Math.max(0, r.change || 0)])) : null);
    const load = map(t.load); const imp = map(t.import); const dis = map(t.discharge);
    const price = (h) => housePrice(HD.tariff.hourRate(h), HD.tariff.tariffAt(h).offPeak, load ? load.get(h) : null, imp ? imp.get(h) : null, dis ? dis.get(h) : 0);
    const todayAt = midnight(HD.u.now()); const prices = new Map();
    list().forEach((p) => {
      if (!p.id) return;
      const out = days[p.id] || (days[p.id] = {}); const max = p.maxKw || 3.5;
      // Begin the range again: its days are replaced, not added to
      for (let d = from; d < to; d = addDays(d, 1)) delete out[dayKey(d)];
      if (from <= todayAt && to > todayAt) hours[p.id] = {};
      (res[p.id] || []).forEach((r) => {
        if (r.start < from || r.start >= to) return;
        if (first[p.id] == null || r.start < first[p.id]) first[p.id] = r.start;
        const v = r.change > 0 && r.change <= max ? r.change : 0;
        if (!prices.has(r.start)) prices.set(r.start, price(r.start));
        const cost = v * prices.get(r.start); const k = dayKey(r.start);
        const o = out[k] || (out[k] = [0, 0]); o[0] += v; o[1] += cost;
        if (r.start >= todayAt) hours[p.id][r.start] = [v, cost];
      });
      // The hour under way isn't in the statistics yet: the counter now, less its last hourly reading
      const last = (res[p.id] || [])[((res[p.id] || []).length) - 1];
      if (to > todayAt && last && last.state != null && S().mode === 'live') {
        const more = HD.u.stateKwh(p.id) - last.state; const at = last.start + H;
        if (more > 0 && more <= max && at >= todayAt && HD.u.now() - at < 2 * H) {
          const cost = more * (HD.tariff.isOffPeak(HD.u.now()) ? HD.tariff.importRate(HD.u.now()) : prices.get(last.start) ?? HD.tariff.importRate(HD.u.now()));
          const k = dayKey(at); const o = out[k] || (out[k] = [0, 0]); o[0] += more; o[1] += cost;
          hours[p.id][at] = [more, cost];
        }
      }
    });
  }
  async function ask(from, to) {
    const t = (HD.config.energy || {}).totals || {};
    const ids = [...new Set([...statIds(), t.load, t.import, t.discharge].filter(Boolean))];
    addRows(await HD.ha.stats(ids, from, Math.min(to, HD.u.now()), 'hour', ['change', 'state']), from, to);
  }

  // Older days are kept in this browser, for the rates and list they were worked out with
  const stamp = () => JSON.stringify(['v2', HD.config.tariffs, list().map((p) => [p.id, p.maxKw])]);
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
  // Puts back what was kept; returns the day it goes up to, or null
  function restore() {
    try {
      const k = JSON.parse(localStorage.getItem(KEEP) || 'null');
      if (!k || k.for !== builtFor) return null;
      days = k.days; first = k.first || {};
      return k.to;
    } catch (e) { return null; }
  }
  // The day the earliest of these counters was first recorded
  async function beginning(now) {
    const rows = Object.values(await HD.ha.stats(statIds(), Date.UTC(2015, 0, 1), now, 'month', ['change'], 0)).flat();
    return rows.length ? midnight(Math.min(...rows.map((r) => r.start))) : now;
  }
  function save(to) {
    const old = {}; const last = dayKey(to);
    Object.entries(days).forEach(([id, d]) => { old[id] = Object.fromEntries(Object.entries(d).filter(([k]) => k < last).map(([k, v]) => [k, [+v[0].toFixed(3), +v[1].toFixed(4)]])); });
    try { localStorage.setItem(KEEP, JSON.stringify({ for: builtFor, to, days: old, first })); } catch (e) { /* storage blocked or full */ }
  }

  // The last RECENT days first (enough for today, the week and the month), then back to when
  // recording began, or to the days this browser has already
  function load() {
    if (busy) return busy;
    if (!statIds().length || !['live', 'demo'].includes(S().mode)) return Promise.resolve();
    const now = HD.u.now(); const today = midnight(now); const sig = hash(stamp());
    if (sig === builtFor && recentDay === today && Date.now() - loadedAt < 5 * 60e3) return Promise.resolve();
    busy = (async () => {
      const recent = addDays(today, -RECENT);
      try {
        if (sig !== builtFor || recentDay !== today) {
          builtFor = sig; days = {}; hours = {}; first = {}; kept = restore(); full = kept != null && kept >= recent;
          await ask(recent, addDays(today, 1));
          recentDay = today;
        } else await ask(addDays(today, -1), addDays(today, 1));
        loadedAt = Date.now(); changed();
        if (!full) {
          const oldest = kept ?? await beginning(now);
          for (let to = recent; to > oldest;) { const from = Math.max(oldest, addDays(to, -CHUNK)); await ask(from, to); to = from; }
          full = true; kept = recent; save(recent); changed();
        }
      } catch (e) { loadedAt = Date.now() - 4 * 60e3; console.warn('Appliance use unavailable', e); }   // try again in a minute
    })().finally(() => { busy = null; });
    return busy;
  }
  let version = 0;
  function changed() { version += 1; if (document.getElementById('devices')) HD.app.refresh(); if (dialog && dialog.open) drawDialog(); }

  // [kWh, £] from `from` to now, or null when nothing's been worked out for it
  function sum(id, from, to = Infinity) {
    const d = days[id]; if (!d) return null;
    const a = dayKey(from); const b = to === Infinity ? null : dayKey(to); let any = false; const o = [0, 0];
    Object.entries(d).forEach(([k, v]) => { if (k >= a && (!b || k < b)) { o[0] += v[0]; o[1] += v[1]; any = true; } });
    return any ? o : null;
  }

  // Lifetime: { v: [kWh, £], since: when recording began, if the kWh go back further, before: the
  // kWh from before then, est: the £ of it estimated for those, or null when they aren't priced }
  function lifetime(p, { got = p.id ? sum(p.id, 0) : null, first: began = first[p.id] } = {}) {
    const own = p.life ? HD.u.stateKwh(p.life) : null;
    if (own == null || (got && own - got[0] < Math.max(0.5, got[0] * 0.02))) return got && { v: got, since: null, est: null };
    const before = own - (got ? got[0] : 0); const from = sinceOf(p);
    const est = got && from != null && from < began ? estimate(before, from, began) : null;
    return { v: [own, (got ? got[1] : 0) + (est || 0)], since: got ? began : null, before, est };
  }

  // ── The panel ──
  const num = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-GB') : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  const figure = (v, wait) => (v ? `<b>${num(v[0])}<small> kWh</small></b><span>${gbp(v[1])}</span>` : `<b class="none">${wait ? '…' : '–'}</b><span></span>`);
  const since1 = (t) => HD.u.fmt(t, { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() === new Date(HD.u.now()).getFullYear() ? {} : { year: 'numeric' }) });
  const monthYear = (t) => HD.u.fmt(t, { month: 'long', year: 'numeric' });
  function lifeCell(p) {
    const l = full && lifetime(p);
    if (!l) return `<div role="cell" class="ap-life"><i>Lifetime</i>${p.id ? figure(null, !full) : '<b class="none">–</b><span></span>'}</div>`;
    const tip = l.est != null ? `About ${gbp(l.est)} for the ${num(l.before)} kWh used from ${monthYear(sinceOf(p))} until recording began on ${since1(l.since)}: spread evenly, all from the grid at your day rate (the UK average before your tariffs begin), with no battery or solar. Then ${gbp(l.v[1] - l.est)} as recorded.`
      : l.since ? `${num(l.before)} kWh was used before Home Assistant began recording on ${since1(l.since)}, so it isn't in the cost` : first[p.id] ? `Recorded since ${since1(first[p.id])}` : '';
    return `<div role="cell" class="ap-life" title="${esc(tip)}"><i>Lifetime</i><b>${num(l.v[0])}<small> kWh</small></b><span>${l.est != null ? `≈ ${gbp(l.v[1])}` : l.since ? `${gbp(l.v[1])} since ${since1(l.since)}` : gbp(l.v[1])}</span></div>`;
  }
  function rowHtml(p) {
    const st = starts(HD.u.now());
    const on = p.sw ? S().state(p.sw) === 'on' : null; const w = p.power ? S().num(p.power) : null;
    // Ask before switching (stops a stray tap turning a computer off); `confirm: false` on a plug
    // skips it. One with `guard: 'dryer'` warns harder while the dryer is mid-cycle.
    const guarded = on && p.guard === 'dryer' && HD.dryer && HD.dryer.isBusy();
    const msg = guarded ? `The tumble dryer is drying, and switching off this plug stops it mid-cycle. Turn off ${p.name} anyway?` : `Turn ${on ? 'off' : 'on'} ${p.name}?`;
    const ask1 = p.confirm === false && !guarded ? '' : ` data-confirm="${esc(msg)}"`;
    const now = p.sw && !S().available(p.sw) ? 'Offline' : w != null ? `${Math.round(w)} W` : on == null ? '' : on ? 'On' : 'Off';
    const since = first[p.id] != null && full && first[p.id] > st.year + DAY ? `Since ${HD.u.fmt(first[p.id], { day: 'numeric', month: 'short' })}` : '';
    const cell = (label, from, wait) => `<div role="cell" ${label === 'Year' && since ? `title="${since}"` : ''}><i>${label}</i>${p.id ? figure(sum(p.id, from), wait) : '<b class="none">–</b><span></span>'}</div>`;
    return `<li class="ap-row ${on ? 'on' : ''}" role="row">
      <button class="ap-name" data-ap-history="${p.key}" ${p.id ? '' : 'disabled'} aria-label="${esc(`${p.name}: history`)}">${icon(p.icon || 'plug')}<span><strong>${esc(p.name)}</strong><small>${now}</small></span></button>
      ${cell('Today', st.today, !loadedAt)}${cell('Week', st.week, !loadedAt)}${cell('Month', st.month, !loadedAt)}${cell('Year', st.year, !full)}${lifeCell(p)}
      ${p.sw ? `<button class="ap-switch ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}" aria-label="${esc(p.name)}" data-toggle="${esc(p.sw)}"${ask1} ${S().available(p.sw) ? '' : 'disabled'}><i></i></button>` : '<span class="ap-switch none"></span>'}
    </li>`;
  }
  function lifeTotal(all) {
    const ls = full ? all.map((p) => lifetime(p)).filter(Boolean) : [];
    if (!ls.length) return `<div role="cell" class="ap-life"><i>Lifetime</i>${figure(null, !full)}</div>`;
    const v = ls.reduce((a, l) => [a[0] + l.v[0], a[1] + l.v[1]], [0, 0]);
    return `<div role="cell" class="ap-life"><i>Lifetime</i><b>${num(v[0])}<small> kWh</small></b><span>${ls.some((l) => l.est != null) ? '≈ ' : ''}${gbp(v[1])}${ls.some((l) => l.since && l.est == null) ? ' recorded' : ''}</span></div>`;
  }
  function html() {
    const all = list(); if (!all.length) return '';
    const st = starts(HD.u.now()); const ids = all.map((p) => p.id).filter(Boolean);
    const tot = (from) => { const v = ids.map((id) => sum(id, from)).filter(Boolean); return v.length ? v.reduce((a, x) => [a[0] + x[0], a[1] + x[1]], [0, 0]) : null; };
    return `<section class="panel wide ap-panel">
      <header><h2>Plugs and appliances</h2><button class="btn ghost ap-open" data-ap-history="all">${icon('chart')}History</button></header>
      <ul class="ap-list" role="table" aria-label="Electricity used by each">
        <li class="ap-row ap-head" role="row"><span></span><span>Today</span><span>This week</span><span>This month</span><span>This year</span><span>Lifetime</span><span></span></li>
        ${all.map(rowHtml).join('')}
        ${ids.length > 1 ? `<li class="ap-row ap-total" role="row"><span class="ap-name"><span><strong>All of these</strong></span></span>
          ${[['Today', st.today], ['Week', st.week], ['Month', st.month], ['Year', st.year]].map(([l, f]) => `<div role="cell"><i>${l}</i>${figure(tot(f), l === 'Year' ? !full : !loadedAt)}</div>`).join('')}${lifeTotal(all)}<span class="ap-switch none"></span></li>` : ''}
      </ul>
      <p class="note">Tap a name for its history. Cost follows where the power came from each hour: the grid at that hour's rate, the battery at the cheap rate, solar free.${full && all.some((p) => { const l = lifetime(p); return l && l.since && l.est == null; }) ? ' Lifetime is the device’s own counter; use from before it was recorded here has no cost.' : ''}</p>
    </section>`;
  }

  // ── History dialog ──
  let dialog = null; let who = 'all'; let span = 'days'; let unit = 'kwh';
  const SPANS = { today: 'Today', days: '30 days', months: '12 months' };
  // Columns of the chosen span: [{ label, tip, v: id → [kWh, £] or null }]
  function columns() {
    const now = HD.u.now(); const today = midnight(now); const { fmt } = HD.u;
    if (span === 'today') {
      return Array.from({ length: 24 }, (_, i) => { const d = new Date(today); d.setHours(i); const t = d.getTime();
        return { label: fmt(t, { hour: '2-digit' }), tip: `${fmt(t, { hour: '2-digit', minute: '2-digit' })}–${fmt(t + H, { hour: '2-digit', minute: '2-digit' })}`, v: (id) => (hours[id] || {})[t] || null }; });
    }
    if (span === 'days') {
      return Array.from({ length: 31 }, (_, i) => { const t = addDays(today, i - 30);
        return { label: fmt(t, { day: 'numeric', month: 'short' }), tip: `${fmt(t, { weekday: 'short', day: 'numeric', month: 'short' })}${i === 30 ? ' (so far)' : ''}`, v: (id) => (days[id] || {})[dayKey(t)] || null }; });
    }
    return Array.from({ length: 12 }, (_, i) => { const a = monthStart(now, 11 - i); const b = monthStart(now, 10 - i);
      return { label: fmt(a, { month: 'short' }), tip: `${fmt(a, { month: 'long', year: 'numeric' })}${i === 11 ? ' (so far)' : ''}`, v: (id) => sum(id, a, b) }; });
  }
  const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
  function drawDialog() {
    const all = list().filter((p) => p.id); const chosen = who === 'all' ? all : all.filter((p) => p.key === who);
    const cols = columns(); const u = unit === 'kwh' ? 0 : 1;
    const show = (v) => (u ? gbp(v) : `${num(v)} kWh`);
    const total = (ids, k) => ids.reduce((a, p) => a + cols.reduce((x, c) => { const v = c.v(p.id); return x + (v ? v[k] : 0); }, 0), 0);
    const seg = (name, opts, cur) => `<div class="seg" role="group">${Object.entries(opts).map(([k, l]) => `<button data-ap-${name}="${k}" class="${cur === k ? 'on' : ''}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
    const kwh = total(chosen, 0); const cost = total(chosen, 1);
    const biggest = Math.max(...all.map((p) => total([p], u)), 1e-9);
    const f = chosen.length === 1 ? first[chosen[0].id] : null;
    const missing = span === 'months' && !full ? 'Still working out the older months…' : f != null && span !== 'today' && f > (span === 'days' ? addDays(midnight(HD.u.now()), -30) : monthStart(HD.u.now(), 11)) + DAY ? `Recorded since ${HD.u.fmt(f, { day: 'numeric', month: 'long', year: 'numeric' })}.` : '';
    const life = chosen.length === 1 && full ? lifetime(chosen[0]) : null;
    const lifeNote = life ? `Lifetime: ${num(life.v[0])} kWh${life.since ? `, of which ${num(life.before)} before recording began${life.est != null ? `, at an estimated ${gbp(life.est)}` : ''}` : ''}.` : '';
    HD.u.setHTML(dialog, `<header><h3>${icon('chart')}${esc(who === 'all' ? 'Plugs and appliances' : (chosen[0] || {}).name || '')}</h3><button class="btn ghost" data-ap-close>Close</button></header>
      <div class="ap-controls">${seg('span', SPANS, span)}${seg('unit', { kwh: 'kWh', cost: '£' }, unit)}</div>
      <p class="ap-sum"><b>${num(kwh)} kWh</b> <span>${gbp(cost)}</span><small>${{ today: 'today so far', days: 'last 30 days and today', months: 'last 12 months' }[span]}</small></p>
      <div class="chart-box" id="ap-chart"></div>
      ${missing || lifeNote ? `<p class="note">${[missing, lifeNote].filter(Boolean).join(' ')}</p>` : ''}
      <ul class="ap-share">${[{ key: 'all', name: 'All of these', v: total(all, u), c: 'var(--muted)' }, ...all.map((p, i) => ({ key: p.key, name: p.name, v: total([p], u), c: COLORS[i % COLORS.length], bar: true })).sort((a, b) => b.v - a.v)]
        .map((x) => `<li><button data-ap-who="${x.key}" class="${who === x.key ? 'on' : ''}" aria-pressed="${who === x.key}" style="--tone:${x.c}"><span>${esc(x.name)}</span><i>${x.bar ? `<b style="width:${Math.max(0, (x.v / biggest) * 100).toFixed(1)}%"></b>` : ''}</i><em>${show(x.v)}</em></button></li>`).join('')}</ul>`);
    const box = dialog.querySelector('#ap-chart'); const key = [who, span, unit, version].join('|');
    if (box._key === key) return;
    box._key = key;
    const i = all.findIndex((p) => p.key === who);
    HD.chart.bars(box, {
      label: `${who === 'all' ? 'All plugs and appliances' : chosen[0].name}, ${SPANS[span]}`, height: 220,
      categories: cols.map((c) => c.label), tipLabels: cols.map((c) => c.tip),
      format: (v, tick) => (u ? (tick ? `£${v}` : gbp(v)) : tick ? `${v}` : `${num(v)} kWh`),
      series: [{ name: who === 'all' ? 'All' : chosen[0].name, values: cols.map((c) => { const v = chosen.map((p) => c.v(p.id)).filter(Boolean); return v.length ? v.reduce((a, x) => a + x[u], 0) : null; }), color: i < 0 ? 'var(--accent)' : COLORS[i % COLORS.length],
        faded: cols.map((_, n) => span !== 'today' && n === cols.length - 1) }],
      tipExtra: (n) => { const v = chosen.map((p) => cols[n].v(p.id)).filter(Boolean).reduce((a, x) => [a[0] + x[0], a[1] + x[1]], [0, 0]); return `<div class="tip-note">${u ? `${num(v[0])} kWh` : gbp(v[1])}</div>`; },
      empty: 'Nothing recorded yet.',
    });
  }
  function open(key) {
    who = key;
    if (!dialog) {
      dialog = Object.assign(document.createElement('dialog'), { id: 'ap-dialog', className: 'garage-dialog ap-dialog' });
      dialog.addEventListener('click', (ev) => {
        if (ev.target === dialog || ev.target.closest('[data-ap-close]')) { dialog.close(); return; }
        const b = ev.target.closest('[data-ap-span],[data-ap-unit],[data-ap-who]'); if (!b) return;
        if (b.dataset.apSpan) span = b.dataset.apSpan; else if (b.dataset.apUnit) unit = b.dataset.apUnit; else who = b.dataset.apWho;
        drawDialog();
      });
      document.body.appendChild(dialog);
    }
    dialog._html = null;
    if (!dialog.open) dialog.showModal();
    drawDialog(); load();
  }
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-ap-history]'); if (b) open(b.dataset.apHistory); });

  HD.appliances = { html, load, extraIds, housePrice, sum, lifetime, estimate, list };
})();
