/*
 * Car view: the car (Bluetooth bridge at home, Tesla Fleet otherwise) and Wall
 * Connector, a "should I charge now?" gauge for the time-of-use tariff and spare
 * solar, and 30 days of charging.
 */
window.HD = window.HD || {};
HD.views = HD.views || {};

(function () {
  const { esc, kw, kwh, gbp, pence, pct, dur, icon, ago } = HD.u;
  const S = () => HD.store;
  const C = () => HD.config;
  const nowTs = HD.u.now;

  // ── Guest cars ──
  // The Wall Connector can't tell whose car is plugged in; Home Assistant works it out from
  // this car's own reports (see DOCS: guest charging) and keeps two sensors:
  //   who     no_car | checking | mine | guest, for the car plugged in now
  //   energy  kWh put into guests' cars, all time
  // Guest charging has its own sessions and totals and stays out of this car's. Without the
  // sensors everything on the charger is this car's. config.ev.guest = { who, energy }
  // renames them, false turns this off.
  const guestIds = () => (C().ev && C().ev.guest === false ? {} : { who: 'sensor.car_on_charger', energy: 'sensor.guest_car_charging_energy', ...((C().ev && C().ev.guest) || {}) });
  const who = () => (guestIds().who ? S().state(guestIds().who) : null);
  const notMine = () => ['guest', 'checking'].includes(who());
  const wcPowerNow = () => (notMine() ? 0 : S().num(C().ev.power) || 0);
  const wcPlugged = () => !notMine() && S().state(C().ev.connected) === 'on';

  // How much of each charger hour went into a guest's car: Map of hour start → kWh. A session
  // is only known to be a guest's some minutes in, and is then added in one go, so whatever an
  // hour can't hold belongs to the hours before it (and a negative correction likewise). The
  // part of the current hour the statistics don't have yet is included, for the same reason.
  function guestHours(id, rows, guestRows) {
    const out = new Map(); const gid = guestIds().energy;
    const live = gid ? HD.u.stateKwh(gid) : null;
    if (!rows.length || (live == null && !(guestRows || []).length)) return out;
    const g = new Map((guestRows || []).map((x) => [x.start, x.change || 0]));
    const ahead = (list, now) => { const l = list[list.length - 1]; const st = l ? l.state : 0; return now != null && st != null ? now - st : 0; };
    const list = [...rows, { start: rows[rows.length - 1].start + 3600e3, change: Math.max(0, ahead(rows, HD.u.stateKwh(id))) }];
    g.set(list[list.length - 1].start, ahead(guestRows || [], live));
    let carry = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const need = carry + (g.get(list[i].start) || 0);
      const take = Math.min(Math.max(0, need), Math.max(0, list[i].change || 0));
      if (take > 0) out.set(list[i].start, take);
      carry = Math.abs(need - take) < 0.02 ? 0 : need - take;
    }
    return out;
  }

  // Minutes until the cheap window starts (or ends, when inside it)
  function minutesToSwitch(ts) {
    const t = HD.tariff.tariffAt(ts); const off = HD.tariff.isOffPeak(ts);
    const next = new Date(ts); next.setMinutes(0, 0, 0);
    next.setHours(off ? t.offPeakEnd : (new Date(ts).getHours() >= t.offPeakStart ? 24 + t.offPeakStart : t.offPeakStart));
    return (next - ts) / 60000;
  }

  // Semicircle gauge: cheap band, peak band and a needle at the current rate
  function gauge(rate, t) {
    const max = Math.max(t.peak * 1.15, 0.3);
    const cx = 120; const cy = 118; const r = 92;
    const ang = (v) => Math.PI * (1 - Math.min(v, max) / max);
    const pt = (v, rr = r) => [cx + rr * Math.cos(ang(v)), cy - rr * Math.sin(ang(v))];
    const arc = (a, b, cls) => {
      const [x1, y1] = pt(a); const [x2, y2] = pt(b);
      return `<path d="M${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 0 1 ${x2.toFixed(1)},${y2.toFixed(1)}" class="${cls}"/>`;
    };
    const mid = (t.offPeak + t.peak) / 2;
    const [nx, ny] = pt(rate, r - 14);
    const ticks = [0, t.offPeak, mid, t.peak].map((v) => {
      const [x, y] = pt(v, r + 14);
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="g-tick" text-anchor="middle">${Math.round(v * 100)}</text>`;
    }).join('');
    return `<svg viewBox="0 0 240 140" class="gauge" role="img" aria-label="Current rate ${pence(rate)} per kWh">
      ${arc(0, t.offPeak, 'g-cheap')}${arc(t.offPeak, mid, 'g-mid')}${arc(mid, max, 'g-peak')}
      ${ticks}
      <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" class="g-needle"/>
      <circle cx="${cx}" cy="${cy}" r="6" class="g-hub"/>
    </svg>`;
  }

  function adviceHtml() {
    const e = C().energy; const ev = C().ev;
    const ts = nowTs(); const t = HD.tariff.tariffAt(ts); const off = HD.tariff.isOffPeak(ts);
    const rate = off ? t.offPeak : t.peak;
    const pv = HD.data.pvNow() || 0; const grid = S().num(e.gridPower) || 0;
    const spare = pv > 0.1 && grid < -0.1 ? -grid : 0;
    const amps = Math.floor((spare * 1000) / 230);
    const mins = minutesToSwitch(ts);
    let verdict; let cls; let detail;
    const slotNow = (eonSlots(ts) || []).find((s) => ts >= s.start && ts < s.end);
    if (off && slotNow) {
      verdict = 'Good time to charge'; cls = 'good';
      detail = `E.ON cheap slot until ${clock(slotNow.end)} (${dur((slotNow.end - ts) / 60e3)} left). The whole house is on the cheap rate.`;
    } else if (off) {
      verdict = 'Good time to charge'; cls = 'good';
      detail = `Cheap rate until ${String(t.offPeakEnd).padStart(2, '0')}:00 (${dur(mins)} left).`;
    } else if (amps >= 6) {
      // Spare solar isn't free: it would otherwise be sold at the export rate
      const worth = t.export > t.offPeak;
      verdict = worth ? 'Spare solar, but tonight is cheaper' : 'Charge on spare solar'; cls = worth ? 'mid' : 'good';
      detail = worth
        ? `Exporting ${kw(spare)} (enough for ${Math.min(amps, 32)} A). Selling it earns ${pence(t.export)}/kWh, more than the ${pence(t.offPeak)} cheap rate, so only use it if you need charge before ${String(t.offPeakStart).padStart(2, '0')}:00.`
        : `Exporting ${kw(spare)} of solar, enough to charge at ${Math.min(amps, 32)} A for less than the cheap rate (it only earns ${pence(t.export)} sold).`;
    } else {
      verdict = 'Wait for the cheap rate'; cls = 'bad';
      const nextSlot = (eonSlots(ts) || []).find((s) => s.start > ts);
      const startsAt = nextSlot && nextSlot.start - ts < mins * 60e3 ? nextSlot.start : null;
      detail = startsAt
        ? `E.ON's next cheap slot starts in ${dur((startsAt - ts) / 60e3)} at ${clock(startsAt)}.`
        : `Cheap rate starts in ${dur(mins)} at ${String(t.offPeakStart).padStart(2, '0')}:00.`;
      if (spare > 0.1) detail += ` Spare solar is only ${kw(spare)} right now.`;
    }
    const pack = ev.batteryKwh || 60;
    const step = pack / 10;
    return `
      <div class="advice">
        ${gauge(rate, t)}
        <div class="advice-text">
          <p class="big">${pence(rate)}<small>/kWh now</small></p>
          <p class="verdict ${cls}">${verdict}</p>
          <p>${detail}</p>
          <p class="sub">Each 10% of charge (${step.toFixed(0)} kWh) costs ${gbp(step * t.offPeak)} on the cheap rate, ${gbp(step * t.peak)} at peak.</p>
        </div>
      </div>`;
  }

  // ── Tonight's plan, or live details while charging ──
  const hh = (h) => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;
  const clock = (ts) => HD.u.fmt(ts, { hour: '2-digit', minute: '2-digit' });
  const CHARGE_EFF = 0.9;   // wall-to-battery; ~10% is lost as heat

  // Start of the next cheap window (now, if we're in it) and its end
  function cheapWindow(ts) {
    const t = HD.tariff.tariffAt(ts);
    const d = new Date(ts); d.setMinutes(0, 0, 0);
    const len = ((t.offPeakEnd - t.offPeakStart + 24) % 24) || 24;
    if (HD.tariff.isOffPeak(ts)) {
      const end = new Date(ts); end.setMinutes(0, 0, 0);
      while (HD.tariff.isOffPeak(end.getTime())) end.setHours(end.getHours() + 1);
      return { start: ts, end: end.getTime(), t };
    }
    const start = new Date(ts); start.setMinutes(0, 0, 0);
    while (!HD.tariff.isOffPeak(start.getTime())) start.setHours(start.getHours() + 1);
    return { start: start.getTime(), end: start.getTime() + len * 3600e3, t };
  }

  // Extra cheap slot (E.ON Next Drive Smart, via config.tariffLive): "Cheap slot until 00:00"
  // while one is on, or "Cheap slot 23:00–00:00" when the next starts within 12 hours.
  // Back-to-back slots are shown as one.
  function slotChip(ts) {
    const list = HD.tariff.upcoming ? HD.tariff.upcoming(ts) : null;
    if (!list || !list.length) return '';
    const now = list.find((s) => ts >= s.start && ts < s.end);
    if (now) return `<span class="car-chip ok" title="The whole house is on the cheap rate">${icon('bolt')}Cheap slot until ${clock(now.end)}</span>`;
    const next = list.find((s) => s.start > ts && s.start - ts < 12 * 3600e3);
    return next ? `<span class="car-chip" title="Planned cheap slot: the whole house gets the cheap rate">${icon('bolt')}Cheap slot ${clock(next.start)}–${clock(next.end)}</span>` : '';
  }

  // E.ON's planned slots (HD.tariff.upcoming): null without a schedule sensor
  const eonSlots = (ts) => (HD.tariff.upcoming ? HD.tariff.upcoming(ts) : null);
  const slotsText = (list) => list.map((s) => `${clock(s.start)}–${clock(s.end)}`).join(', ');

  // 24 h price strip from now: cheap/peak hours, with the planned charge laid over it
  function priceStrip(ts, plan) {
    const h0 = new Date(ts); h0.setMinutes(0, 0, 0);
    const cells = [];
    for (let i = 0; i < 24; i++) {
      const a = h0.getTime() + i * 3600e3;
      const cheap = HD.tariff.isOffPeak(a + 1);
      const charging = plan && [].concat(plan).some((p) => a + 3600e3 > p.start && a < p.end);
      cells.push(`<i class="${cheap ? 'cheap' : 'peak'}${charging ? ' plan' : ''}" title="${hh(new Date(a).getHours())} · ${pence(HD.tariff.importRate(a + 1))}"></i>`);
    }
    const labels = [0, 6, 12, 18].map((i) => `<span style="left:${(i / 24) * 100}%">${i === 0 ? 'Now' : hh(h0.getHours() + i)}</span>`).join('');
    return `<div class="price-strip" role="img" aria-label="Electricity price for the next 24 hours">${cells.join('')}</div><div class="strip-axis">${labels}</div>`;
  }

  // Time to the charge limit at the live charging power (wall power, ~10% lost), and,
  // when `ev.chargeStop` ('HH:MM') is set, where it gets to if charging stops then
  // (an automation ending the cheap window early). Null when not charging or unknown.
  function chargeEta(ts, soc, limit, liveKw) {
    if (soc == null || !(liveKw > 0.1)) return null;
    const ev = C().ev; const pack = ev.batteryKwh || 60;
    const lim = limit || 100;
    const needKwh = Math.max(0, ((lim - soc) / 100) * pack) / CHARGE_EFF;
    const mins = (needKwh / liveKw) * 60;
    const at = ts + mins * 60e3;
    const out = { mins, at, limit: lim, done: needKwh < 0.05 };
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(ev.chargeStop || ''));
    if (m) {
      const stop = new Date(ts); stop.setHours(+m[1], +m[2], 0, 0);
      if (stop.getTime() <= ts) stop.setDate(stop.getDate() + 1);
      if (stop.getTime() < at && stop.getTime() - ts < 12 * 3600e3) {
        out.stopAt = stop.getTime();
        out.stopSoc = Math.min(lim, soc + (liveKw * CHARGE_EFF * ((out.stopAt - ts) / 3600e3)) / pack * 100);
      }
    } else if (HD.tariff.isOffPeak(ts)) {
      const w = cheapWindow(ts);
      if (w.end < at) out.peakFrom = w.end;
    }
    return out;
  }

  function etaHtml(e) {
    if (!e) return '';
    if (e.done) return `<p class="car-eta">${icon('clock')}<span>Almost at its ${pct(e.limit)} limit</span></p>`;
    const what = e.limit >= 100 ? 'Full' : `At ${pct(e.limit)}`;
    const extra = e.stopAt
      ? `Charging stops at ${clock(e.stopAt)}, at about ${pct(Math.floor(e.stopSoc))}`
      : e.peakFrom ? `The cheap rate ends at ${clock(e.peakFrom)} first` : '';
    return `<p class="car-eta">${icon('clock')}<span>${what} in about ${dur(e.mins)} · around ${clock(e.at)}</span></p>
      ${extra ? `<p class="sub car-eta-note">${extra}</p>` : ''}`;
  }

  // Cost of the session on the charger now: each finished hour at its own price (as in
  // Recent charging), and what was added since at the current rate
  function costSoFar(sess, rate) {
    if (sess == null) return '–';
    const now = HD.u.stateKwh(C().energy.totals.ev);
    let left = sess; let cost = 0; let nowRate = rate;
    if (history && history.hours.length && now != null) {
      const began = now - sess;   // the charger's all-time counter when the session started
      history.hours.forEach((x) => { const k = Math.min(x.kwh, x.state - began, left); if (k > 0) { cost += k * x.perKwh; left -= k; } });
      // Just after the hour the last one may not be loaded yet: that energy is at its rate
      if (nowTs() - history.pricedTo >= 3600e3) nowRate = HD.tariff.importRate(history.pricedTo);
    }
    cost += left * nowRate;
    return `≈ ${gbp(cost)}<small> at ${pence(sess > 0.05 ? cost / sess : rate)}/kWh</small>`;
  }

  // A guest's car on the charger (or one not recognised yet): only what the charger knows
  function guestHtml(ts) {
    const ev = C().ev; const checking = who() === 'checking';
    const live = S().num(ev.power) || 0; const sess = S().num(ev.session); const rate = HD.tariff.importRate(ts);
    const title = checking ? 'Checking whose car this is' : live > 0.1 ? 'Guest car charging' : 'Guest car plugged in';
    return `<h3 class="sub-head">${title}</h3>
      ${priceStrip(ts, null)}
      <dl class="kv plan-kv">
        <div><dt>Power</dt><dd>${kw(live)}</dd></div>
        <div><dt>Added this session</dt><dd>${kwh(sess)}</dd></div>
        <div><dt>Cost so far</dt><dd>${costSoFar(sess, rate)}</dd></div>
      </dl>
      <p class="sub">${checking ? `If your car hasn't reported being plugged in after 15 minutes of charging, this becomes a guest session.` : `Kept out of your car's charging and costs.`}</p>`;
  }

  function planHtml() {
    const ev = C().ev; const ts = nowTs();
    if (notMine()) return guestHtml(ts);
    const soc = num('soc'); const limit = num('limit') || 100;
    const pack = ev.batteryKwh || 60; const rateKw = ev.chargeKw || 7.2;
    const chargingState = val('charging');
    const live = Math.max(wcPowerNow(), num('chargerPower') || 0);
    const plugged = wcPlugged() || val('cable') === 'on' || (chargingState && !['disconnected', 'unknown'].includes(chargingState));
    if (soc == null) return `<h3 class="sub-head">Tonight's plan</h3>${priceStrip(ts, null)}<p class="sub">Car charge level unknown, so there's no plan.</p>`;
    const needKwh = Math.max(0, ((limit - soc) / 100) * pack) / CHARGE_EFF;

    if (live > 0.1) {
      const sess = S().num(ev.session);
      const e = chargeEta(ts, soc, limit, live);
      const rate = HD.tariff.importRate(ts);
      const ls = eonSlots(ts);
      const slotNote = ls && ls.length ? `<p class="sub">E.ON slots: ${slotsText(ls.slice(0, 4))}</p>` : '';
      return `<h3 class="sub-head">Charging now</h3>
        ${priceStrip(ts, ls && ls.length ? ls : { start: ts, end: e.stopAt || e.at })}
        ${slotNote}
        <dl class="kv plan-kv">
          <div><dt>Power</dt><dd>${kw(live)}</dd></div>
          <div><dt>Added this session</dt><dd>${kwh(sess)}</dd></div>
          <div><dt>To ${pct(limit)}</dt><dd>${e.done ? 'Almost there' : `${dur(e.mins)} · about ${clock(e.at)}`}</dd></div>
          <div><dt>Cost so far</dt><dd>${costSoFar(sess, rate)}</dd></div>
        </dl>`;
    }
    if (needKwh < 0.5) return `<h3 class="sub-head">Tonight's plan</h3>${priceStrip(ts, null)}<p class="sub">Already at its ${pct(limit)} limit. Nothing to charge tonight.</p>`;

    // E.ON Next decides when the car charges: show its planned slots
    // (slots starting within 18 h: tonight's charge, not a later plan)
    const allSlots = eonSlots(ts);
    const ls = allSlots ? allSlots.filter((s) => s.start - ts < 18 * 3600e3) : null;
    if (ls && ls.length) {
      const first = ls[0]; const last = ls[ls.length - 1];
      const planned = ls.reduce((a, s) => a + (s.kwh || 0), 0);
      const kwhEst = planned > 0 ? planned : needKwh;
      const cost = ls.reduce((a, s) => {
        const k = planned > 0 ? (s.kwh || 0) : needKwh * ((s.end - s.start) / ls.reduce((b, x) => b + x.end - x.start, 0));
        return a + k * HD.tariff.importRate(Math.max(ts, s.start) + 1);
      }, 0);
      const lead = plugged
        ? (first.start <= ts ? `Plugged in. Cheap slot now, until ${clock(first.end)}` : `Plugged in. E.ON charges from ${clock(first.start)}`)
        : `Plug in before ${clock(first.start)}`;
      return `<h3 class="sub-head">Tonight's plan</h3>
        ${priceStrip(ts, ls)}
        <p class="plan-line"><strong>${lead}:</strong> ${pct(soc)} → ${pct(limit)}, done by ${clock(last.end)}. About ${kwh(kwhEst, 0)} for ≈ ${gbp(cost)}.</p>
        <p class="sub">E.ON's slots: ${slotsText(ls.slice(0, 4))}${ls.length > 4 ? '…' : ''}. The whole house gets the cheap rate in these slots.</p>`;
    }
    const noPlan = ls && plugged ? '<p class="sub">E.ON hasn\'t planned a charge yet. Estimate from the cheap window:</p>' : '';

    const w = cheapWindow(ts);
    const sc = schedule();
    // The car's own start time, when it's inside tonight's cheap window
    if (sc && sc.startMin != null && cheapAt(sc.startMin) && w.start > ts) {
      const s = new Date(w.start); s.setHours(0, 0, 0, 0); s.setMinutes(sc.startMin);
      if (s.getTime() < w.start) s.setDate(s.getDate() + 1);
      if (s.getTime() < w.end) w.start = s.getTime();
    }
    const hours = needKwh / rateKw;
    const windowH = (w.end - w.start) / 3600e3;
    const cheapKwh = Math.min(needKwh, windowH * rateKw);
    const peakKwh = needKwh - cheapKwh;
    const finish = w.start + hours * 3600e3;
    const cost = cheapKwh * w.t.offPeak + peakKwh * w.t.peak;
    const startTxt = w.start <= ts ? 'now' : clock(w.start);
    const lead = plugged
      ? `Plugged in. Charging from ${startTxt}`
      : `Plug in before ${clock(w.start)}`;
    return `<h3 class="sub-head">Tonight's plan</h3>
      ${noPlan}
      ${priceStrip(ts, { start: Math.max(ts, w.start), end: finish })}
      <p class="plan-line"><strong>${lead}:</strong> ${pct(soc)} → ${pct(limit)} by about ${clock(finish)}, roughly ${kwh(needKwh, 0)} for ≈ ${gbp(cost)}.</p>
      ${peakKwh > 0.5 ? `<p class="sub">That's more than the cheap window holds, so ${kwh(peakKwh, 0)} would be at the ${pence(w.t.peak)} peak rate. Lower the limit or top up across two nights to avoid it.</p>` : ''}
      <p class="sub">Assumes ${kw(rateKw)} from the Wall Connector and about 10% lost charging${sc && sc.startMin != null ? '' : `, starting at ${hh(w.t.offPeakStart)}`}.</p>
      ${schedHtml(sc, plugged)}`;
  }

  // ── Solar top-up hint (forecast) ──
  let forecast = null;
  async function loadForecast() { forecast = await HD.ha.hourlyForecast(); }

  function solarHintHtml() {
    if (!forecast || !forecast.length) return '';
    const ts = nowTs();
    // Today if the sunny part of the day is still ahead, else tomorrow
    const day = new Date(ts); if (day.getHours() >= 14) day.setDate(day.getDate() + 1);
    const dayKey = day.toDateString();
    const hours = forecast.filter((f) => {
      const d = new Date(f.datetime);
      return d.toDateString() === dayKey && d.getHours() >= 10 && d.getHours() < 16 && d.getTime() >= ts && f.cloud_coverage != null;
    });
    if (hours.length < 3) return '';
    const sunny = hours.filter((f) => f.cloud_coverage <= 40);
    if (sunny.length < 3) return '';
    // Rough spare solar: the best recent solar day, scaled by forecast cloud, less daytime house use
    const d = HD.data.daily; const pvId = C().energy.totals.pv; const loadId = C().energy.totals.load;
    const pvDays = (d && d.series[pvId] || []).filter((v) => v != null).slice(-14);
    const loadDays = (d && d.series[loadId] || []).filter((v) => v != null).slice(-14);
    if (!pvDays.length) return '';
    const best = Math.max(...pvDays);
    const cloud = sunny.reduce((a, f) => a + f.cloud_coverage, 0) / sunny.length;
    const share = sunny.length / 6;
    const daytimeUse = loadDays.length ? (loadDays.reduce((a, v) => a + v, 0) / loadDays.length) * 0.25 * share : 0;
    const spare = best * share * (1 - 0.75 * cloud / 100) * 0.8 - daytimeUse;
    if (spare < 3) return '';
    const pack = C().ev.batteryKwh || 60;
    const gain = Math.round(((spare * CHARGE_EFF) / pack) * 100);
    const from = new Date(sunny[0].datetime).getHours(); const to = new Date(sunny[sunny.length - 1].datetime).getHours() + 1;
    const t = HD.tariff.tariffAt(ts);
    const when = day.toDateString() === new Date(ts).toDateString() ? 'Today' : 'Tomorrow';
    return `<div class="solar-hint">${icon('sun')}<div><strong>${when}: roughly ${kwh(spare, 0)} of spare solar ${hh(from)}–${hh(to)}</strong>
      <span>Enough for about +${gain}%. ${t.export > t.offPeak ? `Selling it earns ${pence(t.export)}/kWh, more than the ${pence(t.offPeak)} cheap rate, so it's only worth it if you need the charge before tonight.` : `That's cheaper than the ${pence(t.offPeak)} cheap rate.`}</span></div></div>`;
  }

  // ── Recent charging: sessions from the Wall Connector's hourly energy ──
  let history = null; let historyAt = 0;
  async function loadHistory() {
    if (Date.now() - historyAt < 5 * 60e3) return;
    historyAt = Date.now();
    const id = C().energy.totals.ev; const ts = nowTs();
    const start = ts - 35 * 864e5;
    const month0 = new Date(ts); month0.setDate(1); month0.setHours(0, 0, 0, 0);
    try {
      const odo = pick('odometer');
      const { import: impId, discharge: disId } = C().energy.totals || {};
      const [h, o] = await Promise.all([
        HD.ha.stats([id, impId, disId, guestIds().energy].filter(Boolean), start, ts, 'hour', ['change', 'state']),
        odo ? HD.ha.stats([odo.id], month0.getTime() - 864e5, ts, 'day', ['state', 'max']).catch(() => ({})) : Promise.resolve({}),
      ]);
      const rows = (h[id] || []).filter((r) => (r.change || 0) > 0.05);
      const guest = guestHours(id, h[id] || [], h[guestIds().energy]);
      const guestDays = new Map();   // day → kWh into guests' cars
      rows.forEach((r) => { const k = guest.get(r.start); if (k) { const d = new Date(r.start).setHours(0, 0, 0, 0); guestDays.set(d, (guestDays.get(d) || 0) + k); } });
      // Group hours into sessions: a gap of more than 2 h starts a new one
      const imp = impId && h[impId] ? hourMap(h[impId]) : null; const dis = disId && h[disId] ? hourMap(h[disId]) : null;
      const group = (isGuest) => { const sessions = []; rows.forEach((r) => {
        const inGuest = guest.get(r.start) || 0; const k = isGuest ? inGuest : r.change - inGuest;
        if (k <= 0.05) return;
        const last = sessions[sessions.length - 1];
        const sp = share(imp ? splitHour(r.change, imp.get(r.start), dis ? dis.get(r.start) : 0) : { solar: 0, battery: 0, grid: r.change }, k / r.change);
        const rate = HD.tariff.importRate(r.start + 1);
        const cost = sp.grid * rate + sp.battery * HD.tariff.tariffAt(r.start).offPeak;
        const gridRate = sp.grid > 0.05 ? rate : 0;   // only grid hours decide "Some peak"
        if (last && r.start - last.end <= 2 * 3600e3) { last.end = r.start + 3600e3; last.kwh += k; last.cost += cost; last.solar += sp.solar; if (gridRate > last.maxRate) last.maxRate = gridRate; }
        else sessions.push({ guest: isGuest, start: r.start, end: r.start + 3600e3, kwh: k, cost, solar: sp.solar, maxRate: gridRate });
      }); return sessions; };
      const mine = group(false); const guests = group(true);
      const hours = rows.filter((r) => r.state != null).map((r) => {
        const sp = imp ? splitHour(r.change, imp.get(r.start), dis ? dis.get(r.start) : 0) : { battery: 0, grid: r.change };
        return { kwh: r.change, state: r.state, perKwh: (sp.grid * HD.tariff.importRate(r.start + 1) + sp.battery * HD.tariff.tariffAt(r.start).offPeak) / r.change };
      });
      const lastHour = (h[id] || [])[(h[id] || []).length - 1];
      const inMonth = (list) => { const m = list.filter((x) => x.start >= month0.getTime()); return { kwh: m.reduce((t, x) => t + x.kwh, 0), cost: m.reduce((t, x) => t + x.cost, 0) }; };
      const oRows = (odo && o[odo.id]) || [];
      const ov = oRows.map((r) => r.state ?? r.max).filter((v) => v != null);
      const days = oRows.length;
      const miles = ov.length > 1 ? toMiles(ov[ov.length - 1] - ov[0], unit('odometer')) : null;
      history = {
        guestDays, monthGuest: inMonth(guests),
        hours, pricedTo: lastHour ? lastHour.start + 3600e3 : ts,
        sessions: [...mine, ...guests].sort((a, b) => a.start - b.start).slice(-5).reverse(),
        month: { ...inMonth(mine), miles: days >= 7 ? miles : null, odoDays: days },
      };
    } catch (e) { console.warn('Charging history unavailable', e); }
  }

  function historyHtml() {
    if (!history) return '<h3 class="sub-head">Recent charging</h3><p class="sub">Loading…</p>';
    const t = HD.tariff.tariffAt(nowTs());
    const m = history.month;
    const monthName = HD.u.fmt(nowTs(), { month: 'long' });
    const ppm = m.miles ? (m.cost * 100) / m.miles : null;
    const list = history.sessions.length ? `<ul class="sessions">${history.sessions.map((x) => `<li>
        <span>${HD.u.fmt(x.start, { weekday: 'short', day: 'numeric', month: 'short' })}<small>${clock(x.start)}–${clock(x.end)}</small></span>
        ${x.guest ? '<span class="tag guest" title="Not counted in your car\'s charging">Guest</span>' : x.solar >= 0.5 && x.solar >= x.kwh * 0.5 ? `<span class="tag solar" title="${kwh(x.solar, 1)} from your own solar">Solar</span>`
          : `<span class="tag ${x.maxRate > t.offPeak + 0.001 ? 'peak' : 'cheap'}"${x.solar >= 0.5 ? ` title="${kwh(x.solar, 1)} from your own solar"` : ''}>${x.maxRate > t.offPeak + 0.001 ? 'Some peak' : 'Cheap'}</span>`}
        <b>${kwh(x.kwh, 1)}</b><b>${gbp(x.cost)}</b></li>`).join('')}</ul>` : '<p class="sub">No charging in the last 5 weeks.</p>';
    return `<h3 class="sub-head">Recent charging</h3>
      <dl class="kv plan-kv month-kv">
        <div><dt>${monthName} so far</dt><dd>${kwh(m.kwh, 0)}</dd></div>
        <div><dt>Cost</dt><dd>${gbp(m.cost)}</dd></div>
        <div><dt>Per mile</dt><dd>${ppm != null ? `${ppm.toFixed(1)}p` : '–'}<small>${ppm != null ? ` over ${Math.round(m.miles)} mi` : m.odoDays ? ' needs a week of mileage' : ''}</small></dd></div>
      </dl>
      ${list}${history.monthGuest.kwh > 0.05 ? `<p class="sub">Guest cars in ${monthName}: ${kwh(history.monthGuest.kwh, 1)}, ${gbp(history.monthGuest.cost)}. Not in the figures above.</p>` : ''}`;
  }

  // ── Charging totals: lifetime and each calendar year, with an estimated cost ──
  // Rates come from the Energy Tracker's tariff history (every period entered there, with
  // its own band times and VAT), so each hour is priced at what was actually being charged
  // then; hours the tracker can't price (no tracker, a dynamic tariff) use the dashboard's
  // own tariffs. The Wall Connector's lifetime counter (config.ev.lifetime) goes back
  // before Home Assistant recorded it, so it's split in two: the hours Home Assistant has,
  // priced hour by hour, and the part from before, priced at the cheap rate of the time —
  // spread day by day from config.ev.chargerSince ('YYYY-MM-DD', when the charger went in)
  // when that's set, otherwise at the cheap rate just before recording began.
  // config.ev.chargedIn ({ 'YYYY-MM': kWh }, e.g. a month's total from the Tesla app) moves
  // the unrecorded part of that month out of "before records" into its own year: the month's
  // total minus what Home Assistant recorded in it, priced at the cheap rate of those days.
  // Where an hour's car charging came from, from the house's hourly totals. Grid import and
  // battery discharge are counted against the car first, so the solar share is a lower bound:
  // whatever the car took beyond them can only have been the house's own solar. With no house
  // data for that hour (imp == null) it's all grid, as before.
  function splitHour(car, imp, dis) {
    const c = Math.max(0, car || 0);
    if (imp == null) return { solar: 0, battery: 0, grid: c };
    const grid = Math.min(c, Math.max(0, imp));
    const battery = Math.min(c - grid, Math.max(0, dis || 0));
    return { solar: c - grid - battery, battery, grid };
  }
  const share = (sp, f) => ({ solar: sp.solar * f, battery: sp.battery * f, grid: sp.grid * f });
  const hourMap = (rows) => { const m = new Map(); (rows || []).forEach((r) => m.set(r.start, Math.max(0, r.change || 0))); return m; };

  let totals = null; let totalsAt = 0;
  async function loadTotals() {
    if (totals && Date.now() - totalsAt < 3 * 3600e3) return;
    const ev = C().ev; const id = ev.lifetime || C().energy.totals.ev;
    if (!id) return;
    const { import: impId, discharge: disId } = C().energy.totals || {};
    totalsAt = Date.now();
    const ts = nowTs();
    try {
      const [res, periods] = await Promise.all([
        HD.ha.stats([id, impId, disId, guestIds().energy].filter(Boolean), Date.UTC(2015, 0, 1), ts, 'hour', ['change', 'state'], Infinity),   // lifetime: every hour Home Assistant has
        HD.tracker && HD.tracker.tariffs ? HD.tracker.tariffs().catch(() => null) : null,
      ]);
      const tr = periods ? HD.tracker.rates(periods) : null;
      let fromTracker = 0; let fromDash = 0;
      const rateAt = (when) => { const r = tr && tr.rate(when); if (r != null) { fromTracker++; return r; } fromDash++; return HD.tariff.importRate(when); };
      const cheapAt = (when) => { const c = tr && tr.isCheap(when); return c != null ? c : HD.tariff.isOffPeak(when); };
      const rows = res[id] || [];
      const cheapRateAt = (when) => (tr && tr.cheapest(when) != null ? tr.cheapest(when) : HD.tariff.tariffAt(when).offPeak);
      const years = new Map(); const months = new Map();
      const imp = impId && res[impId] ? hourMap(res[impId]) : null; const dis = disId && res[disId] ? hourMap(res[disId]) : null;
      // Solar the car used is free; what it would have earned exported is kept alongside
      const add = (when, kwh, rate, src) => {
        const d = new Date(when); const y = d.getFullYear();
        const o = years.get(y) || { year: y, kwh: 0, cost: 0, cheapKwh: 0, added: 0, solarKwh: 0, solarLost: 0 };
        const sp = src || { solar: 0, battery: 0, grid: kwh };
        o.kwh += kwh; o.cost += sp.grid * rate + sp.battery * cheapRateAt(when);
        if (cheapAt(when)) o.cheapKwh += sp.grid + sp.battery;
        if (sp.solar > 0) { o.solarKwh += sp.solar; o.solarLost += sp.solar * HD.tariff.tariffAt(when).export; }
        years.set(y, o);
        const mk = `${y}-${String(d.getMonth() + 1).padStart(2, '0')}`; months.set(mk, (months.get(mk) || 0) + kwh);
      };
      // Guests' cars are totalled on their own
      const guest = guestHours(id, rows, res[guestIds().energy]); const guests = { kwh: 0, cost: 0 };
      const addHour = (when, v, rate, src) => {
        const k = Math.min(v, guest.get(when) || 0); const sp = src || { solar: 0, battery: 0, grid: v };
        if (k > 0) { const gs = share(sp, k / v); guests.kwh += k; guests.cost += gs.grid * rate + gs.battery * cheapRateAt(when); }
        if (v - k > 0) add(when, v - k, rate, share(sp, (v - k) / v));
      };
      rows.forEach((r) => { const v = Math.max(0, r.change || 0); if (v > 0) addHour(r.start, v, rateAt(r.start), imp ? splitHour(v, imp.get(r.start), dis ? dis.get(r.start) : 0) : null); });
      const first = rows[0]; const last = rows[rows.length - 1];
      const live = HD.u.stateKwh(id);
      // Since the last finished hour (the live counter is ahead of the statistics)
      const lastState = last && last.state != null ? last.state : null;
      if (live != null && lastState != null && live - lastState > 0.01 && live - lastState < 50) addHour(last.start + 3600e3, live - lastState, rateAt(ts));
      // Before Home Assistant: the counter's reading when recording began
      const recorded = [...years.values()].reduce((a, y) => a + y.kwh, 0);
      let before = first && first.state != null ? Math.max(0, first.state - Math.max(0, first.change || 0))
        : live != null ? Math.max(0, live - recorded - guests.kwh) : 0;
      const recStart = first ? first.start : ts;
      let beforeCost = 0; let beforeHow = 'last';
      const since = ev.chargerSince ? Date.parse(`${ev.chargerSince}T00:00:00`) : NaN;
      // Months whose totals are known (ev.chargedIn): their unrecorded part leaves "before"
      let beforeEnd = recStart; let addedKwh = 0;
      Object.entries(ev.chargedIn || {}).sort((a, b) => (a[0] < b[0] ? 1 : -1)).forEach(([key, total]) => {
        const m = /^(\d{4})-(\d{1,2})$/.exec(String(key).trim()); const k = Number(total);
        if (!m || !(k > 0) || before <= 0) return;
        const y = +m[1]; const mo = +m[2] - 1;
        const mStart = new Date(y, mo, 1).getTime(); const mEnd = new Date(y, mo + 1, 1).getTime();
        if (mStart >= recStart) return;  // fully recorded already
        const ym = `${y}-${String(mo + 1).padStart(2, '0')}`;
        const take = Math.min(before, Math.max(0, k - (months.get(ym) || 0)));
        if (take <= 0) return;
        const from = Number.isFinite(since) ? Math.max(mStart, since) : mStart; const to = Math.min(mEnd, recStart);
        const days = Math.max(1, Math.round((to - from) / 864e5));
        let cost = 0;
        for (let d = 0; d < days; d++) cost += (take / days) * cheapRateAt(Math.min(to - 1, from + d * 864e5 + 12 * 3600e3));
        const o = years.get(y) || { year: y, kwh: 0, cost: 0, cheapKwh: 0, added: 0, solarKwh: 0, solarLost: 0 };
        o.kwh += take; o.cost += cost; o.cheapKwh += take; o.added += take; years.set(y, o);
        before -= take; addedKwh += take; beforeEnd = Math.min(beforeEnd, from);
      });
      if (before > 0 && Number.isFinite(since) && since < beforeEnd) {
        // Spread evenly over the days between installation and the first recorded hour
        const days = Math.max(1, Math.round((beforeEnd - since) / 864e5));
        for (let d = 0; d < days; d++) beforeCost += (before / days) * cheapRateAt(since + d * 864e5 + 12 * 3600e3);
        beforeHow = 'spread';
      } else beforeCost = before * cheapRateAt(beforeEnd - 864e5);
      totals = {
        since: first ? first.start : null,
        years: [...years.values()].sort((a, b) => b.year - a.year),
        recorded, before, beforeCost, addedKwh, beforeHow, beforeRate: before > 0 ? beforeCost / before : null,
        chargerSince: Number.isFinite(since) ? since : null,
        source: fromTracker && !fromDash ? 'tracker' : fromTracker ? 'mixed' : 'dashboard',
        lifetime: live != null ? live - guests.kwh : recorded + before,
        guests,
      };
      totals.lifetimeCost = totals.years.reduce((a, y) => a + y.cost, 0) + totals.beforeCost;
      totals.solarKwh = totals.years.reduce((a, y) => a + y.solarKwh, 0);
      totals.solarLost = totals.years.reduce((a, y) => a + y.solarLost, 0);
      totals.split = !!imp;
    } catch (e) { console.warn('Charging totals unavailable', e); totalsAt = 0; }
  }

  function totalsHtml() {
    if (!totals) return '<p class="sub">Loading…</p>';
    const t = totals;
    const thisYear = new Date(nowTs()).getFullYear();
    const cur = t.years.find((y) => y.year === thisYear) || { kwh: 0, cost: 0, cheapKwh: 0 };
    const ppk = (o) => (o.kwh > 0 ? `${((o.cost / o.kwh) * 100).toFixed(1)}p` : '–');
    const since = t.since ? HD.u.fmt(t.since, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
    const rows = t.years.map((y) => `<tr${y.added ? ' title="Includes charging from before Home Assistant recorded it (ev.chargedIn)"' : ''}><td>${y.year}${y.year === thisYear ? ' <small>so far</small>' : ''}</td><td>${kwh(y.kwh, 0)}</td>
      <td>${y.added ? '≈ ' : ''}${gbp(y.cost)}</td><td>${ppk(y)}</td>${t.split ? `<td>${y.solarKwh >= 0.5 ? kwh(y.solarKwh, 0) : '–'}</td>` : ''}<td>${y.kwh - (y.solarKwh || 0) > 0.5 ? `${Math.round((y.cheapKwh / (y.kwh - (y.solarKwh || 0))) * 100)}%` : '–'}</td></tr>`).join('');
    const beforeRow = t.before > 1 ? `<tr class="est"><td>Before ${since || 'records'}</td><td>${kwh(t.before, 0)}</td><td>≈ ${gbp(t.beforeCost)}</td><td>${ppk({ kwh: t.before, cost: t.beforeCost })}</td>${t.split ? '<td>–</td>' : ''}<td>–</td></tr>` : '';
    return `<div class="totals">
      <dl class="kv plan-kv totals-kv">
        <div><dt>Lifetime</dt><dd>${kwh(t.lifetime, 0)}</dd></div>
        <div><dt>Lifetime cost</dt><dd>${t.before > 1 || t.addedKwh > 0.5 ? '≈ ' : ''}${gbp(t.lifetimeCost, 0)}</dd></div>
        <div><dt>${thisYear} so far</dt><dd>${kwh(cur.kwh, 0)}</dd></div>
        <div><dt>${thisYear} cost</dt><dd>${cur.added ? '≈ ' : ''}${gbp(cur.cost, 0)}</dd></div>
      </dl>
      <div class="table-scroll"><table class="years-table"><thead><tr><th>Year</th><th>Charged</th><th>Cost</th><th>Per kWh</th>${t.split ? '<th title="The car\'s own solar, counted as free">From solar</th>' : ''}<th>Cheap rate</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="${t.split ? 6 : 5}">No charging recorded yet.</td></tr>'}${beforeRow}${t.guests.kwh > 0.05 ? `<tr class="est"><td>Guest cars</td><td>${kwh(t.guests.kwh, 1)}</td><td>${gbp(t.guests.cost)}</td><td>${ppk(t.guests)}</td>${t.split ? '<td>–</td>' : ''}<td>–</td></tr>` : ''}</tbody></table></div>
    </div>`;
  }

  // ── Efficiency by week and by temperature (carmiles.js), in a choice of units ──
  // value: from one of carmiles.js's totals. Kept on this screen.
  const EFF = {
    mi: { label: 'mi/kWh', about: 'Miles for each kWh from the battery, by week', series: 'Miles per kWh', value: (x) => x.per, dp: 1,
      cold: (pct, cold, mild) => `${cold} it does ${pct}% fewer miles to the kWh than at ${mild}.`, change: (c, m) => 1 - c / m },
    wh: { label: 'Wh/mile', about: 'Battery used for each mile, by week (lower is better)', series: 'Wh per mile', value: (x) => (x.per ? 1000 / x.per : null), dp: 0,
      cold: (pct, cold, mild) => `${cold} it uses ${pct}% more for each mile than at ${mild}.`, change: (c, m) => c / m - 1 },
    p: { label: 'p/mile', about: 'What each mile cost to charge, by week (lower is better)', series: 'Pence per mile', value: (x) => x.ppm, dp: 1,
      cold: (pct, cold, mild) => `${cold} each mile cost ${pct}% more than at ${mild}.`, change: (c, m) => c / m - 1 },
  };
  let effUnit = 'mi';
  try { const u = localStorage.getItem('hd.car.eff'); if (EFF[u]) effUnit = u; } catch (e) { /* storage blocked */ }
  const effSegHtml = () => Object.entries(EFF).map(([k, u]) => `<button data-eff="${k}" class="${effUnit === k ? 'on' : ''}" aria-pressed="${effUnit === k}">${u.label}</button>`).join('');
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-eff]'); if (!b) return;
    effUnit = b.dataset.eff; try { localStorage.setItem('hd.car.eff', effUnit); } catch (e) { /* storage blocked */ }
    HD.views.car.update(); drawMiles();
  });
  let eff = null; let effAt = 0; let effTemps = false;
  async function loadMiles() {
    const wx = HD.tracker && HD.tracker.weather;
    // Again when the tracker's temperatures come in after the first look
    if (Date.now() - effAt < 3 * 3600e3 && (effTemps || !wx)) return;
    effAt = Date.now(); effTemps = !!wx;
    const ev = C().ev; const id = ev.lifetime || C().energy.totals.ev; const ts = nowTs();
    const odoIds = sources().map((x) => x.odometer).filter(Boolean); const socIds = sources().map((x) => x.soc).filter(Boolean);
    if (!id || !odoIds.length || !socIds.length) { eff = { none: true }; return; }
    try {
      const start = ts - 400 * 864e5; const today = new Date(ts).setHours(0, 0, 0, 0);
      const out = (C().heatPump || {}).outdoorTemp || 'sensor.heat_pump_outdoor_temperature';
      const { import: impId, discharge: disId } = C().energy.totals || {};
      const [o, c, l] = await Promise.all([
        HD.ha.stats(odoIds, start, ts, 'day', ['state', 'max']),
        HD.ha.stats([id, guestIds().energy, impId, disId].filter(Boolean), start, ts, 'hour', ['change', 'state'], 400),
        HD.ha.stats([...socIds, out], start, ts, 'hour', ['mean'], 400),
      ]);
      // Two sources can both follow the car: the higher odometer is the later one, and for the
      // charge level the first source in the list that has the hour
      const odo = new Map(); odoIds.forEach((x) => (o[x] || []).forEach((r) => { const v = toMiles(r.max ?? r.state, S().attr(x, 'unit_of_measurement')); const d = new Date(r.start + 3600e3).setHours(0, 0, 0, 0); if (v > 0 && !(odo.get(d) > v)) odo.set(d, v); }));
      const level = new Map(); socIds.forEach((x) => (l[x] || []).forEach((r) => { if (r.mean != null && !level.has(r.start)) level.set(r.start, r.mean); }));
      const guest = guestHours(id, c[id] || [], c[guestIds().energy]);
      const charged = new Map((c[id] || []).map((r) => [r.start, Math.max(0, (r.change || 0) - (guest.get(r.start) || 0))]).filter(([, v]) => v > 0.02));
      // What each of those hours cost, as in Charging totals: the grid at its rate, the house
      // battery at the cheap rate, solar free
      const imp = impId && c[impId] ? hourMap(c[impId]) : null; const dis = disId && c[disId] ? hourMap(c[disId]) : null;
      const costs = new Map([...charged].map(([h, v]) => { const sp = splitHour(v, imp ? imp.get(h) : null, dis ? dis.get(h) : 0); return [h, sp.grid * HD.tariff.hourRate(h) + sp.battery * HD.tariff.tariffAt(h).offPeak]; }));
      // Outdoor temperature by day: the tracker's, which goes back furthest, else Home Assistant's
      const temps = new Map(); const byDay = new Map();
      (l[out] || []).forEach((r) => { if (r.mean == null) return; const d = new Date(r.start).setHours(0, 0, 0, 0); const x = byDay.get(d) || [0, 0]; x[0] += r.mean; x[1] += 1; byDay.set(d, x); });
      byDay.forEach(([t, n], d) => { if (n >= 12) temps.set(d, t / n); });
      ((wx && wx.temps) || []).forEach(([d, t]) => temps.set(Date.parse(`${d}T00:00:00`), t));
      eff = HD.carMiles.work({ odo, soc: [...level].sort((a, b) => a[0] - b[0]), charged, costs, awayPrice: ev.awayPence / 100, temps, pack: ev.batteryKwh, loss: ev.chargeLoss, today }) || { none: true };
    } catch (e) { console.warn('Car efficiency unavailable', e); effAt = Date.now() - 2.9 * 3600e3; }
  }
  function milesHtml() {
    if (!eff) return '<p class="sub">Loading…</p>';
    if (eff.none || !eff.all.per) return "<p class=\"sub\">Needs a few days of the car's mileage and charge level in Home Assistant's statistics.</p>";
    const m = eff; const u = EFF[effUnit]; const val = u.value;
    const show = (x) => { const v = val(x); return v == null ? '–' : `${v.toFixed(u.dp)} <small>${u.label}</small>`; };
    const bands = m.bands.filter((b) => val(b) != null); const longest = Math.max(...bands.map(val), 0);
    const now = m.month.per || m.all.per;
    const cold = bands[0]; const mild = bands[bands.length - 1];
    const diff = bands.length > 1 ? Math.round(u.change(val(cold), val(mild)) * 100) : 0;
    const said = diff > 0 ? u.cold(diff, /^\d/.test(cold.name) ? `At ${cold.name}` : cold.name, mild.name) : '';
    return `<div class="totals"><dl class="kv plan-kv totals-kv">
        <div><dt>Last 30 days</dt><dd>${show(m.month)}</dd></div>
        <div><dt>Since ${HD.u.fmt(m.since, { day: 'numeric', month: 'short', year: '2-digit' })}</dt><dd>${show(m.all)}</dd></div>
        <div><dt>Full battery, as now</dt><dd>${Math.round(now * m.pack)} mi</dd></div>
        <div><dt>Miles, last 30 days</dt><dd>${Math.round(m.month.miles).toLocaleString()}</dd></div>
      </dl>
      ${bands.length ? `<div class="vs-bars" title="By the day's average outdoor temperature">${bands.map((b) => `<div class="vs-row ev"><span class="vs-name">${esc(b.name)}</span><span class="vs-track"><span class="vs-fill" style="width:${((val(b) / longest) * 100).toFixed(0)}%"></span></span><span class="vs-val">${val(b).toFixed(u.dp)}<small>${Math.round(b.miles)} mi</small></span></div>`).join('')}
        ${said ? `<p class="sub">${said}</p>` : ''}${effUnit === 'p' && m.all.away > 1 && !(C().ev.awayPence > 0) ? `<p class="sub">About ${kwh(m.all.away, 0)} was charged away from home. What it cost isn't known, so it's counted at your home price.</p>` : ''}</div>` : '<p class="sub">By temperature: needs more days with an outdoor temperature.</p>'}</div>`;
  }
  function drawMiles() {
    const box = document.getElementById('chart-miles'); if (!box) return;
    const w = eff && eff.weeks ? eff.weeks.slice(-26) : []; box.hidden = w.length < 2; if (box.hidden) return;
    const u = EFF[effUnit]; const vals = w.map(u.value);
    HD.chart.bars(box, {
      label: `${u.series} by week`, height: 190, categories: w.map((x) => HD.u.fmt(x.week, { day: 'numeric', month: 'short' })),
      tipLabels: w.map((x) => `Week of ${HD.u.fmt(x.week, { day: 'numeric', month: 'short' })}`), format: (v, tick) => (tick ? `${v}` : `${v.toFixed(u.dp)} ${u.label}`),
      series: [{ name: u.series, values: vals, color: 'var(--s-battery)' }],
      tipExtra: (i) => `<div class="tip-note">${Math.round(w[i].miles)} miles, ${kwh(Math.max(0, w[i].kwh), 0)}${w[i].temp != null ? `, ${Math.round(w[i].temp)}° outside` : ''}${vals[i] == null ? '. Too few miles to say' : ''}</div>`,
    });
  }

  // ── Versus petrol: what the same miles would have cost in a petrol car ──
  // config.ev.compare = { name, mpg (UK), petrolPence (per litre), since: 'YYYY-MM-DD',
  // startMiles }. Miles come from the odometer, the EV cost is the lifetime charging cost
  // above (home charging only: public charging isn't seen by the Wall Connector).
  const LITRES_PER_GALLON = 4.54609;
  function vsPetrol({ miles, evCost, mpg, petrolPence, days }) {
    const m = Number.isFinite(miles) ? Math.max(0, miles) : null;
    const litres = m != null && mpg > 0 ? (m / mpg) * LITRES_PER_GALLON : null;
    const petrolCost = litres != null && petrolPence > 0 ? (litres * petrolPence) / 100 : null;
    const ev = Number.isFinite(evCost) ? evCost : null;
    const saved = petrolCost != null && ev != null ? petrolCost - ev : null;
    const ppm = (cost) => (cost != null && m > 0 ? (cost * 100) / m : null);
    const perYear = saved != null && days >= 30 ? (saved * 365.25) / days : null;
    return { miles: m, litres, petrolCost, evCost: ev, saved, petrolPpm: ppm(petrolCost), evPpm: ppm(ev), perYear };
  }

  function petrolHtml() {
    const cf = C().ev && C().ev.compare; if (!cf) return '';
    const odo = toMiles(num('odometer'), unit('odometer'));
    const miles = odo != null ? odo - (Number(cf.startMiles) || 0) : null;
    const since = cf.since ? Date.parse(`${cf.since}T00:00:00`) : NaN;
    const days = Number.isFinite(since) && since < nowTs() ? (nowTs() - since) / 864e5 : null;
    const r = vsPetrol({ miles, evCost: totals ? totals.lifetimeCost : null, mpg: Number(cf.mpg), petrolPence: Number(cf.petrolPence), days });
    const name = esc(cf.name || 'Petrol car');
    const money = (v) => (v != null ? `≈ ${gbp(v, 0)}` : '–');
    const ppmText = (v) => (v != null ? `${v.toFixed(1)}p a mile` : '');
    const w = (v) => (r.petrolCost > 0 && v != null ? Math.max(1, Math.min(100, (v / r.petrolCost) * 100)) : 0);
    const bar = (cls, label, cost, p) => `<div class="vs-row ${cls}"><span class="vs-name">${label}</span>
        <span class="vs-track"><span class="vs-fill" style="width:${w(cost).toFixed(1)}%"></span></span>
        <span class="vs-val">${cost != null ? gbp(cost, 0) : '–'}<small>${ppmText(p)}</small></span></div>`;
    const notes = [`${cf.mpg} mpg`, `${+Number(cf.petrolPence).toFixed(1)}p a litre`];
    if (r.litres != null) notes.push(`about ${Math.round(r.litres).toLocaleString()} litres`);
    return `<div class="vs">
      <dl class="kv plan-kv totals-kv vs-kv">
        <div><dt>Miles driven</dt><dd>${r.miles != null ? `${Math.round(r.miles).toLocaleString()} mi` : '–'}</dd></div>
        <div><dt>${name} would cost</dt><dd>${money(r.petrolCost)}</dd></div>
        <div><dt>Car charging cost</dt><dd>${totals ? money(r.evCost) : 'Loading…'}</dd></div>
        <div class="vs-saved"><dt>Saved</dt><dd>${money(r.saved)}</dd></div>
      </dl>
      <div class="vs-bars">
        ${bar('petrol', name, r.petrolCost, r.petrolPpm)}
        ${bar('ev', esc(C().ev.name || 'EV'), r.evCost, r.evPpm)}
        <p class="sub">${r.perYear != null ? `About <b>${gbp(r.perYear, 0)} a year</b> at your mileage. ` : ''}Fuel only, ${notes.join(', ')}.${totals && totals.solarKwh >= 0.5 ? ` Includes ${kwh(totals.solarKwh, 0)} of your own solar, counted as free (${gbp(totals.solarLost, 0)} if you'd exported it instead).` : ''}</p>
      </div>
    </div>`;
  }
  const petrolSub = () => { const cf = C().ev && C().ev.compare; if (!cf) return ''; const s = cf.since ? Date.parse(`${cf.since}T00:00:00`) : NaN; return `${esc(cf.name || 'A petrol car')} over the same miles${Number.isFinite(s) ? `, since ${HD.u.fmt(s, { month: 'long', year: 'numeric' })}` : ''}`; };

  // ── Car state from two sources ──
  // config.ev.car.sources is a list of { name, ...logical key → entity }; the first
  // source whose entity exists and is available wins, key by key. With the local
  // Bluetooth bridge listed first, it's used whenever the car is in range, and Tesla
  // Fleet (cloud) fills in everything else — including when the car is away.
  const sources = () => ((C().ev && C().ev.car && C().ev.car.sources) || []);
  const usable = (id) => (id.startsWith('button.') ? S().get(id) && S().state(id) !== 'unavailable' : S().get(id) && S().available(id));
  // A source whose own awake/asleep entity reads unknown hasn't really heard from the car
  // (Tesla Fleet straight after a restart reports the boot and frunk as "open", for one), so
  // none of its readings count as live — buttons still work, they go via the cloud.
  const heard = (src) => { const s = src.awake || src.asleep; return !s || !S().get(s) || S().available(s); };
  // A charging car isn't asleep: the Bluetooth bridge can leave "asleep" unknown while its charge
  // readings are live, so those still count (Tesla Fleet's lag by up to 10 minutes).
  const CHARGE_KEYS = ['soc', 'range', 'limit', 'charging', 'chargerPower'];
  const heardCharging = (src, key) => !src.awake && CHARGE_KEYS.includes(key) && src.charging && String(S().state(src.charging)).toLowerCase() === 'charging';
  function live(key) {
    for (const src of sources()) {
      const id = src[key]; if (!id) continue;
      if (!id.startsWith('button.') && !heard(src) && !heardCharging(src, key)) continue;
      // Buttons sit at 'unknown' until first pressed, which still means usable
      if (usable(id)) return { id, src: src.name };
    }
    return null;
  }

  // ── Last known values ──
  // When the Bluetooth bridge is out of range/offline and Tesla Fleet has nothing (the car
  // has been asleep since Home Assistant restarted, so Fleet won't wake it to ask), every
  // entity reads unknown. Rather than the car vanishing, show the last good reading of each
  // from the recorder, marked as old.
  let lastKnown = {}; let lastKnownAt = 0; let lastKnownBusy = false;
  async function loadLastKnown() {
    if (lastKnownBusy || S().mode === 'demo' || Date.now() - lastKnownAt < 10 * 60e3) return;
    const ids = [...new Set(sources().flatMap((src) => Object.entries(src).filter(([k, v]) => k !== 'name' && typeof v === 'string' && !v.startsWith('button.')).map(([, v]) => v)))]
      .filter((id) => S().get(id));
    if (!ids.length) return;
    lastKnownBusy = true;
    try {
      const r = await HD.ha.callWS({ type: 'history/history_during_period', start_time: new Date(Date.now() - 7 * 864e5).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false });
      const t = (row) => ((row.lu || row.lc) * 1000) || Date.parse(row.last_updated || row.last_changed);
      const good = (row) => { const st = row.s ?? row.state; return st != null && st !== 'unknown' && st !== 'unavailable'; };
      // Readings after a source lost touch with the car (its awake/asleep entity went unknown)
      // are not trusted, so each source's values stop at that moment
      const cutoff = (src) => {
        const rows = (r || {})[src.awake || src.asleep] || [];
        for (let i = rows.length - 1; i >= 0; i--) if (good(rows[i])) return i + 1 < rows.length ? t(rows[i + 1]) : Infinity;
        return Infinity;
      };
      const out = {};
      sources().forEach((src) => {
        const until = cutoff(src);
        Object.entries(src).forEach(([k, id]) => {
          if (k === 'name' || typeof id !== 'string') return;
          const rows = (r || {})[id] || [];
          for (let i = rows.length - 1; i >= 0; i--) {
            if (good(rows[i]) && t(rows[i]) < until) { out[id] = { state: String(rows[i].s ?? rows[i].state), at: t(rows[i]) }; break; }
          }
        });
      });
      lastKnown = out; lastKnownAt = Date.now();
      HD.app.refresh();   // the Car page or the car card on Home
    } catch (e) {
      console.warn('Last known car values unavailable', e);
      lastKnownAt = Date.now() - 9.5 * 60e3;   // try again in 30 s, not on every redraw
    } finally { lastKnownBusy = false; }
  }

  // Live value from the first source that has one, else the newest last-known value
  function pick(key) {
    const l = live(key); if (l) return l;
    let best = null;
    for (const src of sources()) {
      const id = src[key]; const k = id && lastKnown[id];
      if (k && (!best || k.at > best.at)) best = { id, src: src.name, stale: true, state: k.state, at: k.at };
    }
    return best;
  }
  const val = (key) => { const p = pick(key); return p ? (p.stale ? p.state : S().state(p.id)) : null; };
  const num = (key) => { const p = pick(key); if (!p) return null; if (!p.stale) return S().num(p.id); const v = parseFloat(p.state); return Number.isFinite(v) ? v : null; };
  const unit = (key) => { const p = pick(key); return p ? S().attr(p.id, 'unit_of_measurement') : null; };
  // A wake button: config `wake`, else the integration's usual name next to the flash button
  function wakeId() {
    for (const src of sources()) {
      const cands = [src.wake, src.flash && src.flash.replace(/flash_lights$/, 'wake'), src.flash && src.flash.replace(/flash_lights$/, 'wake_up')].filter(Boolean);
      const id = cands.find((c) => usable(c)); if (id) return { id, src: src.name };
    }
    return null;
  }
  // ── Readings from before the car fell asleep ──
  // Tesla Fleet polls every 10 min while the car is awake and not at all once it sleeps, so
  // whatever its last poll saw (31 Oct: unlocked with the boot open at 14:49, asleep at 14:59)
  // stays on its entities. A worrying reading (unlocked, something open) taken before the
  // source's own awake/asleep entity says the car went to sleep is labelled with that time.
  const sleptAt = (src) => {
    const a = src.awake && S().get(src.awake); if (a && a.state === 'off') return Date.parse(a.last_changed);
    const s = src.asleep && S().get(src.asleep); if (s && s.state === 'on') return Date.parse(s.last_changed);
    return null;
  };
  function beforeSleep(key) {
    const p = pick(key); if (!p || p.stale) return null;
    const src = sources().find((x) => x.name === p.src); const t = src && sleptAt(src);
    const e = S().get(p.id); if (!t || !e) return null;
    return Date.parse(e.last_updated) <= t + 1000 ? t : null;
  }

  // ── Refresh ──
  // Per source: its force-update button (`refresh`, else the Bluetooth bridge's usual
  // button.<prefix>_force_data_update next to its flash button), else
  // homeassistant.update_entity on its battery entity (makes Tesla Fleet poll now).
  // Fleet won't ask a sleeping car, so when nothing local is answering and the car is
  // asleep, Refresh offers to wake it first.
  let refreshUntil = 0;
  function refreshPlan() {
    const out = [];
    for (const src of sources()) {
      const btn = [src.refresh, src.flash && src.flash.replace(/flash_lights$/, 'force_data_update')].filter(Boolean).find((c) => c.startsWith('button.') && usable(c));
      if (btn) out.push({ press: btn, src });
      else if (src.soc && usable(src.soc)) out.push({ poll: src.soc, src });
    }
    return out;
  }
  async function refresh() {
    const plan = refreshPlan(); if (!plan.length) return;
    const local = plan.some((x) => x.press);
    const sleeping = plan.map((x) => sleptAt(x.src)).filter(Boolean);
    const wake = wakeId();
    let woke = false;
    if (!local && sleeping.length && wake) {
      if (!window.confirm(`The car has been asleep since ${clock(Math.max(...sleeping))}, so Tesla's cloud only has older readings. Wake it to refresh? (Uses a little battery.)`)) return;
      woke = true;
    }
    refreshUntil = Date.now() + (woke ? 75e3 : 20e3); lastKnownAt = 0; HD.views.car.update();
    const poll = () => Promise.all(plan.filter((x) => x.poll).map((x) => HD.ha.callService('homeassistant', 'update_entity', { entity_id: x.poll })));
    try {
      if (woke) await HD.ha.callService('button', 'press', { entity_id: wake.id });
      await Promise.all([...plan.filter((x) => x.press).map((x) => HD.ha.callService('button', 'press', { entity_id: x.press })), woke ? null : poll()]);
      // A woken car takes a while to come online; ask Fleet again as it does
      if (woke) [20e3, 45e3, 70e3].forEach((ms) => setTimeout(() => poll().catch(() => {}), ms));
      HD.app.toast(woke ? 'Waking the car. Fresh readings in about a minute.' : 'Asked the car for fresh readings.');
    } catch (e) {
      refreshUntil = 0; HD.app.toast(`Couldn't refresh: ${e.message}`);
    }
    setTimeout(() => HD.views.car && HD.views.car.update(), refreshUntil - Date.now() + 100);
  }

  // ── Software updates ──
  // Tesla Fleet's update entity is the obvious source, but Home Assistant 2026.10 leaves it "off"
  // once the car has scheduled an update (seen 23 Oct: 2026.38.3.2 downloaded and scheduled for
  // 02:29, entity said nothing), and it only offers Install while an update is "available", not
  // once it's scheduled. The integration's diagnostics carry Tesla's raw software_update fields,
  // so those are read as well (admin only; at most every 10 min, while the car page is open).
  const PENDING = ['available', 'scheduled', 'downloading', 'downloading_wifi_wait', 'installing'];
  const updateCands = () => sources().flatMap((src) => [src.update, src.flash && src.flash.replace(/^button\.(.+)_flash_lights$/, 'update.$1_update')])
    .filter((c) => c && c.startsWith('update.'));
  const updateId = () => updateCands().find((c) => S().get(c)) || null;
  let sw = null; let swAt = 0; let swBusy = false; let diagSched = null;
  async function loadSoftware(force) {
    if (swBusy || S().mode === 'demo' || !HD.ha.isLive() || (!force && Date.now() - swAt < 10 * 60e3)) return;
    swBusy = true; swAt = Date.now();
    try {
      const entries = await HD.ha.callWS({ type: 'config_entries/get', domain: 'tesla_fleet' });
      for (const e of entries || []) {
        if (e.state !== 'loaded') continue;
        const d = await HD.ha.rest(`/api/diagnostics/config_entry/${e.entry_id}`);
        const v = ((d && d.data && d.data.vehicles) || []).map((x) => (x && x.data) || {}).find((x) => 'vehicle_state_software_update_status' in x);
        if (!v) continue;
        const k = (n) => v[`vehicle_state_software_update_${n}`];
        sw = { status: k('status') || '', version: String(k('version') || '').split(' ')[0], scheduledAt: k('scheduled_time_ms') || null,
          download: k('download_perc'), install: k('install_perc'), duration: k('expected_duration_sec'), at: v.vehicle_state_timestamp || Date.now() };
        // The car's own charging schedule and departure (Tesla's legacy charge_state fields)
        const cs = (n) => v[`charge_state_${n}`];
        if (cs('scheduled_charging_mode') !== undefined || cs('scheduled_charging_pending') !== undefined) {
          diagSched = { mode: cs('scheduled_charging_mode') || null, startMin: cs('scheduled_charging_start_time_minutes') ?? null,
            pending: cs('scheduled_charging_pending') ?? null, departMin: cs('scheduled_departure_time_minutes') ?? null,
            precond: cs('preconditioning_enabled') ?? null, precondTimes: cs('preconditioning_times') || null,
            offPeak: cs('off_peak_charging_enabled') ?? null, at: v.charge_state_timestamp || v.vehicle_state_timestamp || Date.now() };
        }
        break;
      }
      if (HD.views.car && document.getElementById('car-card')) HD.views.car.update();
    } catch (e) { console.warn('Car software status unavailable', e); } finally { swBusy = false; }
  }
  // What the car is doing about software: the entity first, the raw Tesla fields when they know more
  function software() {
    const id = updateId(); const st = id ? S().get(id) : null; const a = (st && st.attributes) || {};
    const installed = a.installed_version || null;
    const out = { id, installed, status: '', version: null, at: null, pct: null, duration: null,
      canInstall: !!(st && st.state === 'on' && (a.supported_features & 1)) };
    if (st && st.state === 'on') { out.status = a.in_progress ? 'installing' : 'available'; out.version = a.latest_version; out.pct = a.update_percentage ?? null; }
    if (sw && PENDING.includes(sw.status) && sw.version && sw.version !== installed) {
      out.status = sw.status; out.version = sw.version; out.duration = sw.duration || null;
      out.at = sw.status === 'scheduled' ? sw.scheduledAt : null;
      out.pct = sw.status === 'installing' ? sw.install ?? out.pct : /^downloading/.test(sw.status) ? sw.download ?? null : null;
    }
    return out;
  }
  const whenText = (ms) => {
    const d = new Date(ms); const day = (x) => new Date(x).toDateString();
    const tag = day(d) === day(Date.now()) ? '' : day(d) === day(Date.now() + 864e5) ? ' tomorrow' : ` ${HD.u.fmt(d, { weekday: 'short', day: 'numeric', month: 'short' })}`;
    return `${HD.u.time(d)}${tag}`;
  };
  function softwareChip(u) {
    if (!u.status) return u.installed ? `<span class="car-chip">${icon('update')}${esc(u.installed)}</span>` : '';
    // Kept short so the chip stays on one line; the version is in the box under the controls
    const text = u.status === 'scheduled' ? (u.at ? `Update at ${HD.u.time(new Date(u.at))}` : 'Update scheduled')
      : u.status === 'installing' ? `Installing${u.pct != null ? ` ${u.pct}%` : ''}`
      : u.status === 'downloading' ? `Downloading${u.pct != null ? ` ${u.pct}%` : ''}`
      : u.status === 'downloading_wifi_wait' ? 'Update needs Wi-Fi' : 'Update ready';
    return chip(false, 'update', text);
  }
  function softwareHtml(u) {
    if (!u.status) return '';
    const mins = u.duration ? `about ${Math.round(u.duration / 60)} min` : 'a while';
    const elsewhere = 'use the car’s screen or the Tesla app';
    const say = {
      available: u.canInstall ? `Downloaded and ready. Installing takes ${mins}, and the car can’t be driven until it finishes.`
        : `Downloaded and ready. Home Assistant isn’t allowed to start it (Tesla Fleet needs vehicle command access), so ${elsewhere}.`,
      scheduled: `The car has scheduled it for ${u.at ? whenText(u.at) : 'later'} and will install it then (${mins}). Home Assistant can’t bring a scheduled update forward; to install it now, ${elsewhere}.`,
      downloading: `Downloading${u.pct != null ? ` (${u.pct}%)` : ''}. It can be installed once the download finishes.`,
      downloading_wifi_wait: 'Waiting for Wi-Fi to download it.',
      installing: `Installing${u.pct != null ? ` (${u.pct}%)` : ''}. The car can’t be driven until it finishes.`,
    }[u.status] || '';
    const ask = `Install ${u.version || 'the update'} now? The car can’t be driven for ${mins}.`;
    return `<div class="car-sw">${icon('update')}<p><b>Software ${esc(u.version || 'update')}</b>${u.installed ? ` <small>(now ${esc(u.installed)})</small>` : ''}<br>${esc(say)}</p>
      ${u.canInstall && u.status === 'available' ? `<button class="car-btn" data-car="install" data-entity="${u.id}" data-ask="${esc(ask)}">${icon('update')}<span>Install now</span></button>` : ''}</div>`;
  }

  // ── The car's charging schedule ──
  // Tesla Fleet's binary sensors (disabled by default in HA; enable them):
  // scheduled_charging_pending, preconditioning_enabled, preconditioning, battery_heater,
  // named after the Fleet source (button.<car>_flash_lights → binary_sensor.<car>_…). The start
  // and departure times aren't entities, so they come from the diagnostics read above
  // (admin only, while the car page is open); config.ev.schedule = false hides all of it.
  const SCHED_KEYS = ['scheduled_charging_pending', 'preconditioning_enabled', 'preconditioning', 'battery_heater'];
  const fleetPrefixes = () => sources().map((src) => (src.flash || '').match(/^button\.(.+)_flash_lights$/)).filter(Boolean).map((m) => m[1]);
  const schedIds = () => fleetPrefixes().flatMap((p) => SCHED_KEYS.map((k) => `binary_sensor.${p}_${k}`));
  function schedEntity(key) {
    for (const p of fleetPrefixes()) {
      const id = `binary_sensor.${p}_${key}`;
      if (S().get(id) && S().available(id)) return S().state(id) === 'on';
    }
    return null;
  }
  const minClock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  function schedule() {
    if (C().ev && C().ev.schedule === false) return null;
    const d = diagSched || (S().mode === 'demo' && HD.demo.carSchedule) || {};
    const out = {
      pending: schedEntity('scheduled_charging_pending') ?? d.pending ?? null,
      precondOn: schedEntity('preconditioning_enabled') ?? d.precond ?? null,
      precondNow: schedEntity('preconditioning'), heater: schedEntity('battery_heater'),
      mode: d.mode || null, startMin: d.mode === 'StartAt' && d.startMin != null ? d.startMin : null,
      departMin: d.departMin ?? null, precondTimes: d.precondTimes, offPeak: d.offPeak,
    };
    if (out.pending == null && out.precondOn == null && !out.mode) return null;
    return out;
  }
  // Is a minute-of-day inside the cheap window?
  function cheapAt(min) {
    const d = new Date(nowTs()); d.setHours(0, 0, 0, 0); d.setMinutes(min + 1);
    return HD.tariff.isOffPeak(d.getTime());
  }
  function schedChips(sc) {
    if (!sc) return '';
    return [
      sc.pending ? chip(true, 'clock', sc.startMin != null ? `Charges at ${minClock(sc.startMin)}` : 'Charge scheduled') : '',
      sc.precondNow ? `<span class="car-chip ok">${icon('fan')}Preconditioning</span>` : '',
      sc.heater ? `<span class="car-chip ok">${icon('flame')}Warming battery</span>` : '',
    ].join('');
  }
  // Lines for the plan box: what the car will do by itself, and a warning when that costs money
  function schedHtml(sc, plugged) {
    if (!sc) return '';
    const parts = [];
    if (sc.mode === 'StartAt' && sc.startMin != null) parts.push(`Car's schedule: starts charging at ${minClock(sc.startMin)}${sc.pending ? ' (set for tonight)' : ''}`);
    else if (sc.mode === 'DepartBy') parts.push('Car\'s schedule: charges to be ready by its departure time');
    else if (sc.pending) parts.push('Car\'s schedule: charging is scheduled');
    if (sc.departMin != null && (sc.precondOn || sc.mode === 'DepartBy')) {
      const days = sc.precondTimes === 'weekdays' ? ' on weekdays' : sc.precondTimes === 'all_week' ? ' every day' : '';
      parts.push(`departure ${minClock(sc.departMin)}${sc.precondOn ? `, cabin warmed for it${days}` : ''}`);
    }
    let warn = '';
    if (sc.mode === 'Off') warn = 'The car has no charging schedule, so it starts charging as soon as it\'s plugged in, at the peak rate outside the cheap hours. Set scheduled charging in the car or the Tesla app.';
    else if (sc.startMin != null && !cheapAt(sc.startMin)) warn = `The car's schedule starts at ${minClock(sc.startMin)}, outside the cheap hours.`;
    if (!parts.length && !warn) return '';
    return `${parts.length ? `<p class="sub car-sched">${icon('clock')}<span>${esc(parts.join('; '))}.</span></p>` : ''}
      ${warn && (plugged || sc.mode !== 'Off') ? `<p class="note car-sched-warn">${icon('alert')}<span>${esc(warn)}</span></p>` : warn ? `<p class="sub car-sched">${icon('alert')}<span>${esc(warn)}</span></p>` : ''}`;
  }

  const toMiles = (v, u) => (v == null ? null : /mi/i.test(u || '') ? v : v * 0.621371);
  const toPsi = (v, u) => (v == null ? null : /psi/i.test(u || '') ? v : /kpa/i.test(u || '') ? v * 0.145038 : v * 14.5038);

  // Distance in miles between two lat/longs
  function miles(a, b) {
    const R = 3958.8; const r = (d) => (d * Math.PI) / 180;
    const dLat = r(b[0] - a[0]); const dLon = r(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function whereText() {
    // The Bluetooth bridge only reaches the car on the driveway, so if it's the source the car is home
    const viaBle = pick('soc') && /bluetooth/i.test(pick('soc').src || '');
    if (viaBle) return 'At home';
    const t = pick('location');
    if (t) {
      const st = S().state(t.id);
      if (st === 'home') return 'At home';
      if (st && st !== 'not_home' && st !== 'unknown') return `At ${HD.u.cap(st.replace(/_/g, ' '))}`;
      const lat = S().attr(t.id, 'latitude'); const lon = S().attr(t.id, 'longitude');
      const z = S().get('zone.home');
      if (lat != null && z && z.attributes.latitude != null) {
        const d = miles([z.attributes.latitude, z.attributes.longitude], [lat, lon]);
        if (d < 0.1) return 'At home';
        return `${d < 10 ? d.toFixed(1) : Math.round(d)} mi from home`;
      }
    }
    return 'Location unknown';
  }

  // Top-down crossover, nose up — an original drawing, not any maker's design.
  // It shows what the car is doing: charging (port glows, energy flows down the cable),
  // plugged in, doors/frunk/boot/windows open, climate running, sentry on, asleep,
  // lights flashing and low tyres. Tyre pressures sit beside each wheel.
  let flashUntil = 0;
  let lastRender = null;   // state for the Tesla picture (car-render.js), set by carHtml()
  function carSvg(tyres, target, st) {
    const low = (v) => v != null && v < target - 3;
    const lab = (v, x, y, anchor) => `<text x="${x}" y="${y}" text-anchor="${anchor}" class="tp ${low(v) ? 'low' : ''}">${v == null ? '–' : Math.round(v)}<tspan class="u"> psi</tspan></text>`;
    const wheel = (x, y, v) => `<rect class="wheel ${low(v) ? 'low' : ''}" x="${x}" y="${y}" width="16" height="46" rx="6"/>`;
    // Doors hinge at their front edge and swing out
    const door = (side, y0, y1, open) => {
      const x = side === 'l' ? 97 : 203;
      if (!open) return `<path class="seam" d="M${x} ${y1}h${side === 'l' ? 7 : -7}"/>`;
      return `<g class="door-open" transform="rotate(${side === 'l' ? 38 : -38} ${x} ${y0})"><rect x="${side === 'l' ? x - 6 : x}" y="${y0}" width="6" height="${y1 - y0}" rx="3"/></g>`;
    };
    const cls = [
      st.asleep ? 'asleep' : '', st.charging ? 'charging' : '', st.plugged ? 'plugged' : '',
      st.climate ? 'climate' : '', st.sentry ? 'sentry' : '', Date.now() < flashUntil ? 'flashing' : '',
    ].filter(Boolean).join(' ');
    return `<svg class="car-top ${cls}" style="--paint:${esc(C().ev.colour || '#5f7fa8')}" viewBox="0 0 300 340" role="img" aria-label="The car from above: ${esc(st.summary)}">
      <defs>
        <linearGradient id="car-paint" x1="0" x2="1"><stop offset="0" class="paint-a"/><stop offset=".5" class="paint-b"/><stop offset="1" class="paint-a"/></linearGradient>
        <radialGradient id="car-glow"><stop offset="0" class="glow-a"/><stop offset="1" class="glow-b"/></radialGradient>
      </defs>
      <ellipse class="shadow" cx="150" cy="172" rx="70" ry="160"/>
      ${st.plugged ? '<path class="cable" d="M96 268 C 60 274 46 300 22 334"/><path class="cable-flow" d="M22 334 C 46 300 60 274 96 268"/>' : ''}
      ${wheel(86, 66, tyres[0])}${wheel(198, 66, tyres[1])}${wheel(86, 228, tyres[2])}${wheel(198, 228, tyres[3])}
      <g class="beams"><path d="M110 30 L84 -20 L136 -20 Z"/><path d="M190 30 L164 -20 L216 -20 Z"/></g>
      <path class="body" d="M150 22 C181 22 197 30 199 50 L203 104 L203 250 L200 292 C198 310 182 318 150 318 C118 318 102 310 100 292 L97 250 L97 104 L101 50 C103 30 119 22 150 22 Z"/>
      <ellipse class="mirror" cx="91" cy="114" rx="7" ry="4"/><ellipse class="mirror" cx="209" cy="114" rx="7" ry="4"/>
      <path class="hood ${st.frunk ? 'open' : ''}" d="M106 52 C120 34 180 34 194 52 L191 92 C172 85 128 85 109 92 Z"/>
      <path class="lamp head" d="M108 44 Q118 31 136 28"/><path class="lamp head" d="M192 44 Q182 31 164 28"/>
      <path class="glass screen" d="M110 100 C130 90 170 90 190 100 L184 134 C166 128 134 128 116 134 Z"/>
      <path class="glass sunroof" d="M116 138 C134 132 166 132 184 138 L186 234 C166 240 134 240 114 234 Z"/>
      <path class="roof-bar" d="M115 186 H185"/>
      <path class="glass rear" d="M114 240 C134 246 166 246 186 240 L182 268 C166 274 134 274 118 268 Z"/>
      <path class="win ${st.windows ? 'open' : ''}" d="M103 110 L110 106 L110 232 L102 228 Z"/><path class="win ${st.windows ? 'open' : ''}" d="M197 110 L190 106 L190 232 L198 228 Z"/>
      <path class="boot ${st.trunk ? 'open' : ''}" d="M112 278 C134 284 166 284 188 278 L197 292 C192 310 108 310 103 292 Z"/>
      <path class="lamp tail" d="M108 302 Q150 316 192 302"/>
      ${door('l', 106, 168, st.doors[0])}${door('r', 106, 168, st.doors[1])}${door('l', 170, 232, st.doors[2])}${door('r', 170, 232, st.doors[3])}
      <g class="air"><circle cx="150" cy="186" r="14"/><circle cx="150" cy="186" r="14"/><circle cx="150" cy="186" r="14"/></g>
      <circle class="sentry-eye" cx="150" cy="104" r="4"/>
      <circle class="port" cx="99" cy="268" r="5"/>
      ${st.charging ? '<circle class="port-glow" cx="99" cy="268" r="16" fill="url(#car-glow)"/>' : ''}
      ${st.asleep ? '<text class="zz" x="214" y="40">z<tspan dx="2" dy="-8">z</tspan></text>' : ''}
      ${lab(tyres[0], 82, 92, 'end')}${lab(tyres[1], 218, 92, 'start')}${lab(tyres[2], 82, 254, 'end')}${lab(tyres[3], 218, 254, 'start')}
    </svg>`;
  }


  const chip = (on, ic, text, cls = '') => `<span class="car-chip ${on ? 'ok' : 'warn'} ${cls}">${icon(ic)}${esc(text)}</span>`;

  function carHtml() {
    const ev = C().ev;
    const soc = num('soc');
    const range = toMiles(num('range'), unit('range'));
    const limit = num('limit');
    const awake = val('awake'); const asleep = val('asleep');
    const isAsleep = asleep != null ? asleep === 'on' : awake != null ? awake !== 'on' : null;
    const wcPower = wcPowerNow();
    const chargingState = val('charging');
    const carPower = num('chargerPower');
    const plugged = wcPlugged() || val('cable') === 'on' || (chargingState && !['disconnected', 'unknown'].includes(chargingState));
    const power = Math.max(wcPower, carPower || 0);
    const statusText = who() === 'checking' && !plugged ? 'Checking whose car is plugged in' : power > 0.1 ? `Charging at ${kw(power)}` : chargingState === 'complete' ? 'Charge complete' : plugged ? 'Plugged in, not charging' : 'Not plugged in';
    const tp = ['tpmsFl', 'tpmsFr', 'tpmsRl', 'tpmsRr'].map((k) => toPsi(num(k), unit(k)));
    const target = ev.tyreTarget || 42;
    const lowTyres = tp.filter((v) => v != null && v < target - 3).length;
    const locked = val('locked'); const sentry = val('sentry'); const windows = val('windows');
    const doorKeys = ['doorFl', 'doorFr', 'doorRl', 'doorRr', 'frunk', 'trunk'];
    const anyDoor = doorKeys.some((k) => { const v = val(k); return v === 'on' || v === 'open'; });
    const doorsKnown = doorKeys.some((k) => val(k) != null);
    // Open readings all from before the car slept → "was open", labelled with when it slept
    const openKeys = doorKeys.filter((k) => { const v = val(k); return v === 'on' || v === 'open'; });
    const doorsBefore = openKeys.length && openKeys.every((k) => beforeSleep(k)) ? Math.max(...openKeys.map(beforeSleep)) : null;
    const doubt = (ic, text, t) => `<span class="car-chip doubt" title="Last reading before the car went to sleep at ${clock(t)}. Tap Refresh to check.">${icon(ic)}${esc(text)}<small>before ${clock(t)}</small></span>`;
    const climate = val('climate'); const inside = num('insideTemp'); const outside = num('outsideTemp');
    const swu = software(); loadSoftware();
    const odo = toMiles(num('odometer'), unit('odometer'));
    const via = pick('soc');
    const stale = !!(via && via.stale);
    if (!via || stale) loadLastKnown();
    const updated = via ? (stale ? new Date(via.at).toISOString() : S().get(via.id).last_updated) : null;
    const any = !!via;
    const bleSrc = sources().find((src) => /bluetooth/i.test(src.name || ''));
    const bleDown = bleSrc && bleSrc.soc && !S().available(bleSrc.soc);
    const wake = wakeId();
    const carState = {
      asleep: isAsleep === true, charging: power > 0.1, plugged: !!plugged,
      climate: climate != null && climate !== 'off', sentry: sentry === 'on',
      frunk: val('frunk') === 'open', trunk: val('trunk') === 'open', windows: windows != null && windows !== 'closed',
      doors: ['doorFl', 'doorFr', 'doorRl', 'doorRr'].map((k) => val(k) === 'on'),
      flashing: Date.now() < flashUntil, chargeText: power > 0.1 ? `Charging ${kw(power)}` : '',
      summary: [statusText, anyDoor ? 'something is open' : '', climate && climate !== 'off' ? 'climate on' : ''].filter(Boolean).join(', '),
    };
    HD.carRender.load();
    const useRender = HD.carRender.ok();
    lastRender = useRender ? { st: carState, tp, target } : null;

    const chips = [
      locked != null ? (locked !== 'locked' && beforeSleep('locked') ? doubt('unlock', 'Unlocked', beforeSleep('locked')) : chip(locked === 'locked', locked === 'locked' ? 'lock' : 'unlock', locked === 'locked' ? 'Locked' : 'Unlocked')) : '',
      sentry != null ? `<span class="car-chip ${sentry === 'on' ? 'ok' : ''}">${icon('eye')}Sentry ${sentry === 'on' ? 'on' : 'off'}</span>` : '',
      doorsKnown ? (anyDoor && doorsBefore ? doubt('door', 'A door was open', doorsBefore) : chip(!anyDoor, 'door', anyDoor ? 'A door is open' : 'Doors shut')) : '',
      windows != null ? (windows !== 'closed' && beforeSleep('windows') ? doubt('window', 'Windows open', beforeSleep('windows')) : chip(windows === 'closed', 'window', windows === 'closed' ? 'Windows up' : 'Windows open')) : '',
      climate != null ? `<span class="car-chip ${climate !== 'off' ? 'ok' : ''}">${icon('fan')}Climate ${climate === 'off' ? 'off' : 'on'}</span>` : '',
      lowTyres ? chip(false, 'alert', `${lowTyres} tyre${lowTyres > 1 ? 's' : ''} low`) : '',
      softwareChip(swu),
      schedChips(schedule()),
      slotChip(nowTs()),
    ].join('');

    const btn = (key, label, ic, action, extra = '') => {
      const p = pick(key); if (!p) return '';
      return `<button class="car-btn" data-car="${action}" data-entity="${p.id}" ${extra}>${icon(ic)}<span>${label}</span></button>`;
    };
    const controls = [
      btn('locked', locked === 'locked' ? 'Unlock' : 'Lock', locked === 'locked' ? 'unlock' : 'lock', locked === 'locked' ? 'unlock' : 'lock'),
      btn('climate', climate && climate !== 'off' ? 'Climate off' : 'Climate on', 'fan', 'climate'),
      btn('frunk', 'Frunk', 'box', 'open-frunk'),
      btn('trunk', val('trunk') === 'open' ? 'Close boot' : 'Open boot', 'box', val('trunk') === 'open' ? 'close' : 'open'),
      btn('chargePort', val('chargePort') === 'open' ? 'Close port' : 'Charge port', 'plug', val('chargePort') === 'open' ? 'close' : 'open'),
      btn('flash', 'Flash', 'flash', 'press'),
    ].join('');

    return `
      <header class="car-head"><div><p class="eyebrow-label">${esc(ev.name || 'Car')}</p>
        <h2>${icon('pin')}${esc(whereText())}</h2></div>
        <div class="car-head-end">${refreshPlan().length ? `<button class="car-refresh${Date.now() < refreshUntil ? ' busy' : ''}" data-car="refresh" data-entity="" ${Date.now() < refreshUntil ? 'disabled' : ''} title="Ask the car for fresh readings">${icon('refresh')}<span>${Date.now() < refreshUntil ? 'Refreshing…' : 'Refresh'}</span></button>` : ''}
        <span class="pill ${!stale && isAsleep === false ? 'ok' : ''}">${!any ? 'No data' : stale ? `Last seen ${esc(ago(updated))}` : isAsleep ? 'Asleep' : 'Awake'}</span></div></header>
      ${stale || !any ? `<p class="note car-stale">${icon('alert')}<span>No live data from the car${bleDown ? ': the Bluetooth bridge is offline' : ''}${bleDown ? ' and' : ':'} Tesla Fleet has had nothing since ${updated ? HD.u.time(updated) + (Date.now() - Date.parse(updated) > 12 * 3600e3 ? ` on ${HD.u.fmt(updated, { weekday: 'short', day: 'numeric', month: 'short' })}` : '') : 'Home Assistant restarted'} (it doesn't wake a sleeping car). ${any ? 'Showing the last known state.' : ''}</span>${wake ? `<button class="car-btn" data-car="wake" data-entity="${wake.id}">${icon('power')}<span>Wake car</span></button>` : ''}</p>` : ''}
      ${any ? `
        <div class="car-main${useRender ? ' has-render' : ''}">
          ${useRender ? '<div class="car-render-slot"></div>' : carSvg(tp, target, carState)}
          <div class="car-side">
            <div class="car-soc"><p class="big">${pct(soc)}</p>${range != null ? `<p>${Math.round(range)} mi<small>estimated range</small></p>` : ''}</div>
            <div class="soc-bar car"><i style="width:${soc || 0}%"></i>${limit ? `<b style="left:${limit}%" title="Charge limit ${limit}%"></b>` : ''}</div>
            <p class="sub">${statusText}${limit ? ` · limit ${pct(limit)}` : ''}</p>
            ${etaHtml(chargeEta(nowTs(), soc, limit, power))}
            <div class="car-chips">${chips}</div>
          </div>
        </div>
        ${stale ? '' : `<div class="car-controls">${controls}</div>${cabinHtml(climate, inside)}`}
        ${softwareHtml(swu)}
        <p class="sub car-foot">${[odo != null ? `${Math.round(odo).toLocaleString('en-GB')} mi` : '', inside != null ? `${Math.round(inside)}° inside` : '', outside != null ? `${Math.round(outside)}° outside` : '', via ? `via ${via.src}${stale ? ' (last known)' : ''}` : '', updated ? `updated ${ago(updated)}` : ''].filter(Boolean).join(' · ')}</p>`
      : '<p class="note">No car data yet. Tesla Fleet or the Bluetooth bridge needs to be connected in Home Assistant.</p>'}
      <dl class="kv car-kv">
        <div><dt>Wall Connector</dt><dd>${esc(HD.u.cap((S().state(ev.status) || '').replace(/_/g, ' ')) || '–')}</dd></div>
        <div><dt>Grid voltage</dt><dd>${S().num(ev.voltage) != null ? `${Math.round(S().num(ev.voltage))} V` : '–'}</dd></div>
      </dl>`;
  }

  // ── cabin temperature: the climate entity's target, − / + like the AC stepper ──
  // Taps are gathered for 0.8 s and sent as one climate.set_temperature. Setting it while the
  // climate is off just stores it in the car; Climate on then warms or cools to it.
  let cabinPending = null; let cabinTimer = null;
  function cabinLimits(id) {
    const a = (k) => Number(S().attr(id, k));
    const lo = Number.isFinite(a('min_temp')) ? a('min_temp') : 15;
    const hi = Number.isFinite(a('max_temp')) ? a('max_temp') : 28;
    const stp = a('target_temp_step') > 0 ? a('target_temp_step') : 0.5;
    return { lo, hi, stp };
  }
  function cabinHtml(climate, inside) {
    const p = pick('climate'); if (!p || climate == null) return '';
    const set = S().attr(p.id, 'temperature');
    if (set == null && cabinPending == null) return '';   // the entity doesn't take a temperature
    const { lo, hi, stp } = cabinLimits(p.id);
    const t = cabinPending ?? Number(set);
    const on = climate !== 'off';
    const fmt = (v) => (stp < 1 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v)));
    const note = on ? (inside != null ? `Climate on · ${Math.round(inside)}° inside now` : 'Climate on')
      : 'Used next time the climate comes on';
    return `<div class="car-cabin"><div><span class="name">${icon('fan')}Cabin temperature</span><small class="cabin-note">${esc(note)}</small></div>
      <div class="ac-step" role="group" aria-label="Cabin temperature">
        <button data-car="temp" data-dir="-1" data-entity="${p.id}" aria-label="Cooler" ${t > lo ? '' : 'disabled'}>−</button>
        <b class="${cabinPending != null ? 'pending' : ''}">${fmt(t)}<small>°</small></b>
        <button data-car="temp" data-dir="1" data-entity="${p.id}" aria-label="Warmer" ${t < hi ? '' : 'disabled'}>+</button></div></div>`;
  }
  function nudgeCabin(id, dir) {
    const { lo, hi, stp } = cabinLimits(id);
    const cur = cabinPending ?? Number(S().attr(id, 'temperature'));
    if (!Number.isFinite(cur)) return;
    cabinPending = Math.min(hi, Math.max(lo, Math.round((cur + dir * stp) / stp) * stp));
    HD.views.car.update();
    clearTimeout(cabinTimer);
    cabinTimer = setTimeout(() => {
      const v = cabinPending;
      HD.ha.callService('climate', 'set_temperature', { entity_id: id, temperature: v })
        .then(() => HD.app.toast(`Cabin set to ${v}°. It can take a few seconds if the car was asleep.`))
        .catch((e) => HD.app.toast(`The car didn't respond: ${e.message}`))
        // Keep showing the new value until Home Assistant reports it (or give up after 10 s)
        .finally(() => setTimeout(() => { if (cabinPending === v) { cabinPending = null; HD.views.car.update(); } }, 10e3));
    }, 800);
  }

  // Car buttons. Opening things and unlocking ask first; everything else just goes.
  const ASK = { unlock: 'Unlock the car?', 'open-frunk': 'Open the frunk?', open: 'Open it?' };
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-car]'); if (!b) return;
    const a = b.dataset.car;
    if (a === 'refresh') { refresh(); return; }
    if (a === 'temp') { if (!b.disabled) nudgeCabin(b.dataset.entity, Number(b.dataset.dir)); return; }
    const id = b.dataset.entity; const domain = id.split('.')[0];
    if (ASK[a] && !window.confirm(a === 'open' ? `${b.textContent.trim()}?` : ASK[a])) return;
    if (a === 'install' && !window.confirm(b.dataset.ask || 'Install the update now?')) return;
    let call;
    if (a === 'lock' || a === 'unlock') call = ['lock', a];
    else if (a === 'climate') call = ['climate', S().state(id) === 'off' ? 'turn_on' : 'turn_off'];
    else if (a === 'open-frunk' || a === 'open') call = [domain, 'open_cover'];
    else if (a === 'close') call = [domain, 'close_cover'];
    else if (a === 'wake') { call = ['button', 'press']; lastKnownAt = 0; setTimeout(() => { lastKnownAt = 0; HD.views.car.update(); }, 60e3); }
    else if (a === 'install') { call = ['update', 'install']; setTimeout(() => loadSoftware(true), 90e3); }
    else if (a === 'press') { call = ['button', 'press']; flashUntil = Date.now() + 3200; HD.views.car.update(); setTimeout(() => HD.views.car.update(), 3300); }
    if (!call) return;
    b.disabled = true;
    HD.ha.callService(call[0], call[1], { entity_id: id })
      .then(() => HD.app.toast('Sent to the car. It can take a few seconds if it was asleep.'))
      .catch((e) => HD.app.toast(`The car didn't respond: ${e.message}`))
      .finally(() => { b.disabled = false; });
  });

  HD.car = { pick, who, soc: () => num('soc'),
    // When the charge level shown is an old reading (car asleep since a restart, or away): the
    // time it's from, else null. Looks the old readings up when there's no live one.
    socStaleAt: () => { const p = pick('soc'); if (!p || p.stale) loadLastKnown(); return p && p.stale ? p.at : null; },
    limit: () => num('limit'),
    eta: (liveKw) => chargeEta(nowTs(), num('soc'), num('limit'), liveKw), extraIds: () => [...Object.values(guestIds()), ...updateCands(), ...schedIds().filter((id) => S().get(id))] };

  function drawHistory() {
    const d = HD.data.daily; const box = document.getElementById('chart-ev');
    if (!d || !box) return;
    const id = C().energy.totals.ev;
    const guestDays = (history && history.guestDays) || new Map();
    const guest = d.days.map((day) => guestDays.get(day) || 0); const guestKwh = guest.reduce((a, v) => a + v, 0);
    const vals = (d.series[id] || []).map((v, i) => (v != null ? Math.max(0, v - guest[i]) : v));
    const cats = d.days.map((ts) => HD.u.fmt(ts, { day: 'numeric', month: 'short' }));
    const long = d.days.map((ts) => HD.u.fmt(ts, { weekday: 'short', day: 'numeric', month: 'short' }));
    const total = vals.reduce((a, v) => a + (v || 0), 0);
    const t = HD.tariff.tariffAt(nowTs());
    document.getElementById('ev-summary').innerHTML = `${kwh(total, 0)} over 30 days, about ${gbp(total * t.offPeak)} if all on the cheap rate (${gbp(total * t.peak)} at peak).${guestKwh > 0.05 ? ` Guests took another ${kwh(guestKwh, 1)}.` : ''}`;
    HD.chart.bars(box, {
      label: 'Car charging per day', height: 200, categories: cats, tipLabels: long,
      format: (v, tick) => (tick ? `${v}` : `${v.toFixed(1)} kWh`),
      series: [{ name: 'Car charging', values: vals, color: 'var(--s-load)' }, ...(guestKwh > 0.05 ? [{ name: 'Guest cars', values: guest, color: 'var(--s-cost)' }] : [])],
      tipExtra: (i) => `<div class="tip-note">≈ ${gbp(((vals[i] || 0) + guest[i]) * t.offPeak)} at ${pence(t.offPeak)}</div>`,
    });
  }

  HD.views.car = {
    title: 'Car',
    mount(root) {
      root.innerHTML = `
      <div class="panel-grid car">
        <section class="panel" id="car-card"></section>
        <section class="panel charge-panel"><header><h2>Charge now?</h2></header><div id="car-advice"></div>
          <div id="car-plan" class="charge-block"></div><div id="car-solar"></div><div id="car-history" class="charge-block"></div></section>
        <section class="panel wide"><header><h2>Charging, last 30 days</h2><p id="ev-summary"></p></header><div id="chart-ev" class="chart-box"></div></section>
        <section class="panel wide"><header><h2>Charging totals</h2><p>Your car, lifetime and by year, from the Wall Connector</p></header><div id="car-totals"></div></section>
        <section class="panel wide"><header><h2 title="Worked out from the battery, so preconditioning, sentry and standing are included. Charging away from home is found from the charge level. Pence per mile is what the charging cost, with its losses; your own solar is free.">Efficiency</h2><p id="car-eff-about"></p><div id="car-eff-unit" class="seg eff-unit" role="group" aria-label="Units"></div></header><div id="car-miles"></div><div id="chart-miles" class="chart-box"></div></section>
        ${C().ev && C().ev.compare ? `<section class="panel wide"><header><h2>Versus petrol</h2><p>${petrolSub()}</p></header><div id="car-petrol"></div></section>` : ''}
      </div>`;
      this.update(); this.redraw();
    },
    update() {
      const c = document.getElementById('car-card'); if (!c) return;
      HD.u.setHTML(c, carHtml());
      if (lastRender) HD.carRender.place(c, lastRender.st, lastRender.tp, lastRender.target);
      HD.u.setHTML(document.getElementById('car-advice'), adviceHtml());
      HD.u.setHTML(document.getElementById('car-plan'), planHtml());
      HD.u.setHTML(document.getElementById('car-solar'), solarHintHtml());
      HD.u.setHTML(document.getElementById('car-history'), historyHtml());
      HD.u.setHTML(document.getElementById('car-totals'), totalsHtml());
      HD.u.setHTML(document.getElementById('car-eff-about'), EFF[effUnit].about);
      HD.u.setHTML(document.getElementById('car-eff-unit'), effSegHtml());
      HD.u.setHTML(document.getElementById('car-miles'), milesHtml());
      const vp = document.getElementById('car-petrol'); if (vp) HD.u.setHTML(vp, petrolHtml());
    },
    redraw() {
      drawHistory();
      drawMiles();
      Promise.all([loadHistory(), loadForecast(), loadTotals(), loadMiles()]).then(() => { this.update(); drawMiles(); if (history && history.guestDays.size) drawHistory(); });
    },
  };
})();
