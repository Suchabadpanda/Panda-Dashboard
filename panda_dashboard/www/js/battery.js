/*
 * Battery plan: how far the battery needs charging in the next cheap window to carry the house
 * through the peak hours after it, and what's left to buy or sell.
 *
 * An estimate, hour by hour:
 *   use    the house's average for that hour over the last 7 whole days, car charging left out
 *          (totals.load − totals.ev, hourly statistics), then adjusted for how cold it will be:
 *   cold   the Energy Tracker's extra heat pump kWh a day per °C colder × how much colder the
 *          forecast is than those 7 days were, spread evenly over the day. Needs the tracker and
 *          an hourly forecast a day long; without them the 7-day average stands.
 *   solar  the best of the last 14 days for that hour, scaled by the hourly cloud forecast
 *          (Kasten–Czeplak: × (1 − 0.75·cloud^3.4)); without a forecast, the 7-day average.
 *   battery  config energy.capacity (else energy.batteryKwh), kept above energy.batteryReserve %
 *          (default 5), 95% each way. Not discharged in the cheap window (house runs off the
 *          grid then, as the SigenStor is set up).
 * The plan is the lowest charge (in 5% steps, plus 5% for forecast error) that buys no more at
 * peak than a full charge would. Charging more doesn't cost extra at peak, it just carries over.
 *
 * HD.battery.alerts() → Attention item when even a full charge is likely to leave energy.shortAlert
 *   (£, default 1; false = off) or more to buy at peak: from 9 hours before the cheap window until it ends.
 */
window.HD = window.HD || {};

(function () {
  const C = () => HD.config;
  const S = () => HD.store;
  const H = 3600e3;
  const EFF = 0.95;
  const nowTs = HD.u.now;
  const midnight = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };

  let hist = null; let histAt = 0;
  let forecast = null; let forecastAt = 0;
  let busy = null;

  async function loadHistory() {
    const t = C().energy.totals; const today = midnight(nowTs());
    const res = await HD.ha.stats([t.load, t.ev, t.pv].filter(Boolean), today - 14 * 864e5, today, 'hour', ['change']);
    const byHour = (id) => new Map((res[id] || []).map((r) => [r.start, Math.max(0, r.change || 0)]));
    const load = byHour(t.load); const ev = byHour(t.ev); const pv = byHour(t.pv);
    const use = Array.from({ length: 24 }, () => []); const sun = Array.from({ length: 24 }, () => []);
    load.forEach((v, ts) => { if (ts >= today - 7 * 864e5) use[new Date(ts).getHours()].push(Math.max(0, v - (ev.get(ts) || 0))); });
    pv.forEach((v, ts) => sun[new Date(ts).getHours()].push(v));
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    if (!use.some((a) => a.length)) return null;
    return {
      use: use.map(avg),
      pvBest: sun.map((a) => (a.length ? Math.max(...a) : 0)),
      pvAvg: sun.map((a) => avg(a.slice(-7))),
    };
  }

  // Resolves to true when it fetched something new
  function load() {
    if (busy) return busy;
    const jobs = [];
    if (!hist || Date.now() - histAt > 3 * H) jobs.push(loadHistory().then((h) => { hist = h; histAt = Date.now(); }).catch((e) => console.warn('Battery plan history unavailable', e)));
    if (C().weather && (!forecast || Date.now() - forecastAt > 30 * 60e3)) jobs.push(HD.ha.hourlyForecast().then((f) => { forecast = f; forecastAt = Date.now(); }));
    busy = Promise.all(jobs).then(() => jobs.length > 0).finally(() => { busy = null; });
    return busy;
  }

  // Solar expected in the hour starting at ts (kWh)
  function solarAt(ts) {
    const own = HD.solar && HD.solar.hour(ts); if (own != null) return own;
    const h = new Date(ts).getHours();
    const f = forecast && forecast.find((x) => Math.abs(Date.parse(x.datetime) - ts) < H / 2);
    if (f && f.cloud_coverage != null) return hist.pvBest[h] * (1 - 0.75 * Math.pow(f.cloud_coverage / 100, 3.4));
    return hist.pvAvg[h];
  }

  // The next cheap window (or the one we're in): [start, end] on hour boundaries
  function cheapWindow(now) {
    const off = (ts) => HD.tariff.isOffPeak(ts);
    let ts = new Date(now).setMinutes(0, 0, 0);
    let i = 0;
    if (off(ts)) { while (i++ < 48 && off(ts - H)) ts -= H; } else { while (i++ < 48 && !off(ts)) ts += H; }
    const start = ts; let end = ts;
    i = 0; while (i++ < 48 && off(end)) end += H;
    let next = end; i = 0; while (i++ < 48 && !off(next)) next += H;
    return { start, end, next };
  }

  // How much more (or less) the heat pump will use over the 24 hours to `end` than it did on an
  // average day of the last 7, from the forecast: { kwh, temp, week } or null when it can't be told.
  // Where the forecast starts later than that, its first 24 hours: always day and night together,
  // as a day's average is what the week's is
  const BASE_C = 15.5;      // the tracker's base: above this no heating is needed
  const COVER = 22;         // hours of the 24 the forecast has to have
  function coldEffect(end) {
    const w = HD.tracker && HD.tracker.weather;
    if (!w || !(w.perDegree > 0) || !forecast) return null;
    const f = String(S().attr(C().weather, 'temperature_unit') || '').includes('F');
    const from = Math.max(end - 24 * H, Math.min(...forecast.map((x) => Date.parse(x.datetime))));
    const temps = forecast.filter((x) => { const ts = Date.parse(x.datetime); return ts >= from && ts < from + 24 * H && Number.isFinite(x.temperature); })
      .map((x) => (f ? (x.temperature - 32) / 1.8 : x.temperature));
    if (temps.length < COVER) return null;
    const temp = temps.reduce((a, b) => a + b, 0) / temps.length;
    const more = w.perDegree * (Math.min(BASE_C, w.week) - Math.min(BASE_C, temp));
    // Milder weather can only take away the heating, not the hot water
    return { kwh: Math.max(more, -Math.max(0, w.weekKwh - (w.warmDay || 0))), temp, week: w.week };
  }

  // Run the battery through [from, to) starting with e kWh; hours already in the cheap window don't discharge.
  // extra: kWh a day on top of the 7-day average
  function simulate(e, from, to, cap, reserve, trace, extra = 0) {
    let imp = 0; let exp = 0; let used = 0; let solar = 0; let fromBat = 0; let runOut = null; let impCost = 0; let expCredit = 0;
    for (let ts = from; ts < to; ts = Math.floor(ts / H) * H + H) {
      const slotEnd = Math.min(to, Math.floor(ts / H) * H + H);
      const f = (slotEnd - ts) / H; const hourStart = Math.floor(ts / H) * H;
      const u = Math.max(0, hist.use[new Date(ts).getHours()] + extra / 24) * f; const pv = solarAt(hourStart) * f;
      used += u; solar += pv;
      const t = HD.tariff.tariffAt(ts);
      let net = u - pv;
      if (net > 0) {
        const can = HD.tariff.isOffPeak(ts) ? 0 : Math.max(0, (e - reserve) * EFF);
        const b = Math.min(net, can); e -= b / EFF; fromBat += b; net -= b;
        if (net > 0.01 && !HD.tariff.isOffPeak(ts) && runOut == null) runOut = ts;
        imp += net; impCost += net * HD.tariff.importRate(ts);
      } else {
        const c = Math.min(-net, Math.max(0, (cap - e) / EFF)); e += c * EFF;
        exp += -net - c; expCredit += (-net - c) * t.export;
      }
      if (trace) trace.push([slotEnd, (e / cap) * 100]);
    }
    return { e, imp, exp, used, solar, fromBat, runOut, impCost, expCredit };
  }

  function plan() {
    const en = C().energy;
    const cap = S().num(en.capacity) || en.batteryKwh;
    const soc = S().num(en.soc);
    if (!hist || !cap || soc == null || !C().tariffs) return null;
    const reserve = ((en.batteryReserve ?? 5) / 100) * cap;
    const now = nowTs();
    const w = cheapWindow(now);
    // Until the window starts the battery keeps serving the house
    const before = now < w.start ? simulate((soc / 100) * cap, now, w.start, cap, reserve) : { e: (soc / 100) * cap };
    const atStart = before.e;
    const cold = coldEffect(w.next);
    const run = (pct, trace) => simulate(Math.max(atStart, (pct / 100) * cap), w.end, w.next, cap, reserve, trace, cold ? cold.kwh : 0);
    const full = run(100);
    let target = 100;
    for (let p = 0; p <= 100; p += 5) { if (run(p).imp <= full.imp + 0.25) { target = p; break; } }
    const startPct = Math.ceil((atStart / cap) * 100);
    if (target < 100) target = Math.min(100, target + 5);
    if (target < startPct) target = startPct;
    const traceT = [[w.end, Math.max(atStart / cap, target / 100) * 100]]; const sim = run(target, traceT);
    const traceF = target < 100 ? [[w.end, 100]] : null; if (traceF) run(100, traceF);
    const chargeKwh = Math.max(0, (target / 100) * cap - atStart) / EFF;
    const t = HD.tariff.tariffAt(w.start);
    return {
      cap, soc, atStartPct: (atStart / cap) * 100, window: w, target, chargeKwh, chargeCost: chargeKwh * t.offPeak,
      sim, full, cold, traceT, traceF, leftPct: (sim.e / cap) * 100, fullLeftPct: (full.e / cap) * 100,
      forecastUsed: !!(forecast && forecast.length) || !!(HD.solar && HD.solar.hour(w.end) != null),
    };
  }

  // "−2° on Friday against 6° over the last week: about 9 kWh more for the heat pump", or '' when
  // it makes less than 1 kWh of difference
  function coldText(p) {
    const c = p && p.cold; if (!c || Math.abs(c.kwh) < 1) return '';
    const deg = (v) => `${Math.round(v) < 0 ? '−' : ''}${Math.abs(Math.round(v))}°`;
    return `${deg(c.temp)} on ${HD.u.fmt(p.window.end, { weekday: 'long' })} against ${deg(c.week)} over the last week: about ${HD.u.kwh(Math.abs(c.kwh), 0)} ${c.kwh > 0 ? 'more' : 'less'} for the heat pump`;
  }

  // Worked out once a minute, or when what it's from has changed: Home asks on every update
  let said = { at: 0, of: [], list: [] };
  function alerts() {
    const min = C().energy.shortAlert ?? 1; if (min === false) return [];
    const now = nowTs();
    const of = [hist, forecast, HD.tracker && HD.tracker.weather];
    if (said.at && Math.abs(now - said.at) < 60e3 && of.every((x, i) => x === said.of[i])) return said.list;
    const p = plan(); if (!p) return [];
    said = { at: now, of, list: [] };
    const near = now >= p.window.start - 9 * H && now < p.window.end;
    if (near && p.full.runOut && p.full.impCost >= min) {
      const day = HD.u.fmt(p.window.end, { weekday: 'long' }); const cold = p.cold && p.cold.kwh >= 1 ? ` ${coldText(p)}.` : '';
      said.list.push(['bolt', `Even full, the battery is likely to run out about ${HD.u.fmt(p.full.runOut, { hour: '2-digit', minute: '2-digit' })} on ${day}: roughly ${HD.u.kwh(p.full.imp, 0)} at the day rate (${HD.u.gbp(p.full.impCost)}).${cold}`, 'info', `Empty ${HD.u.fmt(p.full.runOut, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}, ${HD.u.gbp(p.full.impCost)}`, 'Battery']);
    }
    return said.list;
  }

  HD.battery = { load, plan, coldText, alerts };
})();
