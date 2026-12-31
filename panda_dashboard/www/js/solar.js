/*
 * Solar forecast: the kWh each string should make, hour by hour, today and tomorrow.
 *
 * config.solarForecast = {
 *   strings: [{ name, energy, kwp, tilt, azimuth }],
 *                 // energy: the string's lifetime kWh counter (Home Assistant statistics)
 *                 // kwp: its panels' rating · tilt: degrees from flat (default 35)
 *                 // azimuth: which way it faces: 0 south, -90 east, 90 west (default 0)
 *   lat, lon,     // default: Home Assistant's home zone
 * }
 * Off unless it's set, because the place is sent to Open-Meteo, rounded to 0.01° (about 1 km).
 *
 * Open-Meteo (open-meteo.com, free for home use, CC BY 4.0) gives the sunlight falling on a
 * panel at that angle, averaged over each hour. What a string makes of it depends on shade,
 * the real angle and losses, so that is learned: its own output over the last LEARN_DAYS
 * against the sunlight there was, for each hour of the day, the latest days counting most.
 * An angle that's a bit out, a tree in the afternoon or a new panel sorts itself out in days.
 */
window.HD = window.HD || {};

(function () {
  const S = () => HD.store;
  const H = 3600e3; const DAY = 864e5;
  const LEARN_DAYS = 28;
  const HALF_LIFE = 10;      // days: how fast older days stop counting
  const cfg = () => HD.config.solarForecast || null;
  const enabled = () => !!(cfg() && (cfg().strings || []).length);

  let data = null; let at = 0; let busy = null; let failed = false;

  const midnight = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function place() {
    const c = cfg(); const z = S().get('zone.home'); const a = (z && z.attributes) || {};
    const lat = c.lat ?? a.latitude; const lon = c.lon ?? a.longitude;
    return lat == null || lon == null ? null : { lat: (+lat).toFixed(2), lon: (+lon).toFixed(2) };
  }

  // Sunlight on one angle: Map hour start (ms) → kWh per kWp in ideal conditions
  async function sunlight(where, tilt, azimuth) {
    const q = `latitude=${where.lat}&longitude=${where.lon}&hourly=global_tilted_irradiance&tilt=${tilt}&azimuth=${azimuth}&past_days=${LEARN_DAYS}&forecast_days=3&timeformat=unixtime`;
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 20e3);
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: ac.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const h = (await r.json()).hourly; const m = new Map();
      // Each time is the end of the hour averaged
      h.time.forEach((t, i) => { const v = h.global_tilted_irradiance[i]; if (v != null) m.set(t * 1000 - H, v / 1000); });
      return m;
    } finally { clearTimeout(timer); }
  }

  // How much of the ideal a string makes at each hour of the day. made, sun: Maps of hour
  // start → kWh. Hours with little to go on lean towards the string's average.
  function learn(made, sun, kwp, until) {
    const got = new Array(24).fill(0); const had = new Array(24).fill(0); let G = 0; let A = 0;
    sun.forEach((s, t) => {
      if (t < until - LEARN_DAYS * DAY || t >= until || !made.has(t) || s <= 0) return;
      const w = Math.pow(0.5, (until - t) / DAY / HALF_LIFE); const h = new Date(t).getHours();
      got[h] += w * made.get(t); had[h] += w * s * kwp; G += w * made.get(t); A += w * s * kwp;
    });
    const all = A > 0 ? G / A : 0.8;      // nothing recorded yet: a usual figure
    const k = 0.3 * kwp;                  // kWh of ideal output before an hour speaks for itself
    return got.map((g, h) => Math.min(2.5, (g + k * all) / (had[h] + k)));
  }
  const expected = (sun, share, kwp) => { const m = new Map(); sun.forEach((s, t) => m.set(t, s * kwp * share[new Date(t).getHours()])); return m; };

  // Resolves to true when it fetched a new forecast
  function load() {
    if (!enabled() || busy) return busy || Promise.resolve(false);
    if (at && Date.now() - at < (failed ? 10 * 60e3 : H)) return Promise.resolve(false);
    if (S().mode === 'demo') { at = Date.now(); const h = HD.demo.solarForecast(); data = { hours: h }; return Promise.resolve(true); }
    const where = place(); if (!where || S().mode !== 'live') return Promise.resolve(false);
    busy = (async () => {
      at = Date.now();
      try {
        const list = cfg().strings; const now = Date.now(); const from = midnight(now) - LEARN_DAYS * DAY;
        const angles = [...new Set(list.map((x) => `${x.tilt ?? 35}|${x.azimuth ?? 0}`))];
        const [suns, stats] = await Promise.all([
          Promise.all(angles.map((a) => sunlight(where, ...a.split('|')))),
          HD.ha.stats(list.map((x) => x.energy).filter(Boolean), from, now, 'hour', ['change']),
        ]);
        const hours = new Map(); const shares = [];
        list.forEach((x) => {
          const sun = suns[angles.indexOf(`${x.tilt ?? 35}|${x.azimuth ?? 0}`)]; const kwp = Number(x.kwp) || 1;
          const made = new Map((stats[x.energy] || []).map((r) => [r.start, Math.max(0, r.change || 0)]));
          const share = learn(made, sun, kwp, Math.floor(now / H) * H); shares.push(share);
          expected(sun, share, kwp).forEach((v, t) => { if (t >= midnight(now)) hours.set(t, (hours.get(t) || 0) + v); });
        });
        data = { hours, shares }; failed = false;
      } catch (e) { failed = true; console.warn('Solar forecast unavailable', e); }
    })().then(() => !failed).finally(() => { busy = null; });
    return busy;
  }

  // kWh expected in the hour starting at ts, or null when there's no forecast for it
  const hour = (ts) => (data && data.hours.has(ts) ? data.hours.get(ts) : null);
  function between(a, b) {
    if (!data) return null;
    let sum = 0; let any = false;
    data.hours.forEach((v, t) => { const f = (Math.min(b, t + H) - Math.max(a, t)) / H; if (f > 0) { sum += v * f; any = true; } });
    return any ? sum : null;
  }
  // Today: what's been made plus what's still expected. Tomorrow: the whole day.
  function today() {
    const now = HD.u.now(); const end = midnight(midnight(now) + 1.5 * DAY);
    const left = between(now, end); const made = S().num((HD.config.energy || {}).pvToday);
    return left == null ? null : { left, total: (made || 0) + left };
  }
  function tomorrow() { const a = midnight(midnight(HD.u.now()) + 1.5 * DAY); return between(a, midnight(a + 1.5 * DAY)); }
  // The day as a line (kW at the middle of each hour), for the Power today chart
  function points(dayStart) {
    if (!data) return [];
    return [...data.hours].filter(([t]) => t >= dayStart && t < dayStart + DAY).sort((a, b) => a[0] - b[0]).map(([t, v]) => [t + H / 2, v]);
  }

  HD.solar = { enabled, place, load, hour, today, tomorrow, points, learn, expected };
})();
