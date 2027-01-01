/*
 * Figures from the Energy Tracker add-on (github.com/Suchabadpanda/ha-energy-tracker).
 *
 * The tracker works out the heat pump's COP: from a heat meter where it has one (its
 * heat_meter_* options; here Home Assistant integrals of the heat measured from the heat
 * pump's own flow rate and water temperatures, since 8 Dec 2026), and before that from a
 * model (hot water heat from the cylinder's rise in each reheat, space heating from a
 * Carnot model scaled by the efficiency, eta, the meter measured). Rather than repeat that here, the
 * dashboard asks the tracker for its figures through Home Assistant's ingress, which
 * the browser is already signed in to when the dashboard runs as an add-on panel.
 *
 * HD.tracker.cop → { today, yesterday, month, year, design, hotWater, heating, eta, metered, meteredFrom } or null
 * HD.tracker.weather → the heat pump against the weather: { perDegree (kWh a day more per °C colder),
 *   week (mean outdoor °C of the last 7 whole days), weekKwh (its kWh a day then), warmDay } or null
 *   and `temps`, [['YYYY-MM-DD', mean outdoor °C]] for the last 400 days
 * HD.tracker.driftAlerts() → what the tracker's drift watch found (0.63.0 on), for Attention
 * HD.tracker.income → today's extra income (Axle events etc.) { gbp, entries, pending, estimated, netAfter } or null
 * HD.tracker.incomeYesterday → the same for yesterday (from /api/income's entries) or null
 */
window.HD = window.HD || {};

(function () {
  const S = () => HD.store;
  let base = null;          // the tracker's ingress path, once found
  let slug = null;          // its add-on id, for a link to it
  let tried = 0;            // when the last look-up that found nothing ran
  const state = { cop: null, weather: null, drift: [], income: null, incomeYesterday: null, loadedAt: 0 };

  // The last figures and the tracker's address are kept in this browser, so the card shows
  // at once when the page opens (with its "Updated" time) while fresh ones load, and the
  // two Supervisor look-ups are skipped. Figures from an earlier day are not shown.
  const LS = 'hd.tracker';
  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS) || 'null');
      if (!saved) return;
      if (saved.base && !base) { base = saved.base; slug = saved.slug || null; }
      if (saved.loadedAt && new Date(saved.loadedAt).toDateString() === new Date().toDateString() && !state.cop) {
        Object.assign(state, { cop: saved.cop || null, weather: saved.weather || null, drift: saved.drift || [], income: saved.income || null, incomeYesterday: saved.incomeYesterday || null, loadedAt: saved.loadedAt });
      }
    } catch (e) { /* storage blocked or damaged: start afresh */ }
  }
  function save() {
    try { localStorage.setItem(LS, JSON.stringify({ base, slug, cop: state.cop, weather: state.weather, drift: state.drift, income: state.income, incomeYesterday: state.incomeYesterday, loadedAt: state.loadedAt })); } catch (e) { /* storage blocked */ }
  }
  function forgetBase() {
    base = null;
    try { const saved = JSON.parse(localStorage.getItem(LS) || 'null'); if (saved) { saved.base = null; localStorage.setItem(LS, JSON.stringify(saved)); } } catch (e) { /* storage blocked */ }
  }
  // Local calendar day as YYYY-MM-DD (the tracker's entry days are local days)
  const isoDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const yesterdayKey = () => { const d = new Date(); d.setDate(d.getDate() - 1); return isoDay(d); };

  // A failed look-up is tried again (at most every 10 s): it can fail just because
  // Home Assistant or the Supervisor was busy when the page opened, and giving up for good
  // then left the COP card missing until the page was reloaded.
  async function findTracker() {
    if (base) return base;
    if (tried && Date.now() - tried < 10e3) return null;
    tried = Date.now();
    const want = (HD.config.tracker && HD.config.tracker.slug) || null;
    try {
      const a = await HD.ha.addon((x) => (want ? x.slug === want : /(^|_)energy_tracker$/.test(x.slug)));
      if (!a || a.state !== 'started') return null;
      slug = a.slug;
      const info = await HD.ha.addonInfo(a.slug);
      base = info.ingress_entry ? info.ingress_entry.replace(/\/$/, '') : null;
    } catch (e) { base = null; }   // not an admin, or not under Supervisor
    return base;
  }

  // Given up on after 20 s, so a tracker that's busy or restarting can't leave a load hanging
  async function getJson(path) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 20000);
    try {
      const r = await fetch(`${base}${path}`, { credentials: 'same-origin', cache: 'no-store', signal: ac.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } finally { clearTimeout(timer); }
  }

  // One load at a time: a call while one is running joins it instead of starting another
  let busy = null;
  function load() {
    if (!busy) busy = loadNow().finally(() => { busy = null; });
    return busy;
  }
  // A load that fails (not connected yet, tracker busy or restarting, ingress session lapsed
  // while a phone was asleep) is tried again soon: 15 s, 30 s, 1, 2, 4 then every 5 min,
  // instead of waiting for the next refresh.
  let retryTimer = null; let fails = 0;
  function retrySoon() {
    clearTimeout(retryTimer);
    const wait = Math.min(15e3 * 2 ** fails, 5 * 60e3);
    fails += 1;
    retryTimer = setTimeout(() => { retryTimer = null; if (document.hidden) { pending = true; return; } load(); }, wait);
  }
  let pending = false;      // a retry fell due while the page was hidden

  // /api/heating covers whole days that are over (yesterday, this month, the year), and is the
  // tracker's largest answer by far: asked for once an hour and after midnight, not every time.
  let heat = null; let heatAt = 0;
  // From its days: the last 7 whole ones (at least 5 of them) and the fitted kWh per °C
  function weatherOf(h) {
    if (!h || !(h.per_degree_colder_kwh > 0)) return null;
    const from = new Date(); from.setDate(from.getDate() - 7); const first = isoDay(from); const today = isoDay(Date.now());
    const days = (h.points || []).filter((p) => p.day >= first && p.day < today && p.temperature != null && p.kwh != null);
    if (days.length < 5) return null;
    const mean = (k) => days.reduce((a, p) => a + p[k], 0) / days.length;
    const temps = (h.points || []).slice(-400).filter((p) => p.temperature != null).map((p) => [p.day, p.temperature]);
    return { temps, perDegree: h.per_degree_colder_kwh, week: mean('temperature'), weekKwh: mean('kwh'), warmDay: h.warm_day_kwh ?? null };
  }
  async function heatingFigures() {
    const day = new Date().toDateString();
    if (heat && heat.day === day && Date.now() - heatAt < 3600e3) return heat;
    const h = await getJson('/api/heating');
    heat = { day, eff: h && h.efficiency, design: h && h.design, weather: weatherOf(h) }; heatAt = Date.now();
    if (!heat.eff) heatAt = 0;    // not worked out yet: ask again next time
    return heat;
  }
  // The drift watch changes once a day; a tracker from before 0.63.0 has none
  let driftFor = null; let driftAt = 0; let driftList = [];
  async function driftFigures() {
    const day = new Date().toDateString();
    if (driftFor === day && Date.now() - driftAt < 3600e3) return driftList;
    try {
      const d = await getJson('/api/drift');
      driftList = (d.checks || []).filter((c) => c.tripped).map((c) => ({ name: c.name, direction: c.direction, change: Math.abs(c.change), unit: c.unit, digits: c.digits }));
      driftFor = day; driftAt = Date.now();
    } catch (e) { driftList = []; driftFor = day; driftAt = Date.now(); }
    return driftList;
  }
  function driftAlerts() {
    return state.drift.map((c) => {
      const by = `${c.change.toFixed(c.digits)}${c.unit ? (c.unit === '%' ? '%' : ` ${c.unit}`) : ''}`;
      return ['gauge', `${c.name} has drifted ${c.direction} ${by} in the last week. See Drift watch in the Energy Tracker.`, 'info', `${c.name} ${c.direction === 'down' ? '−' : '+'}${by}`, 'This week'];
    });
  }
  async function loadNow() {
    if (HD.config.tracker === false) return;
    if (S().mode === 'demo') { state.cop = HD.demo.trackerCop || null; state.weather = HD.demo.trackerWeather || null; state.drift = HD.demo.trackerDrift || []; state.income = HD.demo.trackerIncome || null; state.incomeYesterday = HD.demo.trackerIncomeYesterday || null; HD.store.emit(null); return; }
    if (S().mode !== 'live' || !(await findTracker())) { retrySoon(); return; }
    try {
      const [today, heating, extra, drift] = await Promise.all([getJson('/api/today'), heatingFigures(), getJson('/api/income').catch(() => null), driftFigures()]);
      state.drift = drift;
      // Yesterday's extra income: the entries for that day (amount null = not measured yet)
      const yKey = yesterdayKey();
      const yRows = extra && Array.isArray(extra.entries) ? extra.entries.filter((e) => e.day === yKey) : [];
      state.incomeYesterday = yRows.length ? {
        gbp: Math.round(yRows.reduce((a, e) => a + (+e.amount_gbp || 0), 0) * 100) / 100,
        entries: yRows.length,
        pending: yRows.filter((e) => e.amount_gbp == null).length,
        estimated: yRows.some((e) => e.estimated && e.amount_gbp != null),
        day: yKey,
      } : null;
      const t = today && today.by_device && today.by_device.parts && today.by_device.parts.heat_pump;
      const eff = heating.eff;
      state.weather = heating.weather;
      const tEff = t && t.efficiency;
      // The tracker leaves today's COP out while it works its figures out again (after a
      // restart, say): keep the last one from today meanwhile, and ask again soon
      const was = !tEff && state.cop && new Date(state.loadedAt).toDateString() === new Date().toDateString() ? state.cop : null;
      state.cop = {
        today: tEff ? tEff.scop : was ? was.today : null,
        todayKwh: tEff ? tEff.kwh : was ? was.todayKwh : null,
        todayHeat: tEff ? tEff.heat_kwh : was ? was.todayHeat : null,
        heating: tEff ? tEff.heating_scop : was ? was.heating : null,
        hotWater: tEff ? tEff.hot_water_cop : was ? was.hotWater : null,
        yesterday: eff && eff.yesterday ? eff.yesterday.scop : null,
        month: eff && eff.this_month ? eff.this_month.scop : null,
        year: eff && eff.last_12_months ? eff.last_12_months.scop : null,   // measured + modelled days
        design: heating.design ? heating.design.design_scop : null,
        eta: eff ? eff.eta : null,
        measured: eff ? ['measured', 'metered'].includes(eff.eta_source) : false,
        metered: !!(eff && eff.metered_from),
        meteredFrom: eff ? eff.metered_from || null : null,
      };
      const inc = today && today.income;
      state.income = inc ? {
        gbp: +inc.extra_income_gbp || 0,
        entries: inc.entries || 0,
        pending: inc.pending || 0,
        estimated: !!inc.estimated,
        netAfter: inc.net_after_income_gbp,
        day: new Date().toDateString(),
      } : null;
      state.loadedAt = Date.now();
      if (was) retrySoon(); else { fails = 0; clearTimeout(retryTimer); retryTimer = null; }
      save();
      HD.store.emit(null);
    } catch (e) {
      console.warn('Energy tracker unavailable', e);
      // Not found under that path any more (add-on reinstalled): look it up again next time
      if (/HTTP 40[34]/.test(String(e && e.message))) forgetBase();
      retrySoon();
    }
  }

  // The tracker's tariff history: every period with its import bands and VAT, back to
  // whenever they were entered (the dashboard's own tariffs only start in Oct 2025).
  // → [{ from (ms, local midnight), vat (multiplier), dynamic, bands: [{ s, e (minutes), p (£/kWh ex VAT) }] }]
  // `recorded` on the list: past half hours not charged at the usual price, [[start s, p/kWh]]
  let tariffCache = null; let tariffAt = 0;
  async function tariffs() {
    if (HD.config.tracker === false || S().mode !== 'live') return null;
    if (tariffCache && Date.now() - tariffAt < 15 * 60e3) return tariffCache;
    if (!(await findTracker())) return null;
    try {
      const res = await getJson('/api/tariffs');
      const mins = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
      const list = (res.periods || []).map((p) => ({
        from: Date.parse(`${p.effective_from}T00:00:00`), name: p.name, dynamic: p.dynamic || '', live: !!p.live_rates,
        vat: 1 + (Number(p.vat_percent) || 0) / 100,
        // £, as charged: VAT goes on the standing charge but not on export
        standing: ((Number(p.standing_charge_p_per_day) || 0) / 100) * (1 + (Number(p.vat_percent) || 0) / 100),
        export: (Number(p.export_p_per_kwh) || 0) / 100, fixedUntil: p.fixed_until || null,
        bands: (p.import_bands || []).map((b) => ({ s: mins(b.start), e: mins(b.end), p: b.p_per_kwh / 100 })),
      })).filter((p) => Number.isFinite(p.from) && p.bands.length).sort((a, b) => a.from - b.from);
      list.recorded = Array.isArray(res.recorded) ? res.recorded : [];
      tariffCache = list; tariffAt = Date.now();
    } catch (e) { console.warn('Energy tracker tariffs unavailable', e); }
    return tariffCache && tariffCache.length ? tariffCache : null;
  }

  // Import rate helpers over a tariff history from tariffs(). Rates include VAT, £/kWh.
  // A dynamic (half-hourly priced) period has no fixed bands to use, so it returns null
  // and the caller falls back to the dashboard's own tariff for those hours.
  function rates(periods) {
    const periodAt = (ts) => { let cur = null; for (const p of periods) { if (p.from <= ts) cur = p; else break; } return cur; };
    const band = (p, ts) => { const d = new Date(ts); const m = d.getHours() * 60 + d.getMinutes();
      return p.bands.find((b) => (b.s <= b.e ? m >= b.s && m < b.e : m >= b.s || m < b.e)); };
    return {
      periodAt,
      // A period following a live price sensor: the dashboard's live rate where it knows one
      rate(ts) { const p = periodAt(ts); if (!p || p.dynamic) return null; if (p.live) { const r = HD.tariff.liveRate(ts) ?? HD.tariff.recordedRate(ts); if (r != null) return r; } const b = band(p, ts); return b ? b.p * p.vat : null; },
      cheapest(ts) { const p = periodAt(ts); return p && !p.dynamic ? Math.min(...p.bands.map((b) => b.p)) * p.vat : null; },
      isCheap(ts) { const p = periodAt(ts); if (!p || p.dynamic) return null; if (p.live && HD.tariff.liveRate(ts) != null) return HD.tariff.isOffPeak(ts); const b = band(p, ts); return !!b && b.p === Math.min(...p.bands.map((x) => x.p)); },
    };
  }

  // ── The list of plugs and appliances ──
  // The tracker (0.66.1 on) has the full table of what each used. The devices here are offered
  // to it when they differ from what it was last offered: it adds the ones it lacks, and keeps
  // whatever was changed or removed there.
  // When a device was first used can be entered in either place: config.js wins, else the tracker's
  // is used here too. Kept in this browser, so the page opens with it.
  let plugsAt = 0; const SINCE = 'hd.plugs.since'; let firstUsed = {};
  try { firstUsed = JSON.parse(localStorage.getItem(SINCE)) || {}; } catch (e) { /* storage blocked */ }
  function noteFirstUsed(list) {
    const found = Object.fromEntries(list.filter((d) => d.since).map((d) => [d.entity, d.since]));
    if (JSON.stringify(found) === JSON.stringify(firstUsed)) return;
    firstUsed = found; try { localStorage.setItem(SINCE, JSON.stringify(found)); } catch (e) { /* not kept */ }
    HD.store.emit(null);
  }
  async function sharePlugs() {
    if (HD.config.tracker === false || S().mode !== 'live' || !HD.access.canControl() || !HD.appliances) return;
    if (Date.now() - plugsAt < 3600e3) return;
    plugsAt = Date.now();
    const again = () => { plugsAt = Date.now() - 55 * 60e3; };   // in five minutes rather than an hour
    const devices = HD.appliances.list().filter((p) => p.id && /^sensor\.[a-z0-9_]+$/.test(p.id))
      .map((p) => ({ name: String(p.name).slice(0, 40), entity: p.id, lifetime: p.life || '', since: p.ownSince || '', max_kw: p.maxKw || 3.5 }))
      .filter((d, i, all) => all.findIndex((x) => x.entity === d.entity) === i);
    if (!devices.length) return;
    try {
      if (!(await findTracker())) { again(); return; }
      const { offered, devices: there } = (await getJson('/api/plugs')).settings;
      noteFirstUsed(there || []);
      if (!offered) { again(); return; }   // an older tracker, perhaps about to be updated
      const key = (list) => JSON.stringify(list.map((d) => [d.name, d.entity, d.lifetime, d.since, d.max_kw]));
      if (key(offered) === key(devices)) return;
      const r = await fetch(`${base}/api/plugs/offer`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ devices }) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
    } catch (e) { again(); console.warn('Plugs not shared with the Energy Tracker', e); }
  }

  // What the tracker (0.68.0 on) has for each of them, every finished day: id → { 'YYYY-MM-DD': [kWh, £] }.
  // Used instead of this dashboard's own sums, so the two agree: the tracker may know where the
  // house's power came from before Home Assistant did. Kept in this browser between visits.
  const DAYS = 'hd.plugs.days'; let plugDays = null; let daysAt = 0; let daysOn = '';
  try { plugDays = JSON.parse(localStorage.getItem(DAYS) || 'null'); } catch (e) { /* storage blocked */ }
  // True when they changed
  async function loadPlugDays() {
    if (HD.config.tracker === false || S().mode !== 'live') return false;
    const today = isoDay(Date.now());
    if (daysOn === today && Date.now() - daysAt < 30 * 60e3) return false;
    try {
      if (!(await findTracker())) return false;
      const found = (await getJson('/api/plugs/days')).devices; const text = JSON.stringify(found);
      daysOn = today; daysAt = Date.now();
      if (text === JSON.stringify(plugDays)) return false;
      plugDays = found; try { localStorage.setItem(DAYS, text); } catch (e) { /* not kept */ }
      return true;
    } catch (e) { daysOn = today; daysAt = Date.now() - 25 * 60e3; return false; }   // busy, or an older one: again in 5 min
  }

  const EVERY = 5 * 60e3;
  let timer = null;
  function init() {
    if (timer) return;      // one refresh timer, however often this is called
    if (S().mode === 'live' && HD.config.tracker !== false) { restore(); if (state.cop) HD.store.emit(null); }
    load();
    // Every 5 minutes: the tracker works out today's COP afresh every 5 minutes (it was
    // asked every 15, so the card could lag the tracker by up to 20 minutes)
    timer = setInterval(() => { if (!document.hidden) load(); }, EVERY);
    // Back on screen (a phone woken, the app reopened): load now if a retry was missed,
    // nothing has loaded yet, or the last figures are over 5 minutes old.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      if (pending || !state.cop || Date.now() - state.loadedAt > EVERY) { pending = false; load(); }
    });
    // Home Assistant reconnected after a drop: load at once if the figures are missing or old
    let lastMode = S().mode;
    HD.store.on(() => {
      const m = S().mode; if (m === lastMode) return; lastMode = m;
      if (m === 'live' && (!state.cop || Date.now() - state.loadedAt > EVERY) && !document.hidden) { fails = 0; load(); }
    });
  }

  HD.tracker = { init, load, sharePlugs, firstUsed: (id) => firstUsed[id] || null, loadPlugDays, plugDays: (id) => (S().mode === 'live' && HD.config.tracker !== false && plugDays && plugDays[id]) || null, tariffs, rates, driftAlerts, get cop() { return state.cop; }, get weather() { return state.weather; }, get loadedAt() { return state.loadedAt; }, get panel() { return slug ? `/${slug}` : null; },
    // Only today's: after midnight the last figures belong to yesterday until the next load
    get income() { const i = state.income; return i && (S().mode === 'demo' || i.day === new Date().toDateString()) ? i : null; },
    get incomeYesterday() { const i = state.incomeYesterday; return i && (S().mode === 'demo' || i.day === yesterdayKey()) ? i : null; } };
})();
