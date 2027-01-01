/*
 * Tariff maths: which rate applies at a given time, and pricing hourly import/export rows.
 * Payback and monthly costs live in the Energy Tracker add-on.
 *
 * The tariff rows (HD.config.tariffs) come from the Energy Tracker when it's installed
 * (setTracker, called by app.js), so rates are entered once, there. Such a row also has
 * `bands` [{ s, e (minutes), p (£/kWh) }], used as they are, whatever their number or times.
 *
 * Live import prices (config.tariffLive): when the rate sensor is available, import
 * prices come from Home Assistant instead of the tariff rows:
 *   - now: the rate sensor's state
 *   - past: the rate sensor's recorder history (so extra cheap slots, e.g. E.ON Next
 *     Drive Smart, are priced as they happened, split by the minute inside each hour)
 *   - future: a planned slot (schedule sensor) gets the slot rate; other hours repeat the
 *     rate seen at the same time on an earlier day that wasn't a slot
 * Anything the sensor can't answer (before its history starts, demo mode) falls back to
 * the tariff rows. Standing charge and export always come from the tariff rows.
 * Set `tariffLive: null` in config.js to price from the tariff rows only.
 */
window.HD = window.HD || {};

(function () {
  const cfg = () => HD.config;
  const S = () => HD.store;

  const DEFAULT_LIVE = {
    rate: 'sensor.eon_import_rate_now',                          // GBP/kWh, the price right now
    slot: 'binary_sensor.eon_smart_slot_active',                 // on during an extra cheap slot
    schedule: 'sensor.tesla_model_y_smart_charging_schedule',    // attribute `schedule`: [{start, end}]
    slotRate: 'input_number.eon_smart_slot_rate',                // GBP/kWh during a slot
  };
  // Set before ha.js subscribes, so these entities are watched (ha.js walks HD.config)
  if (cfg() && !('tariffLive' in cfg())) cfg().tariffLive = DEFAULT_LIVE;
  const L = () => cfg().tariffLive || null;

  // ── Tariff rows (config) ──
  // Local midnight each row starts at, worked out once per set of rows: this is asked for
  // thousands of times when a year of hours is priced
  let starts = null; let startsOf = null;
  const rowStarts = () => {
    const rows = cfg().tariffs;
    if (startsOf !== rows || starts.length !== rows.length) { startsOf = rows; starts = rows.map((r) => new Date(`${r.from}T00:00:00`).getTime()); }
    return starts;
  };
  function rowAt(ts) {
    const at = rowStarts(); let i = 0;
    for (let k = 1; k < at.length; k++) if (ts >= at[k]) i = k;
    return cfg().tariffs[i];
  }
  const rowFrom = (t) => rowStarts()[cfg().tariffs.indexOf(t)] ?? 0;
  const bandAt = (t, ts) => {
    const d = new Date(ts); const m = d.getHours() * 60 + d.getMinutes();
    return t.bands.find((b) => (b.s <= b.e ? m >= b.s && m < b.e : m >= b.s || m < b.e)) || t.bands[0];
  };
  const rowRate = (t, ts) => (t.bands ? bandAt(t, ts).p : rowOffPeak(t, ts) ? t.offPeak : t.peak);
  function rowOffPeak(t, ts) {
    if (t.bands) return t.offPeak < t.peak && bandAt(t, ts).p <= t.offPeak;
    const h = new Date(ts).getHours();
    return t.offPeakStart <= t.offPeakEnd ? h >= t.offPeakStart && h < t.offPeakEnd : h >= t.offPeakStart || h < t.offPeakEnd;
  }

  // The dearest rate (£/kWh) in force that day, for pricing use as if it were all bought in the
  // daytime; null before the rows begin. The tracker's first row is dated 2000 to stand for
  // "before all the others", so it says nothing about what was paid then.
  function dayRate(ts) {
    const t = rowAt(ts);
    return t && ts >= rowFrom(t) && t.from > '2001' ? (t.bands ? Math.max(...t.bands.map((b) => b.p)) : t.peak) : null;
  }

  // ── Rates from the Energy Tracker ──
  // recorded: half hours in the past that weren't at the usual price (extra cheap slots),
  // by their start in ms → £/kWh
  let recorded = new Map();
  const HALF = 1800e3;
  const recordedRate = (ts) => recorded.get(Math.floor(ts / HALF) * HALF) ?? null;
  // periods: HD.tracker.tariffs() → rows like config.js's, oldest first
  function trackerRows(periods) {
    const day = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    return periods.map((p) => {
      const bands = p.bands.map((b) => ({ s: b.s, e: b.e, p: +(b.p * p.vat).toFixed(5) }));
      const lo = Math.min(...bands.map((b) => b.p)); const hi = Math.max(...bands.map((b) => b.p));
      // The cheap window, for cards that name it: the cheapest band (the first, joined with
      // one that carries on over midnight). None at all on a flat rate.
      const cheap = bands.filter((b) => b.p === lo);
      let s = 0; let e = 0;
      if (lo < hi) {
        const late = cheap.find((b) => b.e === 1440); const early = cheap.find((b) => b.s === 0);
        const w = late && early && late !== early ? { s: late.s, e: early.e } : cheap[0];
        s = Math.floor(w.s / 60); e = Math.ceil(w.e / 60);
      }
      return { from: day(p.from), name: p.name, offPeak: lo, peak: hi, offPeakStart: s, offPeakEnd: e, export: p.export, standing: p.standing, bands };
    });
  }
  function setTracker(rows, slots) {
    cfg().tariffs = rows;
    recorded = new Map((slots || []).map(([t, p]) => [t * 1000, p / 100]));
    hourRates.clear();
  }

  // ── Live rates from Home Assistant ──
  let rateHist = [];   // [[ts, GBP/kWh]] sorted, from the rate sensor's history
  let slotHist = [];   // [{start, end}] past slots, from the slot sensor's history
  let loadedAt = 0;

  function liveOn() { const l = L(); return !!(l && l.rate && S().mode === 'live' && S().num(l.rate) != null); }

  function plannedSlots() {
    const l = L(); const list = l && l.schedule ? S().attr(l.schedule, 'schedule') : null;
    return (Array.isArray(list) ? list : [])
      .map((s) => ({ start: Date.parse(s.start), end: Date.parse(s.end) }))
      .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start);
  }
  function slots() { return slotHist.concat(plannedSlots()); }

  // Current and upcoming planned slots for display: back-to-back slots merged, with the
  // planned kWh added up and `extra` set when any part falls outside the tariff's fixed
  // cheap window (E.ON lists slots inside that window too). null when there's no schedule.
  function upcoming(ts) {
    const l = L(); if (!l || !l.schedule || !S().available(l.schedule)) return null;
    const list = S().attr(l.schedule, 'schedule');
    const raw = (Array.isArray(list) ? list : [])
      .map((s) => ({ start: Date.parse(s.start), end: Date.parse(s.end), kwh: Number(s.energy_added_kwh ?? s.energyAddedKwh) }))
      .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > ts && s.end > s.start)
      .sort((a, b) => a.start - b.start);
    const merged = [];
    raw.forEach((s) => {
      const k = Number.isFinite(s.kwh) ? s.kwh : null;
      const last = merged[merged.length - 1];
      if (last && s.start <= last.end) { last.end = Math.max(last.end, s.end); if (k != null) last.kwh = (last.kwh || 0) + k; }
      else merged.push({ start: s.start, end: s.end, kwh: k });
    });
    merged.forEach((m) => {
      m.extra = false;
      for (let t = m.start; t < m.end; t += 15 * 60e3) if (!rowOffPeak(rowAt(t), t)) { m.extra = true; break; }
    });
    return merged;
  }
  function slotRate() {
    const l = L(); const sr = l && l.slotRate ? S().num(l.slotRate) : null;
    return sr != null ? sr : null;
  }
  function inSlot(ts) { return slots().some((s) => ts >= s.start && ts < s.end); }

  function histRate(ts) {
    if (!rateHist.length || ts < rateHist[0][0]) return null;
    let lo = 0; let hi = rateHist.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (rateHist[mid][0] <= ts) lo = mid; else hi = mid - 1; }
    return rateHist[lo][1];
  }
  // from: only what was charged since then (a tariff's start), so an old tariff's rates
  // don't linger for a week after a change
  function knownRates(from = 0) {
    const l = L(); const vals = rateHist.filter((r, i) => (rateHist[i + 1] ? rateHist[i + 1][0] : Infinity) > from).map((r) => r[1]);
    const cur = l ? S().num(l.rate) : null; if (cur != null) vals.push(cur);
    const sr = l && l.slotRate ? S().num(l.slotRate) : null; if (sr != null) vals.push(sr);
    return vals;
  }
  // Cheap/peak split point: halfway between the cheapest and dearest rates seen
  function threshold(ts) {
    const t = rowAt(ts); const v = knownRates(rowFrom(t));
    if (v.length) { const lo = Math.min(...v); const hi = Math.max(...v); if (hi - lo > 0.005) return (lo + hi) / 2; }
    return (t.offPeak + t.peak) / 2;
  }

  // Live import rate at ts, or null when the sensor can't say
  function liveRate(ts) {
    if (!liveOn()) return null;
    const l = L(); const now = Date.now();
    if (Math.abs(ts - now) < 60e3) return S().num(l.rate);
    if (ts < now) return histRate(ts);
    if (rowFrom(rowAt(ts)) > now) return null;   // a rate change still to come: its own rates
    if (inSlot(ts)) { const sr = l.slotRate ? S().num(l.slotRate) : null; return sr != null ? sr : Math.min(...knownRates()); }
    for (let d = 1; d <= 7; d++) {
      const p = ts - d * 864e5;
      if (p >= now || inSlot(p)) continue;
      if (p < rowFrom(rowAt(ts))) break;         // charged on the tariff before this one
      const r = histRate(p); if (r != null) return r;
    }
    return null;
  }

  // Cheap window hours from the rate history (ignoring slots): the latest change into
  // and out of the cheap rate. Null until the history has seen both.
  function liveWindow() {
    if (!liveOn() || rateHist.length < 2) return null;
    const th = threshold(Date.now()); let start = null; let end = null;
    for (let i = 1; i < rateHist.length; i++) {
      const [ts, r] = rateHist[i]; const prev = rateHist[i - 1][1];
      if (inSlot(ts) || inSlot(ts - 1)) continue;
      if (prev > th && r <= th) start = new Date(ts).getHours();
      if (prev <= th && r > th) end = new Date(ts).getHours();
    }
    return start != null && end != null ? { offPeakStart: start, offPeakEnd: end } : null;
  }

  // ── Public API (unchanged signatures) ──
  // The tariff row for ts; with live rates, offPeak/peak (and the window, once seen)
  // follow the rate sensor so every card shows the prices actually charged
  function tariffAt(ts) {
    const t = rowAt(ts);
    // The sensor speaks for the tariff in force now, not for earlier or later ones
    if (!liveOn() || t !== rowAt(Date.now())) return t;
    const v = knownRates(rowFrom(t)); const th = threshold(ts);
    const cheap = v.filter((x) => x <= th); const dear = v.filter((x) => x > th);
    const out = { ...t, live: true };
    if (cheap.length) out.offPeak = Math.min(...cheap);
    if (dear.length) out.peak = Math.max(...dear);
    const w = liveWindow(); if (w) Object.assign(out, w);
    return out;
  }

  // Inside a slot from the schedule sensor alone (works even when the rate sensor doesn't)
  function inPlanned(ts) { return plannedSlots().some((s) => ts >= s.start && ts < s.end); }

  function isOffPeak(ts) {
    const r = liveRate(ts);
    if (r != null) return r <= threshold(ts);
    const rec = recordedRate(ts);
    if (rec != null) { const t = rowAt(ts); return rec <= (t.offPeak + t.peak) / 2; }
    if (inPlanned(ts)) return true;
    return rowOffPeak(rowAt(ts), ts);
  }

  // When the next cheap spell starts (ms), planned extra slots included; null when it's cheap now
  // or nothing cheap is coming in the next two days (a flat rate). Rates change on the quarter
  // hour, and each quarter is sampled at its middle, as in priceImport.
  function nextOffPeak(ts) {
    if (isOffPeak(ts)) return null;
    const Q = 900e3;
    let q = (Math.floor(ts / Q) + 1) * Q;
    for (let i = 0; i < 192; i++, q += Q) if (isOffPeak(q + Q / 2)) return q;
    return null;
  }

  function importRate(ts) {
    const r = liveRate(ts);
    if (r != null) return r;
    const rec = recordedRate(ts);
    if (rec != null) return rec;
    const t = rowAt(ts);
    if (inPlanned(ts)) { const sr = slotRate(); return sr != null ? sr : t.offPeak; }
    return rowRate(t, ts);
  }

  // The average import rate over the hour starting at `start` (£/kWh). Past hours are kept,
  // as a year of them is priced for each appliance.
  const hourRates = new Map();
  function hourRate(start) {
    if (hourRates.has(start)) return hourRates.get(start);
    // By the minute where the sensor's own history covers it, else by the half hour
    const step = liveOn() && histRate(start) != null ? 300e3 : HALF; let sum = 0; let n = 0;
    for (let t = start + step / 2; t < start + 3600e3; t += step) { sum += importRate(t); n++; }
    const r = sum / n;
    if (start + 3600e3 < Date.now()) hourRates.set(start, r);
    return r;
  }

  // Price hourly statistics rows ({start, change}) → { kwh, cost, offPeakKwh }.
  // With live rates each hour is priced at its average over 5-minute steps, so a slot
  // that starts or ends mid-hour is split by the minute. Each step is sampled at its
  // middle, not its start, so a rate sensor that changes a few seconds late at a
  // boundary (e.g. midnight) doesn't put a whole step at the old rate.
  function priceImport(rows) {
    let kwh = 0; let cost = 0; let off = 0;
    const live = liveOn();
    (rows || []).forEach((r) => {
      const v = Math.max(0, r.change || 0);
      kwh += v;
      if (!live) {   // by the half hour, as tariffs change on them
        [r.start + HALF / 2, r.start + HALF * 1.5].forEach((ts) => { cost += (v / 2) * importRate(ts); if (isOffPeak(ts)) off += v / 2; });
        return;
      }
      let sum = 0; let cheapN = 0; const N = 12;
      for (let i = 0; i < N; i++) { const ts = r.start + i * 300e3 + 150e3; sum += importRate(ts); if (isOffPeak(ts)) cheapN++; }
      cost += v * (sum / N); off += v * (cheapN / N);
    });
    return { kwh, cost, offPeakKwh: off };
  }
  function priceExport(rows) {
    let kwh = 0; let credit = 0;
    (rows || []).forEach((r) => { const v = Math.max(0, r.change || 0); kwh += v; credit += v * rowAt(r.start).export; });
    return { kwh, credit };
  }

  // Load 8 days of rate and slot history (refreshed at most every 10 min)
  async function load() {
    const l = L();
    if (!l || !l.rate || S().mode !== 'live' || Date.now() - loadedAt < 10 * 60e3) return;
    const ids = [l.rate, l.slot].filter((id) => id && S().get(id));
    if (!ids.length) return;
    const start = Date.now() - 8 * 864e5;
    const r = await Promise.race([
      HD.ha.callWS({ type: 'history/history_during_period', start_time: new Date(start).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('rate history timed out')), 30e3)),
    ]);
    const t = (row) => ((row.lu || row.lc) * 1000) || Date.parse(row.last_updated || row.last_changed);
    const st = (row) => row.s ?? row.state;
    // The sensors switch a fraction of a second after the minute the rate really changes
    // (00:00:00.2 for midnight). Put such changes on the minute, or an hour priced at its
    // start gets the rate from before the change.
    const onMinute = (ts) => (ts % 60e3 < 5e3 ? ts - (ts % 60e3) : ts);
    rateHist = ((r || {})[l.rate] || []).map((row) => [Math.max(onMinute(t(row)), start), parseFloat(st(row))]).filter(([ts, v]) => Number.isFinite(ts) && Number.isFinite(v));
    const out = []; let open = null;
    ((r || {})[l.slot] || []).forEach((row) => {
      const ts = Math.max(onMinute(t(row)), start); const on = st(row) === 'on';
      if (on && open == null) open = ts;
      else if (!on && open != null) { out.push({ start: open, end: ts }); open = null; }
    });
    if (open != null) out.push({ start: open, end: Date.now() });
    slotHist = out; loadedAt = Date.now(); hourRates.clear();
  }

  HD.tariff = { rowAt, dayRate, tariffAt, isOffPeak, nextOffPeak, importRate, hourRate, recordedRate, priceImport, priceExport, load, slots, liveRate, upcoming, slotRate, trackerRows, setTracker };
})();
