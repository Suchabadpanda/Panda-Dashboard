/*
 * Tumble dryer (Hisense / Gorenje / ASKO and others through the ConnectLife integration,
 * github.com/oyvindwe/connectlife-ha):
 *  - a card on Devices: what it's doing, the phase, time left and finish time, the selected
 *    programme's length and energy, energy used today, the last dry and dries this week, the
 *    checks (water tank, lint filter, door, error code), start / pause / resume / stop, and its
 *    settings while it isn't drying (programme, drying level, dryness, anti-crease, child lock…)
 *  - a chip on its room in the Home house drawing (links to Devices)
 *  - Attention items on Home: water tank full, clean the filter, an error, and "finished:
 *    ready to unload" for a while after a dry
 *
 * config.dryer = {
 *   name, room,               // room: the Home room whose tile shows the chip
 *   status,                   // sensor.<p>_machine_status (off / standby / running / paused / alarm)
 *   plug,                     // optional: the smart plug it's on { switch, power, today, month }
 *   doneAlertHours,           // how long "finished: ready to unload" stays on Home (default 2; 0 = never)
 *   filterAlert,              // false: don't put "clean the filter" on Home (still shown on the card)
 * }
 * Everything else is found from the status id (<p> = the part before _machine_status):
 * sensor.<p>_current_program_phase, _remaining_time_of_selected_program, _selected_program_total_time,
 * _program_energy_estimate (Wh), _electricity_consumption, _daily_energy, _error_code;
 * binary_sensor.<p>_door, _waterbox_full, _clean_filter; select.<p>_selected_program,
 * _drying_level, _dry_time; switch.<p>_anti_crease, _natural_dry, _child_lock, _drum_light, _mute;
 * button.<p>_start, _pause, _stop. Set any of them in config.dryer if yours are named differently.
 */
window.HD = window.HD || {};

(function () {
  const { esc, icon } = HD.u;
  const S = () => HD.store;
  const raw = () => HD.config.dryer;
  const enabled = () => !!(raw() && raw().status);
  const nowTs = HD.u.now;

  function cfg() {
    const c = raw();
    const m = String(c.status).match(/^sensor\.(.+?)_machine_status$/); const p = m ? m[1] : 'tumble_dryer';
    return {
      name: 'Tumble dryer', doneAlertHours: 2, filterAlert: true,
      phase: `sensor.${p}_current_program_phase`, remaining: `sensor.${p}_remaining_time_of_selected_program`,
      total: `sensor.${p}_selected_program_total_time`, estimate: `sensor.${p}_program_energy_estimate`,
      consumption: `sensor.${p}_electricity_consumption`, today: `sensor.${p}_daily_energy`, error: `sensor.${p}_error_code`,
      door: `binary_sensor.${p}_door`, waterbox: `binary_sensor.${p}_waterbox_full`, filter: `binary_sensor.${p}_clean_filter`,
      program: `select.${p}_selected_program`, level: `select.${p}_drying_level`, dryTime: `select.${p}_dry_time`,
      antiCrease: `switch.${p}_anti_crease`, naturalDry: `switch.${p}_natural_dry`, childLock: `switch.${p}_child_lock`,
      drumLight: `switch.${p}_drum_light`, mute: `switch.${p}_mute`,
      buttons: { start: `button.${p}_start`, pause: `button.${p}_pause`, stop: `button.${p}_stop` },
      ...c,
    };
  }
  const extraIds = () => {
    if (!enabled()) return [];
    const c = cfg(); const b = c.buttons || {}; const pl = c.plug || {};
    return [c.phase, c.remaining, c.total, c.estimate, c.consumption, c.today, c.error, c.door, c.waterbox, c.filter,
      c.program, c.level, c.dryTime, c.antiCrease, c.naturalDry, c.childLock, c.drumLight, c.mute,
      b.start, b.pause, b.stop, pl.switch, pl.power, pl.today, pl.month].filter(Boolean);
  };

  const PHASE = { idle: '', delay_start_waiting: 'Waiting to start', running: 'Drying', anti_crease: 'Anti-crease', finished: 'Finished' };
  const PROG = { quick_30: 'Quick 30', allergy_care: 'Allergy care', baby_care: 'Baby care', time: 'Timed', down: 'Down', eco: 'Eco' };
  const DRYNESS = { wardrobe: 'Cupboard dry', 'pre-ironing': 'Iron dry', extra_dry: 'Extra dry' };
  const nice = (map) => (v) => map[v] || HD.u.cap(String(v).replace(/[_-]/g, ' '));
  const progName = nice(PROG); const drynessName = nice(DRYNESS); const levelName = nice({});

  const avail = (id) => !!id && S().available(id);
  // A button's state is the time it was last pressed, so 'unknown' (never pressed) still means it's there
  const btnOk = (id) => !!id && S().get(id) && S().state(id) !== 'unavailable';
  const on = (id) => avail(id) && S().state(id) === 'on';
  const online = () => avail(cfg().status) && st() !== 'off';
  const st = () => String(S().state(cfg().status) || '').toLowerCase();
  const ph = () => String(S().state(cfg().phase) || '').toLowerCase();
  const running = () => online() && st() === 'running';
  const paused = () => online() && st() === 'paused';
  const busy = () => running() || paused();
  const phase = () => (avail(cfg().phase) ? PHASE[ph()] ?? HD.u.cap(ph().replace(/_/g, ' ')) : '');
  const minsLeft = () => (busy() || ph() === 'delay_start_waiting' ? S().num(cfg().remaining) : null);
  const finishText = () => { const m = minsLeft(); return m != null && m > 0 ? HD.u.time(nowTs() + m * 60e3) : ''; };
  const errorCode = () => { const v = avail(cfg().error) ? String(S().state(cfg().error)) : 'none'; return v && v !== 'none' && v !== 'unknown' ? v : null; };
  const hm = (min) => (min == null ? '–' : min >= 60 ? `${Math.floor(min / 60)} h ${Math.round(min % 60)} min` : `${Math.round(min)} min`);
  const plugOff = () => { const p = cfg().plug; return !!(p && p.switch && avail(p.switch) && S().state(p.switch) === 'off'); };

  // ── Last dry and this week's dries, from the machine status history ──
  let hist = null; let histAt = 0; let loading = false; let seenState = null;
  async function loadHist() {
    if (!enabled() || loading) return;
    if (S().mode === 'demo') { hist = HD.demo.dryerHistory || null; return; }
    if (S().mode !== 'live') return;
    loading = true; histAt = Date.now();
    try {
      const id = cfg().status;
      const res = await HD.ha.callWS({ type: 'history/history_during_period', start_time: new Date(Date.now() - 14 * 864e5).toISOString(),
        entity_ids: [id], minimal_response: true, no_attributes: true, significant_changes_only: false });
      const rows = ((res && res[id]) || []).map((r) => ({ s: r.s ?? r.state, t: r.lu != null ? r.lu * 1000 : Date.parse(r.last_updated || r.last_changed) }));
      // A dry = from the first "running" after anything else to the next state that's neither running nor paused.
      // "unavailable" in the middle (a Wi-Fi blip) doesn't end it.
      const runs = []; let start = null;
      rows.forEach((r) => {
        const act = r.s === 'running' || r.s === 'paused';
        if (act && start == null) start = r.t;
        else if (!act && start != null && r.s !== 'unavailable' && r.s !== 'unknown') { runs.push({ start, end: r.t }); start = null; }
      });
      if (start != null) runs.push({ start, end: null });
      hist = runs.filter((x) => !x.end || x.end - x.start > 3 * 60e3);   // ignore a start that was stopped at once
    } catch (e) { console.warn('Tumble dryer history unavailable', e); } finally { loading = false; HD.store.emit(null); }
  }
  function maybeLoad() {
    if (!enabled()) return;
    const s = S().state(cfg().status);
    if (s !== seenState) { const first = seenState === null; seenState = s; if (!first || !hist) setTimeout(loadHist, first ? 0 : 5000); return; }
    if (Date.now() - histAt > 30 * 60e3) loadHist();
  }
  const last = () => (hist || []).filter((x) => x.end).slice(-1)[0] || null;
  function week() {
    const from = nowTs() - 7 * 864e5;
    const list = (hist || []).filter((x) => x.end && x.end > from);
    return { n: list.length, ms: list.reduce((a, x) => a + (x.end - x.start), 0) };
  }
  function lastText() {
    const l = last(); if (!l) return '';
    const d = new Date(l.start); const today = new Date(nowTs()); today.setHours(0, 0, 0, 0);
    const day = d >= today ? 'Today' : d >= today - 864e5 ? 'Yesterday' : HD.u.fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
    return `${day} ${HD.u.time(l.start)}–${HD.u.time(l.end)} (${hm((l.end - l.start) / 60e3)})`;
  }

  // Finished (on the machine, or within doneAlertHours of the last dry) and nothing since
  const justFinished = () => {
    if (busy()) return false;
    if (online() && (ph() === 'finished' || ph() === 'anti_crease')) return true;
    const h = Number(cfg().doneAlertHours) || 0; const l = last();
    return !!(h && l && nowTs() - l.end < h * 3600e3 && !on(cfg().door));
  };

  function summary() {
    if (plugOff()) return 'Plug switched off';
    if (!avail(cfg().status)) return 'Offline';
    if (errorCode()) return `Error ${errorCode().replace(/^error_/, '')}`;
    if (st() === 'alarm') return 'Needs attention';
    if (running()) return `${phase() || 'Drying'}${finishText() ? ` · until ${finishText()}` : ''}`;
    if (paused()) return 'Paused';
    if (ph() === 'delay_start_waiting') return `Waiting to start${finishText() ? ` · done by ${finishText()}` : ''}`;
    if (ph() === 'anti_crease') return 'Finished · anti-crease tumbling';
    if (ph() === 'finished') return 'Finished';
    if (!online()) return justFinished() && last() ? `Finished at ${HD.u.time(last().end)}` : 'Switched off';
    return 'Ready';
  }

  // The checks: [icon, text, level, short]. Shown on the card; most go to Attention as well.
  function checks() {
    const c = cfg(); const out = [];
    if (errorCode()) out.push(['alert', `${c.name}: error ${errorCode().replace(/^error_/, '')}. Check the display and the manual`, 'critical', 'error']);
    else if (online() && st() === 'alarm') out.push(['alert', `${c.name} needs attention. Check its display`, 'warning', 'alarm']);
    if (on(c.waterbox)) out.push(['drop', `${c.name}: empty the water tank${busy() ? '. It stops drying when full' : ''}`, 'warning', 'water']);
    if (on(c.filter)) out.push(['fan', `${c.name}: clean the lint filter`, c.filterAlert === false ? 'card' : 'info', 'filter']);
    return out;
  }

  function chip(roomName) {
    if (!enabled() || (cfg().room && cfg().room !== roomName)) return '';
    const warn = checks().length > 0;
    const short = !avail(cfg().status) || plugOff() ? 'off'
      : running() ? `${minsLeft() != null ? `${Math.round(minsLeft())} min left` : 'drying'}${finishText() ? ` · ${finishText()}` : ''}`
      : paused() ? 'paused' : justFinished() ? (online() || !last() ? 'finished' : `done ${HD.u.time(last().end)}`)
      : warn ? checks()[0][3] === 'water' ? 'empty tank' : checks()[0][3] === 'filter' ? 'clean filter' : 'check it' : 'ready';
    const cls = running() ? 'on' : justFinished() || paused() || warn ? 'warn' : '';
    return `<a class="chip status dryer-chip ${cls}" href="#devices" title="${esc(summary())}">${icon('dryer')}${esc(cfg().name === 'Tumble dryer' ? 'Dryer' : cfg().name)} · ${esc(short)}</a>`;
  }

  // ── Settings (while it's on and not mid-dry) ──
  function settingsHtml(canSet) {
    const c = cfg(); const rows = []; const dis = canSet ? '' : 'disabled';
    const pick = (id, label, name) => {
      if (!avail(id)) return;
      const cur = S().state(id); const opts = S().attr(id, 'options') || [];
      if (!opts.length) return;
      rows.push(`<p class="dw-label">${label}</p><div class="dw-pick" role="radiogroup" aria-label="${label}">
        ${opts.map((o) => `<button class="chip ${o === cur ? 'on' : ''}" role="radio" aria-checked="${o === cur}" data-td-set="select" data-td-id="${esc(id)}" data-td-val="${esc(o)}" ${dis}>${esc(name(o))}</button>`).join('')}</div>`);
    };
    // Mid-dry the programme can't change, so the pickers are left out (the card says which it is)
    if (canSet) {
      pick(c.program, 'Programme', progName);
      pick(c.dryTime, 'Dryness', drynessName);
      pick(c.level, 'Drying level', levelName);
    }
    const extras = [[c.antiCrease, 'Anti-crease'], [c.naturalDry, 'Natural dry'], [c.childLock, 'Child lock'], [c.drumLight, 'Drum light'], [c.mute, 'Mute']]
      .filter(([id]) => avail(id)).map(([id, label]) => {
        const v = on(id);
        // Child lock can always be changed; the rest only while it isn't drying
        const d = id === c.childLock ? (online() ? '' : 'disabled') : dis;
        return `<button class="chip ${v ? 'on' : ''}" aria-pressed="${v}" data-td-set="switch" data-td-id="${esc(id)}" data-td-val="${v ? 'off' : 'on'}" ${d}>${label}</button>`;
      });
    if (extras.length) rows.push(`<p class="dw-label">Options</p><div class="dw-pick extras">${extras.join('')}</div>`);
    return rows.join('');
  }

  // Energy and cost: the programme's own estimate at the current import rate
  function estimate() {
    const wh = S().num(cfg().estimate); if (wh == null || wh <= 0) return null;
    const kwh = wh / 1000; const rate = HD.tariff ? HD.tariff.importRate(nowTs()) : null;
    return { kwh, cost: rate != null ? kwh * rate : null };
  }
  const money = (gbp) => (gbp == null ? '' : gbp < 1 ? `${Math.round(gbp * 100)}p` : `£${gbp.toFixed(2)}`);

  function cardHtml() {
    if (!enabled()) return '';
    const c = cfg(); const pl = c.plug || {};
    const total = S().num(c.total); const left = minsLeft();
    const pct = busy() && total && left != null ? Math.max(0, Math.min(100, ((total - left) / total) * 100)) : null;
    const startOk = btnOk(c.buttons.start);
    const doorOpen = on(c.door);
    const canAct = online() && !plugOff();
    const canSet = canAct && !busy();
    const head = plugOff() ? 'Plug off' : !avail(c.status) ? 'Offline' : running() ? 'Running' : paused() ? 'Paused' : st() === 'alarm' ? 'Alarm' : online() ? 'On' : 'Off';
    const est = estimate();
    const wk = week();
    const todayKwh = S().num(c.today) ?? (pl.today ? S().num(pl.today) : null);
    const plugW = pl.power ? S().num(pl.power) : null;
    const why = plugOff() ? `Its smart plug is switched off. Turn it on under Smart plugs to use the ${c.name.toLowerCase()}.`
      : !avail(c.status) ? 'Home Assistant can’t reach it. It may be switched off at the wall, or ConnectLife is down.'
      : !online() ? 'It’s switched off. Turn it on at the machine to use it from here.'
      : doorOpen && !busy() ? 'Close the door to start it.'
      : !busy() && !startOk ? 'Start isn’t available yet. Check that remote control is on in the ConnectLife app or on the dryer.' : '';
    const chk = checks();
    const okList = [[c.waterbox, 'Water tank'], [c.filter, 'Lint filter']].filter(([id]) => avail(id));
    return `
      <section class="panel washer-panel dryer-panel">
        <header><h2>${esc(c.name)}</h2><p>${esc(head)}</p></header>
        <div class="dw-main">
          <span class="dw-icon td-icon ${running() ? 'running' : ''}">${icon('dryer')}</span>
          <div>
            <p class="dw-state">${esc(summary())}</p>
            ${pct != null ? `<div class="soc-bar dw-bar"><i style="width:${pct}%"></i></div><p class="sub">${hm(left)} left</p>` : ''}
          </div>
        </div>
        ${chk.length ? `<ul class="td-checks">${chk.map(([ic, t, lvl]) => `<li class="${lvl}">${icon(ic)}<span>${esc(t.replace(`${c.name}: `, '').replace(/^./, (x) => x.toUpperCase()))}</span></li>`).join('')}</ul>`
          : okList.length && avail(c.status) && !plugOff() ? `<p class="sub td-ok">${icon('check')}${okList.map(([, n]) => n).join(' and ')} OK${avail(c.door) ? ` · door ${doorOpen ? 'open' : 'closed'}` : ''}</p>` : ''}
        <dl class="kv dw-kv">
          ${busy() || ph() === 'delay_start_waiting' ? `<div><dt>Finishes</dt><dd>${finishText() || '–'}</dd></div>` : ''}
          ${avail(c.program) ? `<div><dt>Programme</dt><dd>${esc(progName(S().state(c.program)))}${avail(c.dryTime) ? ` <small>${esc(drynessName(S().state(c.dryTime)).toLowerCase())}</small>` : ''}${busy() ? '' : ` · ${hm(total)}`}</dd></div>` : ''}
          ${est ? `<div><dt>${busy() ? 'This dry' : 'Programme uses'}</dt><dd>≈ ${est.kwh.toFixed(2)} kWh${est.cost != null ? ` <small>${money(est.cost)} now</small>` : ''}</dd></div>` : ''}
          ${todayKwh != null ? `<div><dt>Used today</dt><dd>${HD.u.kwh(todayKwh, 2)}</dd></div>` : ''}
          ${pl.month && S().num(pl.month) != null ? `<div><dt>This month</dt><dd>${HD.u.kwh(S().num(pl.month), 1)} <small>plug</small></dd></div>` : ''}
          ${plugW != null && (busy() || plugW >= 1) ? `<div><dt>Drawing now</dt><dd>${Math.round(plugW)} W</dd></div>` : ''}
          <div><dt>This week</dt><dd>${hist ? `${wk.n} ${wk.n === 1 ? 'dry' : 'dries'}${wk.n ? ` · ${hm(wk.ms / 60e3)}` : ''}` : '–'}</dd></div>
          <div class="wide"><dt>Last dry</dt><dd>${esc(lastText() || ((hist || []).some((x) => !x.end) ? 'Drying now' : '–'))}</dd></div>
        </dl>
        ${online() && !plugOff() ? settingsHtml(canSet) : ''}
        ${canAct ? `<div class="dw-actions">
          ${running() ? `<button class="btn ghost" data-td="pause" ${btnOk(c.buttons.pause) ? '' : 'disabled'}>Pause</button>`
            : paused() ? `<button class="btn primary" data-td="start" ${startOk && !doorOpen ? '' : 'disabled'}>Resume</button>`
            : `<button class="btn primary" data-td="start" ${startOk && !doorOpen ? '' : 'disabled'}>Start</button>`}
          ${busy() || ph() === 'delay_start_waiting' ? `<button class="btn ghost" data-td="stop" ${btnOk(c.buttons.stop) ? '' : 'disabled'}>${icon('power')}Stop</button>` : ''}
        </div>` : ''}
        ${why ? `<p class="sub dw-why">${esc(why)}</p>` : ''}
      </section>`;
  }

  function alerts() {
    if (!enabled()) return [];
    const c = cfg();
    const out = checks().filter((x) => x[2] !== 'card').map(([ic, t, lvl]) => [ic, t, lvl]);
    if (justFinished()) {
      const l = last(); const t = l && !online() ? ` at ${HD.u.time(l.end)}` : '';
      out.push(['dryer', `${c.name} finished${t}: ready to unload`, 'info']);
    }
    return out;
  }

  // Is it mid-dry? (the Smart plugs card asks twice before cutting its power then)
  const isBusy = () => enabled() && busy();

  function send(kind, id, val) {
    if (S().mode === 'demo') { const s = HD.store.states[id]; if (s) { s.state = val; HD.store.emit(id); } return Promise.resolve(); }
    if (kind === 'select') return HD.ha.callService('select', 'select_option', { entity_id: id, option: val });
    if (kind === 'switch') return HD.ha.callService('switch', val === 'on' ? 'turn_on' : 'turn_off', { entity_id: id });
    return Promise.reject(new Error('unknown setting'));
  }

  document.addEventListener('click', (ev) => {
    const sb = ev.target.closest('[data-td-set]');
    if (sb && enabled()) {
      sb.disabled = true;
      send(sb.dataset.tdSet, sb.dataset.tdId, sb.dataset.tdVal)
        .catch((e) => HD.app.toast(`The dryer didn't accept that: ${e.message || e}`))
        .finally(() => { sb.disabled = false; HD.u.invalidate(); HD.app.refresh(); });
      return;
    }
    const b = ev.target.closest('[data-td]'); if (!b || !enabled()) return;
    const a = b.dataset.td; const c = cfg();
    if (a === 'stop' && !window.confirm(`Stop the ${c.name.toLowerCase()}? The dry will be cancelled.`)) return;
    if (a === 'start' && !paused()) {
      const prog = avail(c.program) ? progName(S().state(c.program)) : 'the selected programme';
      const tank = on(c.waterbox) ? '\n\nThe water tank is full: empty it first or it will stop.' : '';
      if (!window.confirm(`Start the ${c.name.toLowerCase()} on ${prog}?${tank}`)) return;
    }
    b.disabled = true;
    const go = S().mode === 'demo' ? demoRun(a) : HD.ha.callService('button', 'press', { entity_id: c.buttons[a] });
    Promise.resolve(go)
      .then(() => HD.app.toast({ start: paused() ? 'Resuming the dryer' : 'Starting the dryer', pause: 'Pausing the dryer', stop: 'Stopping the dryer' }[a] || 'Sent'))
      .catch((e) => HD.app.toast(`The dryer didn't accept it: ${e.message || e}`))
      .finally(() => { b.disabled = false; });
  });

  function demoRun(a) {
    const c = cfg(); const s = HD.store.states[c.status]; const p = HD.store.states[c.phase];
    if (s) s.state = a === 'start' ? 'running' : a === 'pause' ? 'paused' : 'standby';
    if (p) p.state = a === 'stop' ? 'idle' : 'running';
    [c.status, c.phase].forEach((id) => HD.store.emit(id));
    return Promise.resolve();
  }

  HD.dryer = { enabled, chip, cardHtml, alerts, extraIds, maybeLoad, isBusy };
})();
