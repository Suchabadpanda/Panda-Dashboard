/*
 * Home view: the house drawn as a cross-section, three floors of rooms tinted
 * against the comfort target, with energy flowing between the roof panels,
 * battery, grid, heat pump and car. A "now" column sits alongside.
 */
window.HD = window.HD || {};
HD.views = HD.views || {};

(function () {
  const { esc, kw, kwh, gbp, pence, temp, pct, dur, ago, icon } = HD.u;
  const S = () => HD.store;

  // Tint a room by how far it sits from the comfort target (±3 °C saturates)
  function tint(t) {
    if (t == null) return '';
    const d = Math.max(-3, Math.min(3, t - HD.config.comfortTarget));
    const amt = Math.round((Math.abs(d) / 3) * 40);
    return `--tint: color-mix(in oklab, var(${d < 0 ? '--cool' : '--warm'}) ${amt}%, var(--room));`;
  }

  function flow(cls, power, label) {
    const on = Math.abs(power || 0) >= 0.05;
    // seconds per dash cycle: faster with more power
    const speed = on ? Math.max(0.35, 2.4 - Math.min(Math.abs(power), 8) * 0.25) : 0;
    return `<div class="flow ${cls} ${on ? 'on' : ''} ${power < 0 ? 'rev' : ''}" style="--speed:${speed}s" aria-hidden="true"><i></i><span>${on ? label : ''}</span></div>`;
  }

  // Icon for a light: config `icon`, else picked from its name, so lights side by side
  // on one tile (the hallway's entrance and toilet) can be told apart
  const lightIcon = (name, ic) => ic || (/toilet|wc|loo|bath|shower/i.test(name || '') ? 'toilet' : 'bulb');
  function lightBtn(id, name, ic) {
    if (!id) return '';
    const st = S().state(id);
    const avail = S().available(id);
    const tip = `${name || 'Light'}: ${!avail ? 'offline' : st === 'on' ? 'on' : 'off'}`;
    return `<button class="chip light icon-only ${st === 'on' ? 'on' : ''}" data-toggle="${id}" ${avail ? '' : 'disabled'} aria-pressed="${st === 'on'}" aria-label="${esc(tip)}" title="${esc(tip)}">${icon(lightIcon(name, ic))}</button>`;
  }

  // Sleep mode / motion off: an input_boolean that the room's motion-light automation checks,
  // so movement doesn't switch the light on (someone sleeping there, or motion simply off).
  // config: room.sleep / room.motionOff = 'input_boolean.…' or { id, name }
  const HOLDS = {
    sleep: { name: 'Sleep mode', icon: 'moon', cls: 'chip-sleep', mark: 'sleep-mark' },
    motionOff: { name: 'Motion sensor', icon: 'motionOff', cls: 'chip-motion-off', mark: 'motion-off-mark' },
  };
  const holdCfg = (r, k) => !r[k] ? null : typeof r[k] === 'string' ? { id: r[k] } : r[k];
  function holdBtn(r, k) {
    const c = holdCfg(r, k); if (!c || !c.id) return '';
    const d = HOLDS[k], name = c.name || d.name;
    const st = S().state(c.id);
    const avail = S().available(c.id);
    const tip = !avail ? `${name}: not set up in Home Assistant yet` : k === 'motionOff'
      ? (st === 'on' ? `${name} off: movement won't switch the light on · tap to turn it back on` : `${name} on · tap to stop movement switching the light on`)
      : (st === 'on' ? `${name} on: movement won't switch the light on · tap to turn off` : `${name} off · tap so movement won't switch the light on`);
    return `<button class="chip appliance ${d.cls} icon-only ${st === 'on' ? 'on' : ''}" data-toggle="${esc(c.id)}" ${avail ? '' : 'disabled'} aria-pressed="${st === 'on'}" aria-label="${esc(tip)}" title="${esc(tip)}">${icon(d.icon)}</button>`;
  }
  const holding = (r, k) => { const c = holdCfg(r, k); return !!c && S().state(c.id) === 'on'; };
  function holdMarks(r) {
    return (holding(r, 'sleep') ? `<span class="sleep-mark" title="Sleep mode: movement won't switch the light on">${icon('moon')}</span>` : '')
      + (holding(r, 'motionOff') ? `<span class="motion-off-mark" title="Motion sensor off: movement won't switch the light on">${icon('motionOff')}</span>` : '');
  }

  function acBtn(id) {
    if (!id) return '';
    const st = S().state(id); const avail = S().available(id);
    const on = avail && st !== 'off';
    const target = HD.ac ? HD.ac.target(id) : S().attr(id, 'temperature');
    const mode = { cool: 'Cool', heat: 'Heat', dry: 'Dry', fan_only: 'Fan', heat_cool: 'Auto', auto: 'Auto' }[st] || HD.u.cap(String(st || ''));
    const label = !avail ? 'AC · offline' : on ? `AC · ${mode}${target != null ? ` ${target}°` : ''}` : 'AC · off';
    return `<button class="chip appliance chip-ac icon-only ${on ? 'on' : ''}" data-toggle="${id}" ${avail ? '' : 'disabled'} aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(label)} · tap to turn ${on ? 'off' : 'on (last mode)'}">${icon('snow')}</button>`;
  }

  function tvBtn(id) {
    if (!id) return '';
    const st = S().state(id);
    const avail = S().available(id);
    const on = avail && st !== 'off' && st !== 'standby';
    const tip = `TV: ${!avail ? 'offline' : on ? 'on' : 'off'}`;
    return `<button class="chip appliance chip-tv icon-only ${on ? 'on' : ''}" data-toggle="${id}" ${avail ? '' : 'disabled'} aria-pressed="${on}" aria-label="${tip}" title="${tip}">${icon('tv')}</button>`;
  }

  // PC power: one button that wakes the PC when it's off and shuts it down when it's on.
  // room.pc = { name, wake: button (Wake on LAN), shutdown: button (HASS.Agent), state? }
  // "On" = the HASS.Agent entity (state, else shutdown) isn't unavailable: HASS.Agent's MQTT
  // entities drop to unavailable when the PC is off. Its buttons sit at "unknown" until
  // first pressed, so S().available() (which treats unknown as missing) isn't used here.
  // After a press the button shows "starting…"/"shutting down…" until the agent agrees (≤4/3 min).
  const pcPending = {};   // room name → { action: 'wake' | 'shutdown', until: ms }
  function pcStatus(r) {
    const agent = r.pc.state || r.pc.shutdown;
    const st = agent && S().state(agent);
    const on = st !== undefined && st !== null && st !== 'unavailable';
    const p = pcPending[r.name];
    if (p && (Date.now() > p.until || (p.action === 'wake') === on)) delete pcPending[r.name];
    if (pcPending[r.name]) return pcPending[r.name].action === 'wake' ? 'starting' : 'stopping';
    return on ? 'on' : 'off';
  }
  function pcBtn(r) {
    if (!r.pc || !(r.pc.wake || r.pc.shutdown)) return '';
    const name = r.pc.name || 'PC';
    const s = pcStatus(r);
    const can = s === 'on' ? !!r.pc.shutdown : s === 'off' ? !!r.pc.wake && S().state(r.pc.wake) !== undefined : false;
    const tip = {
      on: `${name}: on · tap to shut down`, off: `${name}: off · tap to wake`,
      starting: `${name}: starting…`, stopping: `${name}: shutting down…`,
    }[s];
    return `<button class="chip appliance chip-pc icon-only ${s === 'on' ? 'on' : ''} ${s === 'starting' || s === 'stopping' ? 'busy' : ''}" data-pc="${esc(r.name)}" ${can ? '' : 'disabled'} aria-pressed="${s === 'on'}" aria-label="${esc(tip)}" title="${esc(tip)}">${icon('power')}</button>`;
  }
  const findRoom = (name) => HD.config.floors.flatMap((f) => f.rooms).find((x) => x.name === name);
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-pc]'); if (!b || b.disabled) return;
    const r = findRoom(b.dataset.pc); if (!r || !r.pc) return;
    const name = r.pc.name || 'PC';
    const s = pcStatus(r);
    let action, id;
    if (s === 'on') {
      if (!window.confirm(`Shut down ${name}?`)) return;
      action = 'shutdown'; id = r.pc.shutdown;
    } else if (s === 'off') { action = 'wake'; id = r.pc.wake; } else return;
    b.disabled = true;
    HD.ha.callService('button', 'press', { entity_id: id }).then(() => {
      const wait = (action === 'wake' ? 4 : 3) * 60000;
      pcPending[r.name] = { action, until: Date.now() + wait };
      setTimeout(() => { HD.u.invalidate(); HD.app.refresh(); }, wait + 500);   // give up waiting even if nothing changes
      HD.app.toast(action === 'wake' ? `Waking ${name}…` : `Shutting down ${name}…`);
    }).catch((e) => HD.app.toast(`${name}: ${e.message}`)).finally(() => { HD.u.invalidate(); HD.app.refresh(); });
  });

  function washerChip(r) {
    // config.washer (washer.js) puts a fuller chip on its room; room.washer is the old read-only chip
    if (HD.washer && HD.washer.enabled()) return HD.washer.chip(r.name);
    if (!r.washer) return '';
    const st = S().state(r.washer);
    if (!S().available(r.washer)) return `<span class="chip status" title="Washing machine is offline in Home Assistant">${icon('drop')}Washer · offline</span>`;
    const running = !['stop', 'off', 'idle', 'none'].includes(String(st).toLowerCase());
    const done = r.washerDone && S().available(r.washerDone) ? HD.u.time(S().state(r.washerDone)) : '';
    return `<span class="chip status ${running ? 'on' : ''}">${icon('drop')}Washer · ${esc(HD.u.cap(String(st).replace(/_/g, ' ')))}${running && done ? ` until ${done}` : ''}</span>`;
  }

  function room(r) {
    const t = S().num(r.temp); const h = S().num(r.hum);
    const motion = r.motion && S().state(r.motion) === 'on';
    const lux = r.lux != null ? S().num(r.lux) : null;
    const lights = [lightBtn(r.light, r.lightName), ...(r.extraLights || []).map((l) => lightBtn(l.id, l.name, l.icon)), holdBtn(r, 'sleep'), holdBtn(r, 'motionOff'), acBtn(r.climate), HD.trv ? HD.trv.chip(r) : '', tvBtn(r.tv), pcBtn(r), shortcutsAt(r.name)].join('');
    const chips = [washerChip(r), HD.dryer ? HD.dryer.chip(r.name) : '', HD.dishwasher ? HD.dishwasher.chip(r.name) : '', vacChip(r)].join('');
    const lit = [r.light, ...(r.extraLights || []).map((l) => l.id)].some((id) => id && S().state(id) === 'on');
    const delta = t == null ? '' : (t - HD.config.comfortTarget);
    // A room waiting for its sensor (config has area: but nothing's in that area yet)
    const waiting = t == null && !S().get(r.temp);
    return `<article class="room ${r.slim ? 'slim' : ''} ${lit ? 'lit' : ''}" style="${tint(t)}" aria-label="${esc(r.name)}">
      <header><h3>${esc(r.name)}</h3><span class="room-icons">${holdMarks(r)}${motion ? `<span class="motion" title="Someone here · since ${HD.u.time(S().get(r.motion).last_changed)}">${icon('motion')}</span>` : ''}${HD.ac ? HD.ac.badge(r.climate) : ''}</span></header>
      ${waiting ? '<p class="room-wait">Sensor not set up yet</p>' : `<p class="room-temp">${temp(t)}<small>${delta === '' ? '' : `${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}`}</small></p>
      <p class="room-meta">${icon('drop')}${pct(h)}${lux != null ? ` <span class="lux" title="Light level">${icon('lux')}${Math.round(lux)} lx</span>` : ''}</p>`}
      ${lights ? `<div class="room-controls">${lights}</div>` : ''}${chips ? `<div class="room-chips">${chips}</div>` : ''}
    </article>`;
  }

  // A side card's live figure: what it's doing (small) over how much (big). The small line is
  // always there, so a card doesn't change height when, say, the battery goes idle.
  const nodeVal = (verb, value) => `<p class="node-val"><small>${esc(verb)}</small>${esc(value)}</p>`;

  // Attributes that make a card open the page with more about it: `at` is the panel there to
  // scroll to (a data-panel, or an element's id)
  const PAGES = { energy: 'Energy', car: 'Car', devices: 'Devices', rooms: 'Rooms' };
  const open = (page, at, tip) => `href="#${page}" ${at ? `data-goto="${at}"` : ''} title="${tip ? `${esc(tip)}\n` : ''}Open ${PAGES[page]}"`;
  // The same for a card whose heading is the link; it covers the whole card
  const openHead = (text, page, at, tip) => `<a class="card-link" ${open(page, at, tip)}>${text}</a>`;

  // What the panels should make today, once there's a forecast: what's made plus what's still
  // to come. After dark, tomorrow's.
  function solarHtml(pv, e) {
    const made = S().num(e.pvToday); const f = HD.solar && HD.solar.enabled() ? HD.solar.today() : null;
    const line = (txt, est) => `<span>Solar · ${txt}${est ? `<span class="est">${est}</span>` : ''}</span>`;
    if (!f) return line(`${kwh(made)} today`);
    if (f.left >= 0.05) {
      const p = f.total > 0 ? Math.min(100, ((made || 0) / f.total) * 100) : 0;
      return `${line(`${kwh(made)} today`, `about ${kwh(f.total)} expected`)}<span class="pv-bar" role="img" aria-label="${Math.round(p)}% of today's estimate made so far"><i style="width:${p.toFixed(0)}%"></i></span>`;
    }
    const next = HD.solar.tomorrow();
    return line(`${kwh(made)} today`, next != null ? `about ${kwh(next)} tomorrow` : '');
  }

  function houseHtml() {
    const e = HD.config.energy;
    const pv = HD.data.pvNow() || 0;
    const load = S().num(e.loadPower);
    const bat = S().num(e.batteryPower) || 0;   // + charging
    const batKw = kw(HD.data.batteryOut() ?? bat);   // after the inverter while discharging
    const grid = S().num(e.gridPower) || 0;     // + importing
    const soc = S().num(e.soc);
    const hpP = HD.heatpump.kw() || 0;
    // Standby draw (controls, circulation) isn't "running"; config.heatPump.runningAbove sets the line
    const hpOn = hpP > (HD.config.heatPump.runningAbove ?? 0.1);
    const hpm = HD.heatpump.mode();
    const hpPress = HD.heatpump.pressure();
    const evP = S().num(HD.config.ev.power) || 0;
    const evState = S().state(HD.config.ev.status);
    const tank = S().num(HD.config.heatPump.tankTemp);
    const outside = S().num(HD.config.heatPump.outdoorTemp || 'sensor.heat_pump_outdoor_temperature');
    const cap = S().num(e.capacity) || 27.12;

    // Landings and hallways (slim rooms) sit in the middle column, like the stairwell they
    // belong to, so the columns line up floor to floor whatever order the config lists them in.
    const arrange = (rooms) => {
      const slim = rooms.filter((r) => r.slim); const wide = rooms.filter((r) => !r.slim);
      if (slim.length === 1 && wide.length === 2) return [wide[0], slim[0], wide[1]];
      return rooms;
    };
    const layouts = HD.config.floors.map((f) => arrange(f.rooms));
    const cols = (rooms) => rooms.map((r) => (r.slim ? 'minmax(0, .72fr)' : 'minmax(0, 1fr)')).join(' ');
    const floors = HD.config.floors.map((f, i) => `
      <section class="floor" style="grid-template-columns:${cols(layouts[i])}" aria-label="${esc(f.name)}">
        ${layouts[i].map(room).join('')}
      </section>`).join('');

    return `
    <div class="section-drawing">
      <div class="side left">
        ${HD.garage ? HD.garage.html() : ''}
        <div class="link">
        <a class="node battery ${bat > 0.05 ? 'charging' : bat < -0.05 ? 'discharging' : ''}" ${open('energy', 'chart-soc')}>
          <div class="cell" style="--soc:${soc ?? 0}%"><i></i><span>${pct(soc)}</span></div>
          <h4>Battery</h4>
          ${nodeVal(bat > 0.05 ? 'Charging' : bat < -0.05 ? 'Supplying' : '', Math.abs(bat) > 0.05 ? batKw : 'Idle')}
          <p class="sub">${soc != null ? `${(soc / 100 * cap).toFixed(1)} of ${cap.toFixed(1)} kWh` : ''}</p>
        </a>
        ${flow('f-battery', -bat, batKw)}
        </div>
        <div class="link">
        <a class="node grid ${grid > 0.05 ? 'importing' : grid < -0.05 ? 'exporting' : ''}" ${open('energy', 'grid30')}>
          <div class="node-head"><svg class="pylon" viewBox="0 0 40 48" aria-hidden="true"><path d="M20 2L10 46M20 2l10 44M6 14h28M9 26h22M14 14l12 12M26 14L14 26M12 36h16"/></svg><h4>Grid</h4></div>
          ${nodeVal(grid > 0.05 ? 'Importing' : grid < -0.05 ? 'Exporting' : '', Math.abs(grid) > 0.05 ? kw(grid) : 'Balanced')}
          <p class="sub">${esc(HD.u.gridLabel(S().state(e.gridStatus)) || '')}</p>
        </a>
        ${flow('f-grid', grid, kw(grid))}
        </div>
      </div>

      <div class="house">
        <div class="roof ${pv > 0.05 ? 'generating' : ''}">
          <i class="roof-side" aria-hidden="true"></i>
          <i class="gable" aria-hidden="true"></i>
          <svg class="eaves" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100L50 0L100 100"/></svg>
          <div class="panels" aria-hidden="true">${'<i></i>'.repeat(12)}</div>
          <a class="roof-solar" ${open('energy', 'power')}><strong>${pv > 0.05 ? kw(pv) : 'No sun'}</strong>${solarHtml(pv, e)}</a>
          <p class="house-load">House using <strong>${kw(load)}</strong></p>
          ${flow('f-solar', pv, '')}
          <div class="house-btns left">${shortcutsAt('house', (sc) => !sc.toggle)}</div>
          <div class="house-btns right">${shortcutsAt('house', (sc) => sc.toggle)}</div>
        </div>
        <div class="walls"><i class="wall-side" aria-hidden="true"></i><div class="floors">${floors}</div></div>
        ${legendHtml()}
      </div>

      <div class="side right">
        ${HD.doorbell ? HD.doorbell.cardHtml() : ''}
        <div class="link">
        ${flow('f-hp', hpOn ? hpP : 0, kw(hpP))}
        <a class="node heatpump ${hpOn ? 'running' : ''} mode-${hpm.key}" ${open('energy', 'heatpump')}>
          <div class="node-head"><svg class="fan" viewBox="0 0 48 48" aria-hidden="true"><rect x="3" y="7" width="42" height="34" rx="4"/><circle cx="24" cy="24" r="11"/><path d="M24 24c0-6 3-9 6-9M24 24c6 0 9 3 9 6M24 24c0 6-3 9-6 9M24 24c-6 0-9-3-9-6"/></svg><h4>Heat pump</h4></div>
          ${hpOn ? nodeVal(hpm.label, kw(hpP)) : nodeVal(hpP >= 0.05 ? `${kw(hpP)} standby` : '', 'Resting')}
          ${HD.heatpump.lampsHtml(hpm)}
          <p class="sub hp-note">${esc(hpm.note)}${hpm.flowRate != null ? `<br>${Math.round(hpm.flowRate)} L/min` : ''}</p>
          <p class="sub">Tank ${temp(tank)}${outside != null ? `<br>Outside ${temp(outside)}` : ''}<br>${kwh(S().num(HD.config.heatPump.energyToday))} today${S().state(HD.config.heatPump.legionella) === 'on' ? ' · legionella cycle' : ''}</p>
          ${hpPress ? `<p class="sub hp-press ${hpPress.level}" title="Primary water pressure (normal ${hpPress.low.toFixed(1)}–${hpPress.high.toFixed(1)} bar when idle${hpPress.running ? '; it reads lower while the water pump runs' : ''})">Pressure ${hpPress.bar.toFixed(1)} bar${hpPress.running ? ' · pump on' : ''}</p>` : ''}
        </a>
        </div>
        <div class="link">
        ${flow('f-ev', evP, kw(evP))}
        <a class="node ev ${evP > 0.1 ? 'running' : ''}" ${open('car')}>
          <svg class="car" viewBox="0 0 56 32" aria-hidden="true"><path d="M4 22v-5l6-2 7-8h20l9 8 6 2v5z"/><circle cx="15" cy="24" r="4"/><circle cx="42" cy="24" r="4"/></svg>
          <h4>${HD.car && HD.car.who() === 'guest' ? 'Guest car' : esc(HD.config.ev.name || 'Car')}</h4>
          <p>${evP > 0.1 ? `Charging ${kw(evP)}` : evState === 'not_connected' ? 'Not plugged in' : esc((evState || '').replace(/_/g, ' '))}</p>
          ${evCharge(evP)}
          <p class="sub">${evP > 0.1 ? 'This' : 'Last'} session ${kwh(S().num(HD.config.ev.session))}</p>
        </a>
        </div>
      </div>
    </div>`;
  }

  // Our car's charge on the house view: a bar like the battery's, with the % inside and the charge limit marked, and, while
  // charging, when it will be done (same estimate as the Car page). Nothing for a guest's car.
  function evCharge(evP) {
    const soc = HD.car && HD.car.who() !== 'guest' ? HD.car.soc() : null;
    const staleAt = HD.car && HD.car.who() !== 'guest' ? HD.car.socStaleAt() : null;   // also asks for the last known one
    if (soc == null) return '';
    const limit = HD.car.limit();
    const e = evP > 0.1 && !staleAt && HD.car.who() !== 'checking' ? HD.car.eta(evP) : null;
    const clock = (ts) => HD.u.fmt(ts, { hour: '2-digit', minute: '2-digit' });
    let when = '';
    if (e && e.done) when = `Almost at ${pct(e.limit)}`;
    else if (e && e.stopAt) when = `Stops at ${clock(e.stopAt)},<br>at about ${pct(Math.floor(e.stopSoc))}`;
    else if (e) when = `${e.limit >= 100 ? 'Full' : `At ${pct(e.limit)}`} around ${clock(e.at)}<br>in about ${dur(e.mins)}`;
    else if (staleAt) when = `Last known, ${HD.u.fmt(staleAt, Date.now() - staleAt < 6 * 864e5 ? { weekday: 'short' } : { day: 'numeric', month: 'short' })} ${clock(staleAt)}`;
    return `<div class="ev-cell" role="meter" aria-label="Car charge" aria-valuenow="${Math.round(soc)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${soc}%"></i>${limit && limit < 100 ? `<b style="left:${limit}%" title="Charge limit ${limit}%"></b>` : ''}<span>${pct(soc)}</span></div>
          ${when ? `<p class="sub ev-eta">${when}</p>` : ''}`;
  }

  function roomTemps() {
    return HD.config.floors.flatMap((f) => f.rooms.map((r) => ({ name: r.name, t: S().num(r.temp) }))).filter((r) => r.t != null);
  }

  // Colour scale under the house, matching the room tint
  function legendHtml() {
    const c = HD.config.comfortTarget;
    return `<div class="temp-legend" aria-hidden="true"><span>${c - 3}°</span><i></i><span>${c}°</span><i class="warm"></i><span>${c + 3}°</span></div>`;
  }

  // ── Today's forecast, for the summary line (hourly, refreshed every 30 min) ──
  let hourly = null; let askedAt = 0;
  async function loadHourly() {
    if (Date.now() - askedAt < 60e3) return;   // called on every redraw; the forecast itself is cached 30 min
    askedAt = Date.now();
    const f = await HD.ha.hourlyForecast();
    if (f !== hourly) { hourly = f; HD.app.refresh(); }
  }
  const SKY = { 'clear-night': 'clear', cloudy: 'cloudy', fog: 'foggy', hail: 'hail', lightning: 'thunderstorms', 'lightning-rainy': 'thundery showers',
    partlycloudy: 'sunny spells', pouring: 'heavy rain', rainy: 'rain', snowy: 'snow', 'snowy-rainy': 'sleet', sunny: 'sunny', windy: 'windy', 'windy-variant': 'windy', exceptional: 'unsettled' };
  const WET = ['rainy', 'pouring', 'lightning-rainy', 'snowy', 'snowy-rainy', 'hail'];
  const wetHour = (h) => WET.includes(h.condition) || (h.precipitation_probability != null && h.precipitation_probability >= 60) || (h.precipitation != null && h.precipitation >= 0.5);
  // "Today: sunny spells, rain from 15:00, 8–13°". After 6 pm it describes tomorrow (7 am–10 pm).
  function forecastText(nowTs) {
    if (!hourly || !hourly.length) return '';
    const now = new Date(nowTs); const late = now.getHours() >= 18;
    const from = late ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 7).getTime() : nowTs - 3600e3;
    const to = late ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 22).getTime() : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59).getTime();
    const hrs = hourly.filter((h) => { const t = Date.parse(h.datetime); return t >= from && t <= to; });
    if (hrs.length < 2) return '';
    // Most common sky, ignoring the wet hours (they're described on their own)
    const count = {};
    hrs.filter((h) => !wetHour(h)).forEach((h) => { const c = h.condition === 'clear-night' ? 'sunny' : h.condition; count[c] = (count[c] || 0) + 1; });
    const main = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    const hh = (h) => { const d = new Date(Date.parse(h.datetime)); d.setMinutes(0, 0, 0); return HD.u.time(d.getTime()); };
    const wet = hrs.map(wetHour);
    const kind = (h) => (['snowy', 'snowy-rainy'].includes(h.condition) ? (h.condition === 'snowy' ? 'snow' : 'sleet') : h.condition === 'pouring' ? 'heavy rain' : 'rain');
    let rain = 'dry';
    if (wet.every(Boolean)) rain = `${kind(hrs[0])} all day`;
    else if (wet[0]) { const stop = wet.indexOf(false); rain = `${kind(hrs[0])} until ${hh(hrs[stop])}`; }
    else if (wet.some(Boolean)) { const i = wet.indexOf(true); const n = wet.filter(Boolean).length; rain = `${n <= 2 ? 'showers' : kind(hrs[i])} from ${hh(hrs[i])}`; }
    const temps = hrs.map((h) => h.temperature).filter((v) => v != null);
    const range = temps.length ? `${Math.round(Math.min(...temps))}–${Math.round(Math.max(...temps))}°` : '';
    const unit = (S().attr(HD.config.weather, 'wind_speed_unit') || 'km/h').toLowerCase();
    const gust = Math.max(0, ...hrs.map((h) => Math.max(h.wind_speed || 0, h.wind_gust_speed || 0)));
    const windy = gust >= (unit.includes('mph') ? 30 : unit.includes('m/s') ? 13 : 48);
    const sky = main && !wet.every(Boolean) ? SKY[main] || main.replace(/-/g, ' ') : '';
    const parts = [sky, rain, windy && sky !== 'windy' ? 'windy' : '', range].filter(Boolean);
    return `${late ? 'Tomorrow' : 'Today'}: ${parts.join(', ')}`;
  }

  // Greeting plus one summary line: who's about, temperatures, energy and the forecast
  function greetingHtml() {
    loadHourly();
    const hour = new Date().getHours();
    const part = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const name = (HD.config.people[0] || {}).name;
    const e = HD.config.energy;
    const temps = roomTemps();
    const avg = temps.length ? temps.reduce((a, r) => a + r.t, 0) / temps.length : null;

    // Who's moving around right now
    const busy = HD.config.floors.flatMap((f) => f.rooms).filter((r) => r.motion && S().state(r.motion) === 'on').map((r) => r.name);
    const place = (n) => (/'s\b/.test(n) ? esc(n) : `the ${esc(n.toLowerCase())}`);
    const headline = busy.length ? `Someone's in ${busy.map(place).join(' and ')}` : 'All quiet';

    // What the energy system is doing, in a few words
    const pv = HD.data.pvNow() || 0; const bat = S().num(e.batteryPower) || 0; const grid = S().num(e.gridPower) || 0;
    const soc = S().num(e.soc); const now = HD.u.now();
    const b = soc != null ? `battery ${pct(soc)}` : 'battery';
    let energy = '';
    if (grid > 0.1 && bat > 0.1 && HD.tariff.isOffPeak(now)) energy = `Filling the ${b} on the cheap rate`;
    else if (pv > 0.1 && grid < -0.1) energy = `Solar ${kw(pv)}, exporting ${kw(-grid)}`;
    else if (pv > 0.1) energy = `Solar ${kw(pv)}`;
    else if (grid < -0.1 && bat < -0.1) energy = `${HD.u.cap(b)}, exporting ${kw(-grid)}`;
    else if (bat < -0.1) energy = `Running on the ${b}`;
    else if (grid > 0.1) energy = `Buying ${kw(grid)}${soc != null ? ` · ${b}` : ''}`;
    else if (soc != null) energy = HD.u.cap(b);

    const extTemp = S().attr(HD.config.weather, 'temperature');
    const fc = forecastText(now);
    const items = [
      ['motion', `<strong>${headline}</strong>`, busy.length ? 'busy' : ''],
      avg != null ? ['thermo', `${avg.toFixed(1)}° in${extTemp != null ? `, ${Math.round(extTemp)}° out` : ''}`] : null,
      energy ? ['bolt', esc(energy)] : null,
      fc ? ['cloud', esc(fc)] : null,
    ].filter(Boolean);
    return `<section class="greeting">
      <h1>${part}${name ? `, ${esc(name)}` : ''}</h1>
      <p class="summary">${items.map(([ic, txt, cls = '']) => `<span class="sum ${cls}">${icon(ic)}${txt}</span>`).join('')}</p>
    </section>`;
  }

  // Robot vacuum, on the room tile with the appliances (config.vacuum.room, else the washing
  // machine's room): Dreame state and room when the integration is set up, else the dock
  // socket's power. Opens the vacuum's plan on Rooms.
  function vacRoom() {
    const all = HD.config.floors.flatMap((f) => f.rooms); const named = (n) => n && all.find((r) => r.name === n);
    return named((HD.config.vacuum || {}).room) || named((HD.config.washer || {}).room) || all.find((r) => r.washer) || all.filter((r) => !r.slim).pop();
  }
  function vacChip(r) {
    const set = HD.vacuum && HD.vacuum.configured(); const plug = HD.config.devices.vacuumPower;
    if ((!set && !plug) || r !== vacRoom()) return '';
    let text; let cls = ''; let tip = 'Robot vacuum';
    if (set) {
      const v = HD.vacuum.info();
      const at = v.current ? (HD.vacuum.rooms().find((x) => x.id === v.current) || {}).name : null;
      text = { cleaning: at ? `cleaning ${at}` : 'cleaning', returning: 'returning', docked: 'docked', paused: 'paused', idle: 'idle', error: 'needs attention' }[v.state] || (v.available ? String(v.state) : 'offline');
      cls = v.state === 'error' ? 'warn' : v.state === 'cleaning' ? 'on' : '';
      if (v.battery != null) tip += ` · battery ${Math.round(v.battery)}%`;
    } else { const w = S().num(plug); text = w == null ? 'offline' : w > 5 ? 'charging' : 'docked'; }
    return `<a class="chip status vac-chip ${cls}" href="#rooms" data-plan-goto="vac" title="${esc(tip)}">${icon('vacuum')}Vacuum · ${esc(text)}</a>`;
  }

  // ── Shortcuts (config.shortcuts) ──
  // { name, icon, confirm?, room?, and one of:
  //   toggle: entity          — flip it (input_boolean, switch, …); shows on/off
  //   press: button entity    — press it
  //   service: 'domain.svc', entities: [ids] | 'lights' — call a service on those
  //     ('lights' = every room light in config.floors) }
  // Drawn as small buttons in the house: on their `room`'s tile, else a `press` one goes with
  // the PC (the room with `pc`; its wake and shutdown are that room's power button already,
  // so those two are left out), and the rest are for the whole house, at the foot of the roof:
  // toggles on the right, the others on the left.
  // Every light the dashboard knows: room tiles (light / extraLights) and the floor plan's rooms
  const roomLights = () => [...new Set([
    ...HD.config.floors.flatMap((f) => f.rooms.flatMap((r) => [r.light, ...(r.extraLights || []).map((l) => l.id)])),
    ...(HD.config.floorplan ? HD.config.floorplan.floors.flatMap((f) => f.rooms.flatMap((r) => r.lights || [])) : []),
  ].filter(Boolean))];
  function shortcutTargets(sc) { return sc.entities === 'lights' ? roomLights() : [].concat(sc.entities || []); }
  function shortcutPlace(sc) {
    const all = HD.config.floors.flatMap((f) => f.rooms);
    if (sc.room && all.some((r) => r.name === sc.room)) return sc.room;
    const r = sc.press && all.find((x) => x.pc);
    if (!r) return 'house';
    return [r.pc.wake, r.pc.shutdown].includes(sc.press) ? null : r.name;
  }
  function shortcutBtn(sc, i, big) {
    let sub = ''; let on = false; let ok = true;
    if (sc.toggle || sc.press) ok = !!S().get(sc.toggle || sc.press) && S().state(sc.toggle || sc.press) !== 'unavailable';
    if (sc.toggle) { on = ok && S().state(sc.toggle) === 'on'; sub = ok ? (on ? 'on' : 'off') : 'unavailable'; }
    else if (sc.press) sub = ok ? '' : 'unavailable';
    else if (sc.entities === 'lights') { const lit = shortcutTargets(sc).filter((id) => S().state(id) === 'on').length; sub = lit ? `${lit} on` : 'all off'; }
    const TONES = { snow: 'var(--cool)', flame: 'var(--warm)', lightsoff: 'var(--s-solar)', bulb: 'var(--s-solar)' };
    const tone = sc.tone || (sc.danger ? 'var(--critical)' : TONES[sc.icon] || 'var(--accent)');
    const tip = `${sc.name}${sub ? `: ${sub}` : ''}`;
    return `<button class="chip appliance ${big ? 'house-btn' : 'icon-only'} short-btn ${on ? 'on' : ''}" style="--tone:${tone}" data-shortcut="${i}" ${ok ? '' : 'disabled'} ${sc.toggle ? `aria-pressed="${on}"` : ''} aria-label="${esc(tip)}" title="${esc(tip)}">${icon(sc.icon || 'power')}${big ? `<span>${esc(sc.name)}<small>${esc(sub)}</small></span>` : ''}</button>`;
  }
  const shortcutsAt = (where, pick = () => true) => (HD.config.shortcuts || []).map((sc, i) => (shortcutPlace(sc) === where && pick(sc) ? shortcutBtn(sc, i, where === 'house') : '')).join('');
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-shortcut]'); if (!b) return;
    const sc = (HD.config.shortcuts || [])[+b.dataset.shortcut]; if (!sc) return;
    if (sc.confirm && !window.confirm(sc.confirm)) return;
    let p;
    if (sc.toggle) p = HD.ha.toggle(sc.toggle);
    else if (sc.press) p = HD.ha.callService('button', 'press', { entity_id: sc.press });
    else if (sc.service) { const [d, svc] = sc.service.split('.'); p = HD.ha.callService(d, svc, { entity_id: shortcutTargets(sc) }); }
    if (!p) return;
    b.disabled = true;
    p.then(() => HD.app.toast(`${sc.name}: done`)).catch((e) => HD.app.toast(`${sc.name} didn't work: ${e.message}`)).finally(() => { b.disabled = false; });
  });

  // Upcoming E.ON Next smart-charging slots (config.tariffLive.schedule). The whole house
  // gets the cheap rate during a slot. "Extra" marks a slot outside the fixed cheap window.
  function slotsBlock(ts) {
    const list = HD.tariff.upcoming ? HD.tariff.upcoming(ts) : null;
    if (!list) return '';
    const clock = (t) => HD.u.fmt(t, { hour: '2-digit', minute: '2-digit' });
    const dayKey = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const today = dayKey(ts);
    const dayLabel = (t) => {
      const k = dayKey(t);
      if (k === today) return new Date(t).getHours() >= 18 ? 'Tonight' : 'Today';
      const tmr = new Date(today); tmr.setDate(tmr.getDate() + 1);
      if (k === tmr.getTime()) return 'Tomorrow';
      return HD.u.fmt(t, { weekday: 'short' });
    };
    const rate = HD.tariff.slotRate();
    const now = list.find((s) => ts >= s.start && ts < s.end);
    const rows = list.slice(0, 4).map((s) => {
      const active = s === now;
      const mins = Math.round((s.end - s.start) / 60e3); const h = Math.floor(mins / 60); const m = mins % 60;
      const bits = [h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`];
      if (s.kwh != null && s.kwh > 0) bits.push(kwh(s.kwh));
      return `<li class="${active ? 'on' : ''}">
          <span class="slot-day">${active ? 'Now' : esc(dayLabel(s.start))}</span>
          <b>${active ? `until ${clock(s.end)}` : `${clock(s.start)}–${clock(s.end)}`}</b>
          ${s.extra ? '<i class="slot-extra" title="Outside the normal cheap window">Extra</i>' : ''}
          <small>${bits.join(' · ')}</small>
        </li>`;
    }).join('');
    const title = 'Planned by E.ON Next for the car. The whole house gets the cheap rate during a slot.';
    return `
      <section class="now-block slots" title="${esc(title)}">
        <h2>${openHead('Cheap charging slots', 'car')}${rate != null ? ` <span class="slot-rate">${pence(rate)}</span>` : ''}</h2>
        ${rows ? `<ul class="slot-list">${rows}</ul>` : '<p class="slot-none">No slots planned</p>'}
      </section>`;
  }

  // Heat pump efficiency from the Energy Tracker add-on (right column, above the front door)
  function copBlock() {
    const c = HD.tracker && HD.tracker.cop; if (!c) return '';
    const f = (v) => (v == null ? '–' : v.toFixed(2));
    const heat = c.todayHeat != null && c.todayKwh != null
      ? `<p class="cop-heat">${esc(String(c.todayHeat))} kWh of heat from ${esc(String(c.todayKwh))} kWh of electricity</p>` : '';
    // No live "Now" COP (removed Dec 2026): it jumps about all day and distracts.
    const hp = HD.config.heatPump || {};
    // Expected COP from Home Assistant: what a typical heat pump would manage at the same flow
    // and outdoor temperatures (a yardstick for the measured figures). Left out if missing.
    const ids = {
      today: hp.copToday || 'sensor.heat_pump_cop_today',
      yesterday: hp.copYesterday || 'sensor.heat_pump_cop_yesterday',
      month: hp.copMonth || 'sensor.heat_pump_cop_this_month',
    };
    const expAttr = (id, attr) => { const v = parseFloat(S().attr(id, attr)); return Number.isFinite(v) ? v : null; };
    const exp = {
      today: expAttr(ids.today, 'expected'),
      heating: expAttr(ids.today, 'expected_heating'),
      hotWater: expAttr(ids.today, 'expected_hot_water'),
      yesterday: expAttr(ids.yesterday, 'expected'),
      month: expAttr(ids.month, 'expected'),
    };
    // No "up to" range figure (removed Dec 2026 at Nan's request), even if HA provides "high".
    const ex = (v) => (v == null ? '' : `<small class="cop-exp">expected ${v.toFixed(1)}</small>`);
    // When the figures were fetched: shows at a glance if they've gone stale
    const at = HD.tracker.loadedAt;
    const upd = at && S().mode !== 'demo' ? `<p class="cop-upd">Updated ${esc(HD.u.time(new Date(at)))}</p>` : '';
    const since = c.meteredFrom ? HD.u.fmt(new Date(`${c.meteredFrom}T00:00`), { day: 'numeric', month: 'short' }) : '';
    const title = c.metered
      ? `Heat out ÷ electricity in, from the Energy Tracker: measured with the heat meter since ${since}, modelled before it (calibrated by the meter)`
      : 'Estimated by the Energy Tracker (no heat meter): heat out ÷ electricity in';
    const expNote = Object.values(exp).some((v) => v != null)
      ? '. "Expected" is what a typical heat pump would manage at the same water and outdoor temperatures: a yardstick, not a measurement' : '';
    return `
      <section class="now-block cop" title="${esc(title + expNote)}">
        <h2>${openHead('Heat pump COP', 'energy', 'heatpump')}</h2>
        <div class="cop-main">
          <div><span>Heating</span><b>${f(c.heating)}</b>${ex(exp.heating)}</div>
          <div><span>Hot water</span><b>${f(c.hotWater)}</b>${ex(exp.hotWater)}</div>
        </div>
        ${heat}
        <dl class="cop-facts">
          <div><dt>Today</dt><dd>${f(c.today)}${ex(exp.today)}</dd></div>
          <div><dt>Yesterday</dt><dd>${f(c.yesterday)}${ex(exp.yesterday)}</dd></div>
          <div><dt>This month</dt><dd>${f(c.month)}${ex(exp.month)}</dd></div>
          ${breakeven() ? '' : `<div><dt>Design</dt><dd>${f(c.design)}</dd></div>`}
        </dl>
        ${copBar(c)}
        ${upd}
      </section>`;
  }

  // COP at which the heat pump costs the same per kWh of heat as a gas boiler:
  // electricity price × boiler efficiency ÷ gas price. Needs heatPump.gas = { rate, efficiency }.
  function breakeven() {
    const g = HD.config.heatPump && HD.config.heatPump.gas;
    if (!g || !(g.rate > 0)) return null;
    const eff = g.efficiency > 0 ? g.efficiency : 0.9;
    const now = HD.u.now();
    const t = HD.tariff.tariffAt(now);
    if (!t || !(t.peak > 0)) return null;
    const be = (rate) => (rate * eff) / g.rate;
    // What electricity actually cost today: today's import cost ÷ kWh (the same figures as the
    // cheap/peak import bar). Before anything has been bought today, assume the cheap rate.
    const d = HD.data && HD.data.today;
    const bought = d && d.importKwh > 0.05 && d.importCost > 0;
    const avg = bought ? d.importCost / d.importKwh : (t.offPeak > 0 ? t.offPeak : t.peak);
    const cheapPct = bought ? Math.round((d.offPeakKwh / d.importKwh) * 100) : null;
    return { at: be(avg), avg, cheapPct, day: be(t.peak), night: be(t.offPeak > 0 ? t.offPeak : t.peak), t, gas: g.rate, eff };
  }

  // Bar from 0 up: red below the cheap-rate breakeven (loses to gas even on cheap electricity),
  // amber up to the day-rate breakeven (beats gas only on the cheap rate), green above it (beats
  // gas at any time). Today and this month are marked on it; today's actual breakeven is in the tooltip.
  function copBar(c) {
    const b = breakeven(); if (!b) return '';
    const marks = [['Today', c.today, 'today'], ['Month', c.month, 'month']].filter((m) => m[1] != null && isFinite(m[1]));
    const max = Math.max(5, Math.ceil(Math.max(b.day, b.night, ...marks.map((m) => m[1])) + 0.5));
    const pc = (v) => `${Math.max(0, Math.min(100, (v / max) * 100)).toFixed(1)}%`;
    const why = b.cheapPct != null
      ? `today’s import averaged ${pence(b.avg)} (${b.cheapPct}% at the cheap rate)`
      : `nothing bought yet today, so the cheap rate (${pence(b.avg)})`;
    const label = `Red below ${b.night.toFixed(2)} (gas is cheaper even on the cheap rate, ${pence(b.t.offPeak)}), amber up to ${b.day.toFixed(2)} (beats gas only on the cheap rate), green above (beats gas on the day rate too, ${pence(b.t.peak)}). Today’s breakeven ${b.at.toFixed(2)}: ${why}.`
      + ` Gas ${pence(b.gas)} at ${Math.round(b.eff * 100)}% boiler efficiency.`
      + marks.map((m) => ` ${m[0] === 'Month' ? 'This month' : m[0]} ${m[1].toFixed(2)}.`).join('');
    const edge = (v) => (v / max > 0.85 ? ' end' : v / max < 0.15 ? ' start' : '');
    const ticks = marks.map((m) => `<span class="cop-mark ${m[2]}${edge(m[1])}" style="left:${pc(m[1])}"><b>${esc(m[0])} ${m[1].toFixed(2)}</b></span>`).join('');
    return `
        <div class="cop-gas" title="${esc(label)}">
          <div class="cop-bar" role="img" aria-label="${esc(label)}">
            <i class="lose" style="width:${pc(b.night)}"></i><i class="mixed" style="width:calc(${pc(b.day)} - ${pc(b.night)})"></i><i class="win"></i>
            <span class="cop-line" style="left:${pc(b.night)}"></span>
            <span class="cop-line" style="left:${pc(b.day)}"></span>
            ${ticks}
          </div>
        </div>`;
  }

  // Yesterday's net cost under today's
  function yesterdayHtml() {
    const y = HD.data.yesterday; if (!y) return '';
    const inc = HD.tracker && HD.tracker.incomeYesterday;
    if (!inc || !(inc.gbp > 0)) return `<p class="net yesterday">Yesterday <strong>${gbp(y.net)}</strong></p>`;
    // With extra income (Axle etc.): yesterday's net cost after it — a cost is positive, and
    // income that outweighed the costs shows as a negative figure. Breakdown on hover.
    const net = y.net - inc.gbp;
    const tip = [
      `Extra income: ${gbp(inc.gbp)} (${inc.entries} ${inc.entries === 1 ? 'entry' : 'entries'}${inc.estimated ? ', partly the Energy Tracker’s estimate' : ''})`,
      `Net cost before income: ${gbp(y.net)} (bought ${gbp(y.importCost)}, sold ${gbp(y.exportCredit)}, standing charge ${gbp(y.standing)})`,
      `Net cost after income: ${gbp(net)}${net < 0 ? ' (income outweighed the costs)' : ''}`,
      inc.pending ? `${inc.pending === 1 ? 'An event is' : `${inc.pending} events are`} still to be measured` : '',
    ].filter(Boolean).join('\n');
    return `<p class="net yesterday">Yesterday <strong class="net-tip" title="${esc(tip)}" tabindex="0">${gbp(net)}</strong></p>`;
  }

  // Today's import split by rate, as a bar: cheap-rate share, then the rest
  function importBar(d, t) {
    if (!d || !d.importKwh) return '';
    const cheap = Math.round((d.offPeakKwh / d.importKwh) * 100);
    const label = `${cheap}% of today’s import at the ${pence(t.offPeak)} rate, ${100 - cheap}% at ${pence(t.peak)}`;
    return `<div class="import-split">
        <div class="import-bar" role="meter" aria-label="${esc(label)}" title="${esc(label)}" aria-valuenow="${cheap}" aria-valuemin="0" aria-valuemax="100"><i class="cheap" style="width:${cheap}%"></i><i class="peak" style="width:${100 - cheap}%"></i></div>
        <p class="import-key"><span><i class="cheap"></i>Cheap ${pence(t.offPeak)} · ${cheap}%</span><span><i class="peak"></i>Peak ${pence(t.peak)} · ${100 - cheap}%</span></p>
      </div>`;
  }

  // Today's net cost, less any extra income the Energy Tracker has recorded for today (Axle
  // events and the like). The dashboard's own live net is used so it matches Bought / Sold.
  // True when today has earned more than it cost (green), after any extra income
  function netGood(d) {
    const inc = HD.tracker && HD.tracker.income;
    return inc && inc.gbp > 0 ? inc.gbp - d.net >= 0 : d.net <= 0;
  }
  function netHtml(d) {
    const inc = HD.tracker && HD.tracker.income;
    const standing = `incl. ${gbp(d.standing)} standing charge`;
    if (!inc || (!(inc.gbp > 0) && !inc.pending)) return `Net cost today <strong>${gbp(d.net)}</strong> ${standing}`;
    const pending = inc.pending ? ` · ${inc.pending === 1 ? 'an event' : `${inc.pending} events`} still to be measured` : '';
    if (!(inc.gbp > 0)) return `Net cost today <strong>${gbp(d.net)}</strong> ${standing}${pending}`;
    // Shown as income (positive = earned more than the day cost); the breakdown is on hover
    const net = inc.gbp - d.net;
    const tip = [
      `Extra income: ${gbp(inc.gbp)} (${inc.entries} ${inc.entries === 1 ? 'entry' : 'entries'}${inc.estimated ? ', partly the Energy Tracker’s estimate' : ''})`,
      `Net cost before income: ${gbp(d.net)} (bought ${gbp(d.importCost)}, sold ${gbp(d.exportCredit)}, standing charge ${gbp(d.standing)})`,
      `Net income: ${gbp(net)}${net < 0 ? ' (still a cost overall)' : ''}`,
      inc.pending ? `${inc.pending === 1 ? 'An event is' : `${inc.pending} events are`} still to be measured` : '',
    ].filter(Boolean).join('\n');
    return `Net income today <strong class="net-tip" title="${esc(tip)}" tabindex="0">${gbp(net)}</strong>`;
  }

  // The battery card, to be read at a glance: charge and power, a bar, and one short verdict.
  // While it supplies the house the bar's solid part is what will be left at the next cheap
  // spell, at the power used now, and the moving part what goes before then; all amber when it
  // won't last. The full sentences are in the tooltip, which covers the card.
  function batteryHtml(now, e) {
    const soc = S().num(e.soc); const bat = S().num(e.batteryPower) || 0; const cap = S().num(e.capacity) || 27.12;
    const emsRaw = e.emsMode ? S().state(e.emsMode) : null;
    const mode = emsRaw && !['unavailable', 'unknown'].includes(emsRaw) ? HD.u.emsLabel(emsRaw) : '';
    const out = bat < -0.05; const into = bat > 0.05; const full = soc != null && soc >= 99.5;
    const rate = out ? HD.data.batteryOut() ?? -bat : bat;
    const kWh = soc == null ? null : (soc / 100) * cap;
    const at = (hours) => HD.u.time(now + hours * 3600e3);
    let cls = ''; let ic = 'clock'; let say = 'Idle'; let side = ''; let keep = soc ?? 0; const tip = [];
    if (soc == null) say = 'No reading';
    else if (out && soc <= 0) { cls = 'short'; ic = 'alert'; say = 'Empty'; } else if (out) {
      const hours = kWh / -bat; const cheap = HD.tariff.nextOffPeak(now);
      const until = cheap == null ? null : (cheap - now) / 3600e3;
      tip.push(`Empty in about ${dur(hours * 60)} at this rate`);
      if (until != null && hours >= until) {
        keep = soc * (1 - until / hours); cls = 'ok'; ic = 'check';
        say = `Lasts to ${HD.u.time(cheap)}`; side = `${Math.round(keep)}% left`;
        tip.push(`That lasts until off-peak at ${HD.u.time(cheap)}, with about ${Math.round(keep)}% left`);
      } else {
        keep = 0; say = hours < 24 ? `Empty at ${at(hours)}` : 'Over a day left';
        if (until != null) { cls = 'short'; ic = 'alert'; side = `Off-peak ${HD.u.time(cheap)}`; tip.push(`That's before off-peak at ${HD.u.time(cheap)}`); }
      }
    } else if (full) { cls = 'ok'; ic = 'check'; say = 'Full'; } else if (into) {
      const hours = (((100 - soc) / 100) * cap) / bat;
      cls = 'ok'; ic = 'bolt'; say = hours < 24 ? `Full at ${at(hours)}` : 'Over a day to full';
      tip.push(`Full in about ${dur(hours * 60)} at this rate`);
    }
    if (kWh != null) tip.unshift(`${kWh.toFixed(1)} of ${cap.toFixed(1)} kWh stored${out ? `, discharging at ${kw(rate)}` : into ? `, charging at ${kw(rate)}` : ''}`);
    if (mode) tip.push(`Mode: ${mode}`);
    return `<section class="now-block battery ${out ? 'out' : into ? 'in' : ''} ${cls}">
        <h2>${openHead('Battery', 'energy', 'chart-soc', tip.join('\n'))}${mode ? `<small class="bat-mode">${esc(mode)}</small>` : ''}</h2>
        <div class="bat-top">
          <p class="big">${pct(soc)}</p>
          <p class="bat-rate" aria-label="${out ? 'Discharging at' : into ? 'Charging at' : 'Idle'}${out || into ? ` ${kw(rate)}` : ''}">${out || into ? `${icon('chevron-right')}${kw(rate)}` : ''}</p>
          <p class="bat-kwh">${kWh == null ? '' : `${kWh.toFixed(1)} kWh`}</p>
        </div>
        <div class="bat-bar" role="meter" aria-label="Battery charge" aria-valuenow="${Math.round(soc ?? 0)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${(soc ?? 0).toFixed(1)}%"></i><b style="width:${Math.min(keep, soc ?? 0).toFixed(1)}%"></b></div>
        <p class="bat-say">${icon(ic)}<strong>${say}</strong><span>${side}</span></p>
      </section>`;
  }

  function nowHtml() {
    const e = HD.config.energy;
    const now = HD.u.now();
    const t = HD.tariff.tariffAt(now);

    const pvT = S().num(e.pvToday); const loadT = S().num(e.loadToday);
    const imp = S().num(e.importToday); const exp = S().num(e.exportToday);
    const d = HD.data.today;

    const alerts = [];
    const bad = e.alarms.filter((id) => S().available(id) && S().state(id) !== 'No Problem');
    bad.forEach((id) => alerts.push(['alert', `${S().attr(id, 'friendly_name')}: ${S().state(id)}`, 'critical']));
    const v = HD.config.vpp;
    if (S().state(v.inProgress) === 'on') alerts.push(['gauge', `Axle VPP event running until ${HD.u.time(S().state(v.end))}`, 'warning']);
    else if (S().state(v.later) === 'on') alerts.push(['gauge', `Axle VPP event later today, ${HD.u.time(S().state(v.start))}`, 'info']);
    else if (S().state(v.tomorrow) === 'on') alerts.push(['gauge', 'Axle VPP event tomorrow', 'info']);
    const lastBackup = S().state(HD.config.devices.backupLast);
    if (lastBackup && Date.now() - Date.parse(lastBackup) > 8 * 864e5) alerts.push(['alert', `No HA backup since ${ago(lastBackup)}`, 'warning']);
    if (S().state(HD.config.heatPump.legionella) === 'on') alerts.push(['flame', 'Legionella cycle running', 'info']);
    alerts.push(...HD.heatpump.pressureAlerts());
    if (HD.battery) alerts.push(...HD.battery.alerts());
    if (HD.pvcheck) alerts.push(...HD.pvcheck.alerts());
    if (HD.tracker) alerts.push(...HD.tracker.driftAlerts());
    if (HD.doorbell) alerts.push(...HD.doorbell.alerts());
    if (HD.dishwasher) alerts.push(...HD.dishwasher.alerts());
    if (HD.vacuum && HD.vacuum.alerts) alerts.push(...HD.vacuum.alerts());
    if (HD.damp && HD.damp.enabled()) alerts.push(...HD.damp.alerts());
    if (HD.garage) alerts.push(...HD.garage.alerts());
    if (HD.washer) alerts.push(...HD.washer.alerts());
    if (HD.dryer) alerts.push(...HD.dryer.alerts());
    if (HD.health) alerts.push(...HD.health.alerts());
    // Battery-powered sensors running low
    (HD.config.devices.sensorBatteries || []).forEach((id) => {
      const v = S().num(id);
      if (v != null && v < 15) alerts.push(['alert', `${S().attr(id, 'friendly_name') || id} is at ${Math.round(v)}%`, 'warning']);
    });

    // Two groups: the two columns beside the house on a wide screen (the first is the one next to
    // it). Elsewhere the groups aren't there, and CSS `order` puts attention first and COP last.
    return `<div class="now-col">
      ${batteryHtml(now, e)}
      <section class="now-block today">
        <h2>${openHead('Today so far', 'energy', 'power')}</h2>
        <dl>
          <div class="k-solar"><dt>Solar</dt><dd>${kwh(pvT)}</dd></div>
          <div class="k-load"><dt>House used</dt><dd>${kwh(loadT)}</dd></div>
          <div class="k-import"><dt>Bought</dt><dd>${kwh(imp)}${d ? `<small>${gbp(d.importCost)}</small>` : ''}</dd></div>
          <div class="k-export"><dt>Sold</dt><dd>${kwh(exp)}${d ? `<small>${gbp(d.exportCredit)}</small>` : ''}</dd></div>
        </dl>
        <p class="net ${d && netGood(d) ? 'good' : ''}">${d ? netHtml(d) : 'Working out today’s cost…'}</p>
        ${yesterdayHtml()}
        ${importBar(d, t)}
      </section>
      ${slotsBlock(now)}
      </div><div class="now-col">
      ${alerts.length ? `<section class="now-block alerts">
        <h2>Attention <span class="count">${alerts.length}</span></h2>
        <ul>${alerts.map(([ic, txt, lvl]) => `<li class="${lvl}">${icon(ic)}${esc(txt)}</li>`).join('')}</ul>
      </section>` : ''}
      ${copBlock()}</div>`;
  }

  HD.views.home = {
    title: 'Home',
    mount(root) {
      root.innerHTML = '<div id="greeting"></div><div class="home-grid"><div class="home-main"><div class="house-wrap"><div id="sky-host" aria-hidden="false"></div><div id="house"></div></div></div><aside id="now" class="now"></aside></div>';
      if (HD.sky) HD.sky.reset();
      this.update();
    },
    update() {
      const house = document.getElementById('house'); const now = document.getElementById('now');
      if (!house) return;
      if (HD.washer) HD.washer.maybeLoad();
      if (HD.dryer) HD.dryer.maybeLoad();
      if (HD.solar) HD.solar.load().then((fetched) => { if (fetched) HD.app.refresh(); });
      if (HD.u.patchHTML(house, houseHtml())) HD.u.keepMoving(house);
      if (HD.sky) HD.sky.place(document.getElementById('sky-host'), house);
      HD.u.patchHTML(now, nowHtml());
      if (HD.doorbell) HD.doorbell.draw();   // its window, if open
      HD.u.setHTML(document.getElementById('greeting'), greetingHtml());
    },
  };
})();
