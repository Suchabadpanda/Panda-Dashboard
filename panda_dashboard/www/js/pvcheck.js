/*
 * Solar string check: is each string making what the sunlight on it should give?
 *
 * The solar forecast (solar.js) learns from the last 28 days, so it gets used to a loss and
 * can't point one out. This sets each string's daily kWh against the sunlight on it that day
 * (Open-Meteo, at the string's own tilt and direction): its "share of ideal". Two checks:
 *
 *   sudden  the last 5 days with enough sun against the 5 or so weeks before them. How much a
 *           string makes of the sun moves about by itself (low sun and shade count for more on a
 *           clear day), so it trips only when it's 30% down AND a tenth below the worst 5 days
 *           in a row of those weeks. All strings down together is said as that: snow, a limit or
 *           the inverter rather than one string.
 *   slow    the last 4 weeks against the same weeks last year, once there are readings from
 *           then: 10% down is dirt, shade that has grown, or a tired panel. Not against other
 *           seasons: the sun's height changes the shade.
 *
 * Needs config.solarForecast. A string there can have `since: 'YYYY-MM-DD'`, the day its panels
 * last changed: days before it aren't used, so set it (and kwp) when panels are added.
 * solarForecast.check: false turns it off.
 *
 * HD.pvcheck.load() (kept 6 h) · html() the lines under Solar strings · alerts() for Home
 */
window.HD = window.HD || {};

(function () {
  const S = () => HD.store; const H = 3600e3; const DAY = 864e5;
  const RECENT = 5; const USUAL_DAYS = 45; const MIN_USUAL = 10;
  const MIN_IDEAL = 1;       // kWh a string would ideally make: less sun than this says little
  const SUDDEN = 0.30; const BELOW_WORST = 0.9; const SLOW = 0.10;
  const cfg = () => HD.config.solarForecast || null;
  const enabled = () => !!(cfg() && cfg().check !== false && (cfg().strings || []).some((x) => x.energy && x.kwp));

  const sum = (a, k) => a.reduce((t, x) => t + x[k], 0);
  const shareOf = (days) => (days.length ? sum(days, 'made') / sum(days, 'ideal') : null);

  // One string: days [{ day (ms), made, ideal }] oldest first, up to yesterday, and the same
  // for the matching weeks last year
  function assess(days, lastYear = []) {
    const usable = days.filter((d) => d.ideal >= MIN_IDEAL && d.made != null);
    const recent = usable.slice(-RECENT); const usual = usable.slice(0, -RECENT);
    const out = { recent: null, usual: null, drop: null, sudden: false, year: null, yearDrop: null, slow: false, days: recent.length };
    if (recent.length === RECENT && usual.length >= MIN_USUAL) {
      out.recent = shareOf(recent); out.usual = shareOf(usual); out.drop = 1 - out.recent / out.usual;
      let worst = Infinity;
      for (let i = 0; i + RECENT <= usual.length; i++) worst = Math.min(worst, shareOf(usual.slice(i, i + RECENT)));
      out.sudden = out.drop >= SUDDEN && out.recent < worst * BELOW_WORST;
    }
    const month = usable.slice(-28); const then = lastYear.filter((d) => d.ideal >= MIN_IDEAL && d.made != null);
    if (month.length >= MIN_USUAL && then.length >= MIN_USUAL) {
      out.now = shareOf(month); out.year = shareOf(then); out.yearDrop = 1 - out.now / out.year;
      out.slow = !out.sudden && out.yearDrop >= SLOW;
    }
    return out;
  }
  // Down together: something they share, not a string
  const together = (list) => { const known = list.filter((x) => x.drop != null); return known.length > 1 && known.every((x) => x.drop >= SUDDEN) && known.some((x) => x.sudden); };

  // ── Loading ──
  const midnight = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const iso = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  // Local day → kWh per kWp in ideal conditions. Each time is the end of the hour averaged.
  async function sunlight(host, query, tilt, azimuth) {
    const at = HD.solar.place(); if (!at) throw new Error('no home position');
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 20e3);
    try {
      const r = await fetch(`https://${host}/v1/forecast?latitude=${at.lat}&longitude=${at.lon}&hourly=global_tilted_irradiance&tilt=${tilt}&azimuth=${azimuth}&timeformat=unixtime&${query}`, { signal: ac.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const h = (await r.json()).hourly; const m = new Map();
      h.time.forEach((t, i) => { const v = h.global_tilted_irradiance[i]; if (v != null) { const d = midnight(t * 1000 - H); m.set(d, (m.get(d) || 0) + v / 1000); } });
      return m;
    } finally { clearTimeout(timer); }
  }
  const join = (sun, rows, kwp, from, to, since) => {
    const made = new Map((rows || []).map((r) => [midnight(r.start + H), Math.max(0, r.change || 0)]));
    return [...sun].filter(([d]) => d >= Math.max(from, since || 0) && d < to && made.has(d)).sort((a, b) => a[0] - b[0]).map(([d, s]) => ({ day: d, ideal: s * kwp, made: made.get(d) }));
  };

  const LS = 'hd.pvcheck'; let list = null; let at = 0; let busy = null;
  const key = () => JSON.stringify([iso(Date.now()), cfg().strings]);
  function load() {
    if (!enabled() || busy) return busy || Promise.resolve(false);
    if (at && Date.now() - at < 6 * H) return Promise.resolve(false);
    if (S().mode === 'demo') { at = Date.now(); list = HD.demo.pvCheck().map((x) => ({ name: x.name, ...assess(x.days, x.lastYear) })); return Promise.resolve(true); }
    if (S().mode !== 'live') return Promise.resolve(false);
    try { const k = JSON.parse(localStorage.getItem(LS) || 'null'); if (k && k.key === key()) { list = k.list; at = Date.now(); return Promise.resolve(true); } } catch (e) { /* storage blocked */ }
    busy = (async () => {
      at = Date.now();
      try {
        const strings = cfg().strings.filter((x) => x.energy && x.kwp); const ids = strings.map((x) => x.energy);
        const today = midnight(Date.now()); const from = midnight(today - USUAL_DAYS * DAY + 12 * H);
        const y = new Date(today); y.setFullYear(y.getFullYear() - 1); const yTo = midnight(y.getTime() + 14 * DAY); const yFrom = midnight(y.getTime() - 35 * DAY);
        const [now, then] = await Promise.all([
          HD.ha.stats(ids, from, today, 'day', ['change']),
          HD.ha.stats(ids, yFrom, yTo, 'day', ['change']).catch(() => ({})),
        ]);
        const angle = (x) => [x.tilt ?? 35, x.azimuth ?? 0]; const cache = {};
        const sun = (host, q, x) => { const [t, a] = angle(x); const k = `${host}|${t}|${a}`; if (!cache[k]) cache[k] = sunlight(host, q, t, a); return cache[k]; };
        list = await Promise.all(strings.map(async (x) => {
          const since = x.since ? Date.parse(`${x.since}T00:00:00`) : 0;
          const days = join(await sun('api.open-meteo.com', `past_days=${USUAL_DAYS}&forecast_days=1`, x), now[x.energy], x.kwp, from, today, since);
          // Last year's sunlight only where there are readings to set against it
          let lastYear = [];
          if (since < yFrom && (then[x.energy] || []).filter((r) => (r.change || 0) > 0.05).length >= MIN_USUAL) {
            const old = await sun('historical-forecast-api.open-meteo.com', `start_date=${iso(yFrom)}&end_date=${iso(yTo)}`, x).catch((e) => { console.warn('Last year’s sunlight unavailable', e); return new Map(); });
            lastYear = join(old, then[x.energy], x.kwp, yFrom, yTo, since);
          }
          return { name: x.name, ...assess(days, lastYear) };
        }));
        try { localStorage.setItem(LS, JSON.stringify({ key: key(), list })); } catch (e) { /* storage blocked */ }
        return true;
      } catch (e) { console.warn('Solar string check unavailable', e); at = Date.now() - 5.5 * H; return false; }
    })().finally(() => { busy = null; });
    return busy;
  }

  // ── Showing ──
  const p = (v) => `${Math.round(v * 100)}%`;
  function verdict(x, all) {
    if (x.drop == null) return ['', 'Not enough sunny days yet'];
    if (all) return ['warn', `Down ${p(x.drop)}, with the others`];
    if (x.sudden) return ['bad', `Down ${p(x.drop)}: check it`];
    if (x.slow) return ['warn', `Down ${p(x.yearDrop)} on last year`];
    return ['ok', 'Fine'];
  }
  function html() {
    if (!enabled() || !list || !list.length) return '';
    const all = together(list); const { esc } = HD.u; const year = list.some((x) => x.year != null);
    return `<h3 class="sub-head" title="What each string made of the sunlight that fell on it, up to yesterday. Shade, direction and losses keep it under 100%; it's the change that counts.">String check</h3><div class="table-scroll"><table class="years-table pv-check"><thead><tr><th>String</th><th>Last ${RECENT} sunny days</th><th>Usual</th>${year ? '<th>Last 4 weeks</th><th>Same weeks last year</th>' : ''}<th></th></tr></thead><tbody>
      ${list.map((x) => { const [cls, text] = verdict(x, all); return `<tr><td>${esc(x.name)}</td><td>${x.recent != null ? p(x.recent) : '–'}</td><td>${x.usual != null ? p(x.usual) : '–'}</td>${year ? `<td>${x.now != null ? p(x.now) : '–'}</td><td>${x.year != null ? p(x.year) : '–'}</td>` : ''}<td class="${cls}">${text}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  }
  // A string's verdict in a few words, by its name: [cls, text], or null
  const verdictOf = (name) => { if (!enabled() || !list) return null; const x = list.find((y) => y.name === name); return x ? verdict(x, together(list)) : null; };
  function alerts() {
    if (!enabled() || !list) return [];
    if (together(list)) return [['alert', 'All solar strings are well down on what the sunlight should give: snow, an export limit or the inverter?', 'warning', 'All strings low', 'Solar']];
    return list.flatMap((x) => (x.sudden ? [['alert', `Solar: ${x.name} is ${p(x.drop)} down on its usual for the sunlight. Check for new shade, an optimiser or a connection.`, 'warning', `${x.name} −${p(x.drop)}`, 'Solar']]
      : x.slow ? [['alert', `Solar: ${x.name} is making ${p(x.yearDrop)} less of the sunlight than this time last year. It may need cleaning.`, 'info', `${x.name} −${p(x.yearDrop)} in a year`, 'Solar']] : []));
  }

  HD.pvcheck = { enabled, load, html, alerts, verdictOf, assess, together };
})();
