/*
 * Smart plugs and appliances (Devices page): what each used and cost today, this week, this
 * month, this year or in its lifetime (one period at a time), its power now, a switch for the
 * ones on a plug, and a History dialog with charts.
 *
 * The list is config.devices.plugs, then config.devices.appliances (things that report their
 * own energy but aren't on a plug): { name, icon,
 *   switch | switchSelect, power, confirm, guard,   // as before; none needed for an appliance
 *   energy,        // kWh counter to follow; default: total, else month, else today
 *   total, month, today,
 *   lifetime,      // counter that never goes back to zero (default: total, else energy; false: none)
 *   since,         // 'YYYY-MM' or 'YYYY-MM-DD', when it was first used: prices the use from before
 *                  // it was recorded here (an estimate). Without it, the Energy Tracker's is used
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
 *
 * With the Energy Tracker (0.68.0 on), its figures are used for every finished day (daysOf()).
 * They're worked out the same way, but it may have readings of the house from further back.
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
    return [...(d.plugs || []), ...(d.appliances || [])].map((p) => ({ ...p, id: p.energy || p.total || p.month || p.today || null })).map((p, i) => ({ ...p, key: `a${i}`,
      ownSince: p.since, since: p.since || (HD.tracker && HD.tracker.firstUsed(p.id)) || undefined, sw: p.switch || p.switchSelect || null,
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
        if (HD.tracker) HD.tracker.loadPlugDays().then((fresh) => { if (fresh) changed(); });
        if (!full) {
          const oldest = kept ?? await beginning(now);
          for (let to = recent; to > oldest;) { const from = Math.max(oldest, addDays(to, -CHUNK)); await ask(from, to); to = from; }
          full = true; kept = recent; save(recent); changed();
        }
      } catch (e) { loadedAt = Date.now() - 4 * 60e3; console.warn('Appliance use unavailable', e); }   // try again in a minute
    })().finally(() => { busy = null; });
    return busy;
  }
  // A device's days: the Energy Tracker's where it has them (finished days only), else worked out here
  let merged = {}; let mergedFor = '';
  function daysOf(id) {
    const own = days[id]; const theirs = HD.tracker && HD.tracker.plugDays(id);
    if (!theirs || !own) return own;
    if (mergedFor !== version) { merged = {}; mergedFor = version; }
    return merged[id] || (merged[id] = { ...own, ...theirs });
  }
  let version = 0;
  function changed() { version += 1; if (document.getElementById('devices')) HD.app.refresh(); if (dialog && dialog.open) drawDialog(); }

  // [kWh, £] from `from` to now, or null when nothing's been worked out for it
  function sum(id, from, to = Infinity) {
    const d = daysOf(id); if (!d) return null;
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
  // One period at a time, picked at the top and remembered on this screen: the total and how it
  // was shared out, then a tile for each with its power now, its cost and a small chart
  const PERIODS = {
    today: { tab: 'Today', words: 'today', bars: 'Bars: today by the hour.' },
    week: { tab: 'Week', words: 'this week', bars: 'Bars: the last 14 days, this week in full colour.' },
    month: { tab: 'Month', words: 'this month', bars: 'Bars: the last 30 days, this month in full colour.' },
    year: { tab: 'Year', words: 'this year', bars: 'Bars: the last 12 months, this year in full colour.' },
    life: { tab: 'Lifetime', words: 'in their lifetime', bars: 'Bars: the last 12 months.' },
  };
  let period = 'week';
  try { const k = localStorage.getItem('hd.ap.period'); if (PERIODS[k]) period = k; } catch (e) { /* storage blocked */ }

  // A colour each, the same here and in the History dialog: it goes with the device, not its rank
  const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--s-grid)'];
  const tone = (p) => COLORS[list().filter((x) => x.id).findIndex((x) => x.key === p.key)] || 'var(--muted)';
  // The colour a washing machine or dryer has here, for its own card
  const toneOf = (kind, other) => { const p = list().find((x) => x.id && iconOf(x) === kind); return p ? tone(p) : other; };
  // The icon from config, or one that suits the name
  const NAMED = [[/tumble|dryer/i, 'dryer'], [/wash/i, 'washer'], [/dish/i, 'dish'], [/vacuum|hoover/i, 'vacuum'], [/\btv\b|telly|television/i, 'tv'], [/computer|\bpc\b|laptop|desktop|monitor/i, 'pc']];
  const iconOf = (p) => p.icon || (NAMED.find(([re]) => re.test(p.name)) || [0, 'plug'])[1];

  const num = (v) => (v >= 1000 ? Math.round(v).toLocaleString('en-GB') : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  // Pence under a pound, so a small cost isn't £0.00
  const money = (v) => (v >= 0.995 ? gbp(v) : v * 100 >= 9.95 ? `${Math.round(v * 100)}p` : v > 0 && v * 100 < 0.05 ? 'under 0.1p' : `${parseFloat((v * 100).toFixed(1))}p`);
  const watts = (w) => `${Math.round(w).toLocaleString('en-GB')} W`;
  const since1 = (t) => HD.u.fmt(t, { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() === new Date(HD.u.now()).getFullYear() ? {} : { year: 'numeric' }) });
  const monthYear = (t) => HD.u.fmt(t, { month: 'long', year: 'numeric' });
  const waiting = () => (period === 'year' || period === 'life' ? !full : !loadedAt);

  // What a device used in the period picked: { v: [kWh, £], about: the £ is partly estimated,
  // note, tip }, or null
  function use(p) {
    if (!p.id && !(period === 'life' && p.life)) return null;
    if (period !== 'life') {
      const st = starts(HD.u.now()); const v = sum(p.id, st[period]);
      const late = period === 'year' && full && first[p.id] > st.year + DAY;
      return v && { v, note: late ? `since ${since1(first[p.id])}` : '', tip: '' };
    }
    const l = full && lifetime(p); if (!l) return null;
    const tip = l.est != null ? `About ${gbp(l.est)} for the ${num(l.before)} kWh used from ${monthYear(sinceOf(p))} until recording began on ${since1(l.since)}: spread evenly, all from the grid at your day rate (the UK average before your tariffs begin), with no battery or solar. Then ${gbp(l.v[1] - l.est)} as recorded.`
      : l.since ? `${num(l.before)} kWh was used before Home Assistant began recording on ${since1(l.since)}, so it isn't in the cost` : first[p.id] ? `Recorded since ${since1(first[p.id])}` : '';
    return { v: l.v, about: l.est != null, part: !!l.since && l.est == null, note: l.since && l.est == null ? `cost since ${since1(l.since)}` : '', tip };
  }

  // The small chart's bars: { tip, v: id → [kWh, £] or null, now: in the period picked }
  function slots() {
    const now = HD.u.now(); const today = midnight(now); const { fmt } = HD.u; const from = starts(now)[period];
    if (period === 'today') {
      return Array.from({ length: 24 }, (_, i) => { const d = new Date(today); d.setHours(i); const t = d.getTime();
        return { tip: fmt(t, { hour: '2-digit', minute: '2-digit' }), v: (id) => (hours[id] || {})[t] || null, now: true }; });
    }
    if (period === 'week' || period === 'month') {
      const n = period === 'week' ? 14 : 30;
      return Array.from({ length: n }, (_, i) => { const t = addDays(today, i - n + 1);
        return { tip: fmt(t, { weekday: 'short', day: 'numeric', month: 'short' }), v: (id) => (daysOf(id) || {})[dayKey(t)] || null, now: t >= from }; });
    }
    return Array.from({ length: 12 }, (_, i) => { const a = monthStart(now, 11 - i); const b = monthStart(now, 10 - i);
      return { tip: fmt(a, { month: 'long', year: 'numeric' }), v: (id) => sum(id, a, b), now: period === 'life' || a >= from }; });
  }
  function sparkHtml(p, cols) {
    if (!p.id) return '<div class="ap-spark"></div>';
    const vs = cols.map((c) => c.v(p.id)); const top = Math.max(...vs.map((v) => (v ? v[0] : 0)), 1e-9);
    return `<div class="ap-spark" aria-hidden="true">${cols.map((c, i) => { const v = vs[i]; const h = v && v[0] > 0.0005 ? Math.max(6, (v[0] / top) * 100) : 0;
      return `<span title="${esc(`${c.tip}: ${v ? `${num(v[0])} kWh, ${money(v[1])}` : 'nothing recorded'}`)}"><i class="${h ? (c.now ? 'now' : '') : 'nil'}"${h ? ` style="height:${h.toFixed(0)}%"` : ''}></i></span>`; }).join('')}</div>`;
  }

  function tileHtml(p, cols) {
    const on = p.sw ? S().state(p.sw) === 'on' : null; const w = p.power ? S().num(p.power) : null;
    const ic = iconOf(p); const offline = p.sw && !S().available(p.sw);
    // Ask before switching (stops a stray tap turning a computer off); `confirm: false` on a plug
    // skips it. One with `guard: 'dryer'` warns harder while the dryer is mid-cycle.
    const guarded = on && p.guard === 'dryer' && HD.dryer && HD.dryer.isBusy();
    const msg = guarded ? `The tumble dryer is drying, and switching off this plug stops it mid-cycle. Turn off ${p.name} anyway?` : `Turn ${on ? 'off' : 'on'} ${p.name}?`;
    const ask1 = p.confirm === false && !guarded ? '' : ` data-confirm="${esc(msg)}"`;
    // The washing machine's own card knows whether it's running; its energy counter doesn't say
    const washing = ic === 'washer' && !p.sw && w == null && HD.washer && HD.washer.enabled() ? HD.washer.isBusy() : null;
    const now = offline ? 'Offline' : on === false ? 'Off' : w != null ? watts(w) : washing != null ? (washing ? 'Running' : 'Not running') : on ? 'On' : '';
    const lit = !offline && on !== false && (w != null ? w >= 5 : !!washing);
    const turning = lit && (washing || (ic === 'dryer' && p.guard === 'dryer' && guarded));
    const u = use(p);
    return `<li class="ap-tile ${lit ? 'lit' : ''} ${on === false || offline ? 'off' : ''} ${p.id ? 'has-history' : ''}" style="--tone:${tone(p)}"${p.id ? ` data-ap-history="${p.key}"` : ''}>
      <div class="ap-live"><span class="ap-icon ${ic === 'dryer' ? 'td-icon' : ic === 'washer' ? 'wm-icon' : ''} ${turning ? 'running' : ''}">${icon(ic)}</span><span class="ap-now">${now}</span>
        ${p.sw ? `<button class="ap-switch ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}" aria-label="${esc(p.name)}" data-toggle="${esc(p.sw)}"${ask1} ${offline ? 'disabled' : ''}><i></i></button>` : ''}</div>
      ${p.id ? `<button class="ap-name" aria-label="${esc(`${p.name}: history`)}">${esc(p.name)}</button>` : `<span class="ap-name">${esc(p.name)}</span>`}
      <p class="ap-fig"${u && u.tip ? ` title="${esc(u.tip)}"` : ''}>${u ? `<b>${u.about ? '≈ ' : ''}${money(u.v[1])}</b><span>${num(u.v[0])} kWh</span>${u.note ? `<small>${u.note}</small>` : ''}`
        : `<b class="none">${p.id && waiting() ? '…' : '–'}</b><span>${p.id ? '' : 'No energy reading'}</span>`}</p>
      ${sparkHtml(p, cols)}
    </li>`;
  }

  // The period's total, and a bar of each one's share of it
  function totalHtml(all) {
    const us = all.map((p) => ({ p, u: use(p) })).filter((x) => x.u);
    const t = us.reduce((a, x) => [a[0] + x.u.v[0], a[1] + x.u.v[1]], [0, 0]);
    const ws = all.filter((p) => p.power && !(p.sw && (!S().available(p.sw) || S().state(p.sw) !== 'on'))).map((p) => S().num(p.power)).filter((w) => w != null);
    const share = (x) => (t[0] > 0 ? x.u.v[0] / t[0] : 0);
    const shown = us.filter((x) => x.u.v[0] > 0);
    const say = (x) => `${x.p.name} ${share(x) < 0.01 ? 'under 1' : Math.round(share(x) * 100)}%`;
    return `<div class="ap-total">
      <p class="ap-hero"><b>${us.length ? `${us.some((x) => x.u.about) ? '≈ ' : ''}${money(t[1])}` : waiting() ? '…' : '–'}</b><span>${us.length ? `${num(t[0])} kWh ${PERIODS[period].words}` : ''}</span></p>
      ${ws.length ? `<p class="ap-draw"><b>${watts(ws.reduce((a, w) => a + w, 0))}</b><span>on the plugs now</span></p>` : ''}
      <div class="ap-mix" role="img" aria-label="${esc(shown.length ? `Share of the electricity: ${shown.map(say).join(', ')}` : 'Nothing used yet')}">${shown.map((x) => `<span style="--tone:${tone(x.p)};flex-grow:${(share(x) * 1000).toFixed(1)}" title="${esc(`${say(x)}, ${num(x.u.v[0])} kWh`)}">${icon(iconOf(x.p))}<em>${Math.round(share(x) * 100)}%</em></span>`).join('')}</div>
    </div>`;
  }

  function html() {
    const all = list(); if (!all.length) return '';
    const cols = slots();
    return `<section class="panel wide ap-panel">
      <header><h2>Plugs and appliances</h2><div class="ap-tools">
        <div class="seg" role="group" aria-label="Period">${Object.entries(PERIODS).map(([k, x]) => `<button data-ap-period="${k}" class="${period === k ? 'on' : ''}" aria-pressed="${period === k}">${x.tab}</button>`).join('')}</div>
        <button class="btn ghost ap-open" data-ap-history="all">${icon('chart')}History</button></div></header>
      ${all.some((p) => p.id) ? totalHtml(all) : ''}
      <ul class="ap-tiles" style="--wide:${all.length <= 6 ? all.length : Math.ceil(all.length / 2)}">${all.map((p) => tileHtml(p, cols)).join('')}</ul>
      <p class="note">${PERIODS[period].bars}${period === 'life' && all.some((p) => (use(p) || {}).part) ? ' Use from before recording began isn’t in the cost.' : ''} Tap a tile for its history.</p>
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
        return { label: fmt(t, { day: 'numeric', month: 'short' }), tip: `${fmt(t, { weekday: 'short', day: 'numeric', month: 'short' })}${i === 30 ? ' (so far)' : ''}`, v: (id) => (daysOf(id) || {})[dayKey(t)] || null }; });
    }
    return Array.from({ length: 12 }, (_, i) => { const a = monthStart(now, 11 - i); const b = monthStart(now, 10 - i);
      return { label: fmt(a, { month: 'short' }), tip: `${fmt(a, { month: 'long', year: 'numeric' })}${i === 11 ? ' (so far)' : ''}`, v: (id) => sum(id, a, b) }; });
  }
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
      <ul class="ap-share">${[{ key: 'all', name: 'All of these', v: total(all, u), c: 'var(--muted)' }, ...all.map((p) => ({ key: p.key, name: p.name, v: total([p], u), c: tone(p), bar: true })).sort((a, b) => b.v - a.v)]
        .map((x) => `<li><button data-ap-who="${x.key}" class="${who === x.key ? 'on' : ''}" aria-pressed="${who === x.key}" style="--tone:${x.c}"><span>${esc(x.name)}</span><i>${x.bar ? `<b style="width:${Math.max(0, (x.v / biggest) * 100).toFixed(1)}%"></b>` : ''}</i><em>${show(x.v)}</em></button></li>`).join('')}</ul>
      <p class="note">Cost follows where the power came from each hour: the grid at that hour's rate, the battery at the cheap rate, solar free.${HD.tracker && HD.tracker.panel ? ` The full table, month by month, is on the Devices page of the <a href="${esc(HD.ha.baseUrl() + HD.tracker.panel)}" target="_top">Energy Tracker</a>.` : ''}</p>`);
    const box = dialog.querySelector('#ap-chart'); const key = [who, span, unit, version].join('|');
    if (box._key === key) return;
    box._key = key;
    HD.chart.bars(box, {
      label: `${who === 'all' ? 'All plugs and appliances' : chosen[0].name}, ${SPANS[span]}`, height: 220,
      categories: cols.map((c) => c.label), tipLabels: cols.map((c) => c.tip),
      format: (v, tick) => (u ? (tick ? `£${v}` : gbp(v)) : tick ? `${v}` : `${num(v)} kWh`),
      series: [{ name: who === 'all' ? 'All' : chosen[0].name, values: cols.map((c) => { const v = chosen.map((p) => c.v(p.id)).filter(Boolean); return v.length ? v.reduce((a, x) => a + x[u], 0) : null; }), color: who === 'all' ? 'var(--accent)' : tone(chosen[0]),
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
  document.addEventListener('click', (ev) => { 
    if (!ev.target.closest || ev.target.closest('[data-toggle]')) return;   // a tile's switch isn't its history
    const t = ev.target.closest('[data-ap-period]');
    if (t) {
      period = t.dataset.apPeriod; try { localStorage.setItem('hd.ap.period', period); } catch (e) { /* storage blocked */ }
      HD.views.devices.update(); const b = document.querySelector(`[data-ap-period="${period}"]`); if (b) b.focus({ preventScroll: true });
      return;
    }
    const b = ev.target.closest('[data-ap-history]'); if (b) open(b.dataset.apHistory);
  });

  HD.appliances = { html, load, extraIds, housePrice, sum, lifetime, estimate, list, toneOf };
})();
