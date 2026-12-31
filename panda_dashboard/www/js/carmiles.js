/*
 * Car efficiency: miles per kWh, week by week and by how cold it was.
 *
 * The energy driven is worked out from the car's battery, not only from what was charged, as a
 * week can start full and end empty:
 *   used = (charge % at the start − at the end) of the battery + what went in
 * What went in is the Wall Connector's kWh (guests' cars left out) less ev.chargeLoss (10%), plus
 * any rise in the charge level while the Wall Connector gave nothing (a public charger).
 * So it covers everything the battery did, preconditioning, sentry and standing included.
 *
 * From Home Assistant's long-term statistics: the odometer by day, the charge level by hour and
 * the charger's counter by hour. It starts when the odometer's and the charge level's do.
 *
 * HD.carMiles.work(...) is the arithmetic, on its own so it can be tested.
 */
window.HD = window.HD || {};

(function () {
  const DAY = 864e5; const H = 3600e3;
  const MIN_WEEK_MILES = 20; const MIN_BAND_MILES = 60;
  const AWAY_KWH = 2;        // a rise in charge worth less than this is a rounding step
  const BANDS = [['Below 5°', -99, 5], ['5–10°', 5, 10], ['10–15°', 10, 15], ['15° and over', 15, 99]];
  const midnight = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const nextDay = (d) => midnight(d + 1.5 * DAY);
  const weekOf = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return midnight(x.getTime()); };

  // odo: Map day → miles on the clock at its end · soc: [[hour start, %]] in order
  // charged: Map hour start → kWh from the wall into this car · temps: Map day → °C
  function work({ odo, soc, charged, temps, pack, loss = 0.1, today }) {
    if (!(pack > 0) || odo.size < 2 || soc.length < 2) return null;
    // The charge level at the end of each day: the last one known by then
    const first = midnight(Math.max(soc[0][0], Math.min(...odo.keys())));
    // Into the battery: at home, and anywhere else (a rise the wall charger doesn't explain)
    const into = new Map(); const away = new Map();
    const add = (m, d, v) => m.set(d, (m.get(d) || 0) + v);
    charged.forEach((v, h) => { if (h >= first) add(into, midnight(h), v * (1 - loss)); });
    for (let i = 1; i < soc.length; i++) {
      const [t0, a] = soc[i - 1]; const [t1, b] = soc[i]; if (b <= a) continue;
      let home = 0; for (let h = t0 - H; h <= t1 + H; h += H) home += (charged.get(h) || 0) * (1 - loss);
      const extra = ((b - a) / 100) * pack - home;
      if (extra > AWAY_KWH && home < 0.5) add(away, midnight(t1), extra);
    }
    const days = []; let j = 0; let level = null; let miles = null;
    for (let d = first; d < today; d = nextDay(d)) {
      const end = nextDay(d); const from = level; const fromMiles = miles;
      while (j < soc.length && soc[j][0] < end) { level = soc[j][1]; j += 1; }
      if (odo.has(d)) miles = odo.get(d);
      if (from == null || fromMiles == null || miles == null) continue;
      const used = ((from - level) / 100) * pack + (into.get(d) || 0) + (away.get(d) || 0);
      days.push({ day: d, miles: Math.max(0, miles - fromMiles), used, away: away.get(d) || 0, temp: temps && temps.has(d) ? temps.get(d) : null });
    }
    if (!days.length) return null;
    const total = (list) => { const m = list.reduce((t, x) => t + x.miles, 0); const k = list.reduce((t, x) => t + x.used, 0); return { miles: m, kwh: k, away: list.reduce((t, x) => t + x.away, 0), per: m > 0 && k > 0.5 ? m / k : null, days: list.length }; };
    const byWeek = new Map(); days.forEach((x) => { const w = weekOf(x.day); if (!byWeek.has(w)) byWeek.set(w, []); byWeek.get(w).push(x); });
    const weeks = [...byWeek].map(([week, list]) => {
      const t = list.filter((x) => x.temp != null); const sum = total(list);
      return { week, ...sum, per: sum.miles >= MIN_WEEK_MILES ? sum.per : null, temp: t.length ? t.reduce((a, x) => a + x.temp, 0) / t.length : null };
    });
    // By temperature: whole days only make sense together, as the level moves in steps of 1%
    const bands = BANDS.map(([name, lo, hi]) => ({ name, ...total(days.filter((x) => x.temp != null && x.temp >= lo && x.temp < hi)) })).filter((b) => b.miles >= MIN_BAND_MILES && b.per);
    return { weeks, bands, all: total(days), month: total(days.slice(-30)), since: days[0].day, pack };
  }

  HD.carMiles = { work };
})();
