/*
 * Minimal Home Assistant WebSocket client + state store. No dependencies.
 *
 * Auth, in order of preference:
 *   1. Served by HA (add-on sidebar panel or /local/...): reuse the HA frontend's
 *      own session — the parent frame's auth, else localStorage.hassTokens.
 *   2. A long-lived access token entered in Settings (kept in this browser only).
 *   3. Neither → demo mode with a snapshot of real data.
 */
window.HD = window.HD || {};

(function () {
  const listeners = new Set();
  const store = {
    states: {},
    mode: 'connecting',            // connecting | live | demo | error
    message: '',
    get(id) { return id ? this.states[id] : undefined; },
    state(id) { const s = this.get(id); return s ? s.state : undefined; },
    num(id) {
      const s = this.get(id);
      if (!s) return null;
      const v = parseFloat(s.state);
      return Number.isFinite(v) ? v : null;
    },
    attr(id, key) { const s = this.get(id); return s ? s.attributes[key] : undefined; },
    available(id) { const s = this.state(id); return s !== undefined && s !== 'unavailable' && s !== 'unknown'; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(changed) { listeners.forEach((fn) => { try { fn(changed); } catch (e) { console.error(e); } }); },
    setStatus(mode, message = '') { this.mode = mode; this.message = message; this.emit(null); },
  };
  HD.store = store;

  const LS_TOKEN = 'hd.token';
  const LS_URL = 'hd.url';

  function baseUrl() {
    let u = '';
    try { u = localStorage.getItem(LS_URL) || ''; } catch (e) { /* storage blocked */ }
    u = u || HD.config.haUrl || location.origin;
    return u.replace(/\/+$/, '');
  }

  function readHassTokens() {
    try {
      const t = JSON.parse(localStorage.getItem('hassTokens') || 'null');
      return t && t.access_token ? t : null;
    } catch (e) { return null; }
  }

  async function refreshHassTokens(t) {
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: t.clientId });
    const r = await fetch(`${t.hassUrl || baseUrl()}/auth/token`, { method: 'POST', body });
    if (!r.ok) {
      const e = new Error(`Session refresh failed (${r.status})`);
      e.refused = r.status >= 400 && r.status < 500;   // signed out, rather than Home Assistant being down
      throw e;
    }
    const j = await r.json();
    const next = { ...t, access_token: j.access_token, expires_in: j.expires_in, expires: Date.now() + j.expires_in * 1000 };
    try { localStorage.setItem('hassTokens', JSON.stringify(next)); } catch (e) { /* ignore */ }
    return next;
  }

  // Inside the HA sidebar (add-on ingress) the page is an iframe on HA's own origin:
  // borrow the frontend's live auth, which refreshes itself.
  async function parentFrameAuth() {
    try {
      if (window.parent === window) return null;
      const hass = window.parent.document.querySelector('home-assistant')?.hass;
      const auth = hass && hass.auth;
      if (!auth) return null;
      if (auth.expired) await auth.refreshAccessToken();
      return auth.accessToken ? { token: auth.accessToken, kind: 'Home Assistant session' } : null;
    } catch (e) { return null; }   // cross-origin parent, e.g. an artifact preview
  }

  async function getAccessToken() {
    let manual = '';
    try { manual = localStorage.getItem(LS_TOKEN) || ''; } catch (e) { /* ignore */ }
    if (manual) return { token: manual, kind: 'long-lived token' };
    const sameOrigin = baseUrl() === location.origin;
    if (sameOrigin) { const pa = await parentFrameAuth(); if (pa) return pa; }
    let t = sameOrigin ? readHassTokens() : null;
    if (!t) return null;
    if (!t.expires || t.expires - Date.now() < 60_000) t = await refreshHassTokens(t);
    return { token: t.access_token, kind: 'Home Assistant session' };
  }

  // ── WebSocket connection ──
  let ws = null;
  let msgId = 1;
  const pending = new Map();
  const subs = new Map();      // subscribe(): message id → callback
  let retry = 0;
  let authKind = '';
  let everLive = false;
  let reconnectTimer = null;

  // timeoutMs: give up (reject) if Home Assistant hasn't answered by then. Without it a
  // request it never answers stays pending for good, and so does any "already loading"
  // guard waiting on it.
  function send(msg, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (!ws || ws.readyState !== 1) return reject(new Error('Not connected'));
      const id = msgId++;
      let timer = null;
      const done = (fn) => (v) => { clearTimeout(timer); fn(v); };
      pending.set(id, { resolve: done(resolve), reject: done(reject) });
      if (timeoutMs) timer = setTimeout(() => { if (pending.delete(id)) reject(new Error('Home Assistant took too long to answer')); }, timeoutMs);
      ws.send(JSON.stringify({ ...msg, id }));
    });
  }

  function onMessage(ev) {
    const m = JSON.parse(ev.data);
    if (m.type === 'result') {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      m.success ? p.resolve(m.result) : p.reject(new Error((m.error && m.error.message) || 'Request failed'));
    } else if (m.type === 'event' && subs.has(m.id)) {
      subs.get(m.id)(m.event);
    } else if (m.type === 'event' && m.id === entitySubId && m.event) {
      applyCompressed(m.event);
    } else if (m.type === 'event' && m.event && m.event.event_type === 'state_changed') {
      const d = m.event.data;
      if (d.new_state) store.states[d.entity_id] = d.new_state; else delete store.states[d.entity_id];
      store.emit(d.entity_id);
    }
  }

  // ── Only the entities the dashboard uses ──
  // Every entity id mentioned anywhere in the config, plus a few found at run time
  // (the auto-detected vacuum and its map, home zone). Home Assistant then sends changes
  // for those alone, instead of every state change in the house.
  function watchedIds() {
    const ids = new Set(['zone.home', 'sun.sun']);
    const walk = (v) => {
      if (typeof v === 'string') { if (/^[a-z_]+\.[a-z0-9_]+$/.test(v)) ids.add(v); }
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(HD.config);
    if (HD.vacuum && HD.vacuum.extraIds) HD.vacuum.extraIds().forEach((id) => ids.add(id));
    if (HD.ac) HD.ac.extraIds().forEach((id) => ids.add(id));
    if (HD.car && HD.car.extraIds) HD.car.extraIds().forEach((id) => ids.add(id));
    if (HD.washer) HD.washer.extraIds().forEach((id) => ids.add(id));
    if (HD.dryer) HD.dryer.extraIds().forEach((id) => ids.add(id));
    if (HD.dishwasher && HD.dishwasher.extraIds) HD.dishwasher.extraIds().forEach((id) => ids.add(id));
    if (HD.trv) HD.trv.extraIds().forEach((id) => ids.add(id));
    if (HD.week) HD.week.extraIds().forEach((id) => ids.add(id));
    if (HD.appliances) HD.appliances.extraIds().forEach((id) => ids.add(id));
    if (HD.health) HD.health.extraIds().forEach((id) => ids.add(id));
    if (HD.data && HD.data.inverterId && HD.data.inverterId()) ids.add(HD.data.inverterId());
    // Heat pump extras for Home's heat pump and COP cards (shown only if Home Assistant has them)
    if (HD.config.heatPump) {
      ids.add(HD.config.heatPump.flowRate || 'sensor.heat_pump_flow_rate');
      ids.add(HD.config.heatPump.pressure || 'sensor.heat_pump_water_pressure');
      ids.add(HD.config.heatPump.outdoorTemp || 'sensor.heat_pump_outdoor_temperature');
      ids.add(HD.config.heatPump.copToday || 'sensor.heat_pump_cop_today');
      ids.add(HD.config.heatPump.copYesterday || 'sensor.heat_pump_cop_yesterday');
      ids.add(HD.config.heatPump.copMonth || 'sensor.heat_pump_cop_this_month');
    }
    return [...ids].filter((id) => !/^(js|css|data)\./.test(id));
  }

  // subscribe_entities sends compact diffs: a = added (full), c = changed (+ / -), r = removed
  let entitySubId = null;
  const iso = (sec) => new Date(sec * 1000).toISOString();
  function applyCompressed(ev) {
    const changed = [];
    if (ev.a) Object.entries(ev.a).forEach(([id, e]) => {
      const lc = iso(e.lc);
      store.states[id] = { entity_id: id, state: e.s, attributes: e.a || {}, context: e.c, last_changed: lc, last_updated: e.lu ? iso(e.lu) : lc };
      changed.push(id);
    });
    if (ev.c) Object.entries(ev.c).forEach(([id, diff]) => {
      const cur = store.states[id]; if (!cur) return;
      const next = { ...cur, attributes: { ...cur.attributes } };
      const add = diff['+'];
      if (add) {
        if (add.s !== undefined) next.state = add.s;
        if (add.c) next.context = add.c;
        if (add.lc) { next.last_changed = iso(add.lc); next.last_updated = next.last_changed; } else if (add.lu) next.last_updated = iso(add.lu);
        if (add.a) Object.assign(next.attributes, add.a);
      }
      const rem = diff['-'];
      if (rem && rem.a) rem.a.forEach((k) => { delete next.attributes[k]; });
      store.states[id] = next;
      changed.push(id);
    });
    if (ev.r) ev.r.forEach((id) => { delete store.states[id]; changed.push(id); });
    changed.forEach((id) => store.emit(id));
  }

  // Rooms can name a Home Assistant area instead of entity ids (config: area: 'hallway').
  // The first temperature / humidity sensor in that area is used, so a sensor added later
  // just needs putting in the right area — no dashboard change. Matches area id or name.
  async function resolveAreaSensors() {
    const rooms = (HD.config.floors || []).flatMap((f) => f.rooms).filter((r) => r.area && (!r.temp || !store.states[r.temp]));
    if (!rooms.length) return;
    const [ents, devs, areas] = await Promise.all([
      send({ type: 'config/entity_registry/list' }), send({ type: 'config/device_registry/list' }), send({ type: 'config/area_registry/list' }),
    ]);
    const devArea = Object.fromEntries(devs.map((d) => [d.id, d.area_id]));
    const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    rooms.forEach((r) => {
      const want = [].concat(r.area).map(norm);
      const ids = new Set(areas.filter((a) => want.includes(norm(a.area_id)) || want.includes(norm(a.name))).map((a) => a.area_id));
      const inArea = ents.filter((e) => !e.disabled_by && ids.has(e.area_id || devArea[e.device_id]));
      const find = (dc) => (inArea.find((e) => { const st = store.states[e.entity_id]; return st && e.entity_id.startsWith('sensor.') && st.attributes.device_class === dc; }) || {}).entity_id;
      if (!r.temp || !store.states[r.temp]) r.temp = find('temperature') || r.temp;
      if (!r.hum || !store.states[r.hum]) r.hum = find('humidity') || r.hum;
    });
  }

  async function subscribeWatched() {
    const ids = watchedIds();
    try {
      const id = msgId;   // send() uses this id; events for the subscription carry it
      entitySubId = id;
      await send({ type: 'subscribe_entities', entity_ids: ids });
      return ids.length;
    } catch (e) {
      entitySubId = null;
      await send({ type: 'subscribe_events', event_type: 'state_changed' });   // older Home Assistant
      return null;
    }
  }

  // Once it has been live, a lost connection is tried again for as long as it takes: 1 s, 2 s,
  // 4 s… then every 30 s. Home Assistant is away for a minute or more when it restarts, so
  // the first tries usually fail too. Only a refused sign-in stops it (see connect()).
  function reconnect() {
    store.setStatus('connecting', 'Reconnecting…');
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, Math.min(30000, 1000 * 2 ** retry++));
  }
  // Back on screen while waiting for the next try: try now
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && reconnectTimer) { clearTimeout(reconnectTimer); connect(); }
  });

  async function connect() {
    reconnectTimer = null;
    let auth = null; let refused = false;
    try { auth = await getAccessToken(); } catch (e) { refused = !!e.refused; console.warn(e); }
    if (!auth) {
      if (everLive && refused) store.setStatus('error', 'Home Assistant has signed this screen out. Reload the page to sign in again.');
      else if (everLive) reconnect();
      return false;
    }
    authKind = auth.kind;
    store.setStatus('connecting', `Connecting with ${authKind}…`);
    const url = baseUrl().replace(/^http/, 'ws') + '/api/websocket';

    return new Promise((resolve) => {
      ws = new WebSocket(url);
      let authed = false;
      ws.onmessage = async (ev) => {
        const m = JSON.parse(ev.data);
        if (!authed) {
          if (m.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: auth.token }));
          else if (m.type === 'auth_invalid') { refused = true; store.setStatus('error', 'Home Assistant rejected the token. Open Settings to enter a new one.'); ws.close(); resolve(false); }
          else if (m.type === 'auth_ok') {
            authed = true;
            ws.onmessage = onMessage;
            try {
              // One full read to start (auto-detection needs it), then only the watched entities
              // Who's signed in decides whether this screen can control things (see HD.access)
              const [user, states] = await Promise.all([
                send({ type: 'auth/current_user' }).catch(() => null), send({ type: 'get_states' }),
              ]);
              store.user = user;
              store.states = {};
              states.forEach((s) => { store.states[s.entity_id] = s; });
              await resolveAreaSensors().catch((e) => console.warn('Area sensors', e));
              if (HD.ac) await HD.ac.resolveExtras(send).catch((e) => console.warn('AC extras', e));
              await subscribeWatched();
              everLive = true; retry = 0;
              store.setStatus('live', `Live · ${authKind}`);
              resolve(true);
            } catch (e) {
              store.setStatus('error', e.message); resolve(false);
              if (everLive) ws.close();   // e.g. still starting up: closing it tries again
            }
          }
        }
      };
      ws.onerror = () => { if (!authed) { if (!everLive) store.setStatus('error', `Can't reach Home Assistant at ${baseUrl()}.`); resolve(false); } };
      ws.onclose = () => {
        pending.forEach((p) => p.reject(new Error('Connection closed')));
        pending.clear(); subs.clear();
        if (!refused && (authed || everLive)) reconnect();
      };
    });
  }

  // ── Who may control things ──
  // config.controlBy lists who can press buttons and open Settings: person ids
  // ('person.alex', matched through the person's linked user), user names or user ids.
  // Without it, Home Assistant administrators can. Everyone else gets a view-only
  // dashboard: controls are disabled and any service call that would change something is
  // refused here. (Home Assistant has no read-only users, so this only covers this
  // dashboard; HA's own pages still work for them.)
  const VIEW_SERVICES = new Set(['get_forecasts', 'get_events', 'start_p2p_livestream', 'stop_p2p_livestream', 'generate_image']);
  const access = {
    canControl() {
      if (store.mode !== 'live') return true;           // demo, or not connected yet
      const u = store.user;
      if (!u) return true;                              // couldn't tell: don't lock anyone out
      const list = HD.config.controlBy;
      if (!list || !list.length) return !!u.is_admin;
      const norm = (v) => String(v || '').trim().toLowerCase();
      return [].concat(list).some((who) => {
        if (/^person\./.test(who)) return store.attr(who, 'user_id') === u.id;
        return norm(who) === norm(u.name) || who === u.id;
      });
    },
    // Calls that only read or watch (forecasts, the doorbell's live view) are fine for viewers
    allowed(domain, service) { return this.canControl() || VIEW_SERVICES.has(service); },
  };
  HD.access = access;
  const viewOnly = () => Promise.reject(new Error('This screen is view only'));

  // Most days of each statistics period one request may ask for. The widest the dashboard
  // uses are: 5minute 2 days (heat pump cycling), hour 35 days (car charging sessions),
  // day 13 months (solar strings). Week and month rows are few enough to leave alone.
  const STATS_MAX_DAYS = { '5minute': 10, hour: 62, day: 800 };

  const fc = { at: 0, id: null, p: null };   // hourlyForecast() cache
  const addons = { at: 0, p: null };         // addon() cache
  HD.ha = {
    connect,
    baseUrl,
    isLive: () => store.mode === 'live',
    callWS(msg) {
      if (msg.type === 'call_service' && !access.allowed(msg.domain, msg.service)) return viewOnly();
      if (msg.type === 'supervisor/api' && msg.method && msg.method !== 'get' && !access.canControl()) return viewOnly();
      if (msg.type === 'media_source/local_source/remove' && !access.canControl()) return viewOnly();
      return store.mode === 'demo' ? HD.demo.callWS(msg) : send(msg);
    },
    // Follow something Home Assistant reports as it changes: cb(event) for each. Resolves to
    // a function that stops it. A lost connection ends it: subscribe again once live.
    async subscribe(msg, cb) {
      const id = msgId;   // the id send() is about to use
      const sock = ws;
      subs.set(id, cb);
      try { await send(msg, 15000); } catch (e) { subs.delete(id); throw e; }
      return () => { if (subs.delete(id) && ws === sock) send({ type: 'unsubscribe_events', subscription: id }).catch(() => {}); };
    },
    // The first installed add-on that matches (a function), from the Supervisor's list, or
    // undefined. The list is slow to come and is wanted several times as the page opens, so
    // one answer is shared for 10 s. Rejects if it can't be asked (not an admin, no Supervisor).
    addon(match) {
      if (!addons.p || Date.now() - addons.at > 10e3) {
        addons.at = Date.now();
        addons.p = this.callWS({ type: 'supervisor/api', endpoint: '/addons', method: 'get' })
          .then((r) => (r && r.addons) || []);
        addons.p.catch(() => { addons.p = null; });   // a failure isn't kept
      }
      return addons.p.then((list) => list.find(match));
    },
    addonInfo(slug) { return this.callWS({ type: 'supervisor/api', endpoint: `/addons/${slug}/info`, method: 'get' }); },
    // Home Assistant's REST API with the same sign-in as the socket (GET, JSON back)
    async rest(path) {
      if (store.mode === 'demo') throw new Error('Not available in demo mode');
      const auth = await getAccessToken();
      if (!auth) throw new Error('No Home Assistant session');
      const r = await fetch(`${baseUrl()}${path}`, { headers: { Authorization: `Bearer ${auth.token}` }, cache: 'no-store' });
      if (!r.ok) throw new Error(`${path} returned ${r.status}`);
      return r.json();
    },
    callService(domain, service, data) {
      if (!access.allowed(domain, service)) return viewOnly();
      if (store.mode === 'demo') return HD.demo.callService(domain, service, data);
      return send({ type: 'call_service', domain, service, service_data: data });
    },
    toggle(entityId) {
      if (!access.canControl()) return viewOnly();
      const [domain] = entityId.split('.');
      const on = store.state(entityId) === 'on';
      if (domain === 'select') return this.callService('select', 'select_option', { entity_id: entityId, option: on ? 'off' : 'on' });
      if (domain === 'button') return this.callService('button', 'press', { entity_id: entityId });
      if (domain === 'climate') return this.callService('climate', store.state(entityId) === 'off' ? 'turn_on' : 'turn_off', { entity_id: entityId });
      if (domain === 'media_player') {
        const st = store.state(entityId);
        return this.callService('media_player', ['off', 'standby', 'unavailable'].includes(st) ? 'turn_on' : 'turn_off', { entity_id: entityId });
      }
      return this.callService(domain === 'light' || domain === 'switch' || domain === 'input_boolean' || domain === 'climate' ? domain : 'homeassistant',
        on ? 'turn_off' : 'turn_on', { entity_id: entityId });
    },
    // Hourly forecast for config.weather, shared by Home, the battery plan and the car's
    // solar hint: one service call per 30 min however many pages ask. Null if unavailable.
    hourlyForecast() {
      const w = HD.config.weather;
      if (!w) return Promise.resolve(null);
      if (fc.at && Date.now() - fc.at < 30 * 60e3 && fc.id === w) return fc.p;
      fc.at = Date.now(); fc.id = w;
      fc.p = (store.mode === 'demo' ? Promise.resolve(HD.demo.forecast())
        : this.callWS({ type: 'call_service', domain: 'weather', service: 'get_forecasts', service_data: { entity_id: w, type: 'hourly' }, return_response: true }))
        .then((r) => { const f = r && r.response && r.response[w]; return f && f.forecast ? f.forecast : null; })
        .catch((e) => { fc.at = 0; console.warn('Forecast unavailable', e); return null; });
      return fc.p;
    },
    // Long-term statistics (5minute | hour | day | week | month).
    // The range is capped per period (STATS_MAX_DAYS) so a wrong start time can't ask the
    // recorder for years of fine-grained rows; maxDays overrides the cap for a caller that
    // really needs more. A request Home Assistant doesn't answer in 30 s is given up on.
    stats(ids, start, end, period, types, maxDays) {
      const to = new Date(end || Date.now()).getTime();
      let from = new Date(start).getTime();
      const cap = maxDays ?? STATS_MAX_DAYS[period];
      if (cap && to - from > cap * 864e5) {
        console.warn(`Statistics request capped to ${cap} days of ${period} data (asked for ${Math.round((to - from) / 864e5)})`);
        from = to - cap * 864e5;
      }
      const msg = {
        type: 'recorder/statistics_during_period',
        start_time: new Date(from).toISOString(),
        end_time: new Date(to).toISOString(),
        statistic_ids: ids, period, types, units: { energy: 'kWh' },
      };
      return store.mode === 'demo' ? HD.demo.callWS(msg) : send(msg, 30000);
    },
    saveCredentials(url, token) {
      try {
        url ? localStorage.setItem(LS_URL, url.trim()) : localStorage.removeItem(LS_URL);
        token ? localStorage.setItem(LS_TOKEN, token.trim()) : localStorage.removeItem(LS_TOKEN);
      } catch (e) { /* ignore */ }
    },
    savedUrl() { try { return localStorage.getItem(LS_URL) || ''; } catch (e) { return ''; } },
    hasToken() { try { return !!localStorage.getItem(LS_TOKEN); } catch (e) { return false; } },
  };
})();
