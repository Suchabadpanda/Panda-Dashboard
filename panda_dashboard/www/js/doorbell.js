/*
 * Doorbell (Eufy via the eufy_security integration):
 *  - a small card beside the house on Home (latest picture, last ring, battery) that opens a
 *    window with the full picture, mode, live view and the recent rings
 *  - full-screen alert when someone rings, on whichever view is open
 *  - live view on tap: straight from the go2rtc add-on (MSE over a WebSocket, about a
 *    second behind), falling back to Home Assistant's own HLS stream if go2rtc isn't there
 *    or the browser can't play MSE
 *  - a "refresh" that wakes the doorbell just long enough to take a new picture
 *  - recent rings: pictures a Home Assistant automation saves on each ring into a media
 *    folder (config.doorbell.snapshots, e.g. 'doorbell' = /media/doorbell), newest first
 * The S220 is battery powered, so live video only starts when asked for (or on a
 * ring, so the live view is ready sooner).
 */
window.HD = window.HD || {};

(function () {
  const { esc, ago, time, icon } = HD.u;
  const S = () => HD.store;
  const cfg = () => HD.config.doorbell;
  const last = { ring: null, person: null, motion: null };   // ms timestamps of the latest "on"
  let alertTimer = null;

  const enabled = () => !!(cfg() && cfg().camera && S().get(cfg().camera));

  // Two pictures are available:
  //  - the camera's own picture: the last frame grabbed while it streamed (live view,
  //    or a "Refresh" below). Its state flips idle↔streaming, so last_changed ≈ when.
  //  - the event image: the thumbnail Eufy sends with a ring / motion event.
  // Show whichever is newer; if the camera has never streamed since HA started its
  // picture can fail to load, and the <img> falls back to the event image.
  let picVersion = 0;
  function pictures() {
    const c = cfg();
    const img = S().get(c.image); const cam = S().get(c.camera);
    const camAt = cam ? Date.parse(cam.last_changed) : 0;
    const eventAt = Math.max(last.ring || 0, last.person || 0, last.motion || 0);
    const url = (e) => {
      const u = e && e.attributes.entity_picture; if (!u) return null;
      if (u.startsWith('data:')) return u;
      return `${HD.ha.baseUrl()}${u}${u.includes('?') ? '&' : '?'}v=${picVersion}-${Date.parse(e.last_updated) || 0}`;
    };
    const camUrl = url(cam); const evtUrl = url(img);
    const camFirst = camUrl && (!evtUrl || camAt >= eventAt);
    return {
      main: camFirst ? camUrl : evtUrl || camUrl, fallback: camFirst ? evtUrl : null,
      at: camFirst ? camAt : eventAt || null, fallbackAt: camFirst ? eventAt || null : null,
    };
  }
  const pictureUrl = () => pictures().main;
  // On the card and in its window: the first of the two that loads, else the newest ring
  // picture. One that failed is left out for five minutes, so a redraw doesn't keep asking for it.
  const failed = new Map();   // url → when
  function picture() {
    const p = pictures();
    const ok = (u) => u && !(Date.now() - failed.get(u) < 300e3);
    if (ok(p.main)) return { url: p.main, at: p.at };
    if (ok(p.fallback)) return { url: p.fallback, at: p.fallbackAt };
    return rings[0] && ok(rings[0].url) ? { url: rings[0].url, at: rings[0].at } : null;
  }
  document.addEventListener('error', (ev) => {   // image errors don't bubble; capture sees them
    const el = ev.target;
    if (!el.matches || !el.matches('img[data-door-img]')) return;
    failed.set(el.getAttribute('src'), Date.now()); HD.app.refresh();
  }, true);
  const doorImg = (pic, alt) => (pic ? `<img data-door-img src="${esc(pic.url)}" alt="${esc(alt)}">` : '<span class="no-pic">No picture yet</span>');
  const imgTag = (cls, alt) => {
    const p = pictures(); if (!p.main) return '';
    const fb = p.fallback ? ` onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${esc(p.fallback)}'}else{this.replaceWith(Object.assign(document.createElement('span'),{className:'no-pic',textContent:'No picture yet'}))}"`
      : ` onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'no-pic',textContent:'No picture yet'}))"`;
    return `<img class="${cls}" src="${esc(p.main)}" alt="${esc(alt)}"${fb}>`;
  };

  // ── Waiting for the doorbell to wake ──
  // The camera entity's state turns 'streaming' once the HomeBase has the P2P stream.
  function waitForStreaming(timeoutMs) {
    const c = cfg();
    if (S().state(c.camera) === 'streaming') return Promise.resolve(true);
    return new Promise((resolve) => {
      const off = S().on((id) => { if (id === c.camera && S().state(c.camera) === 'streaming') { off(); clearTimeout(t); resolve(true); } });
      const t = setTimeout(() => { off(); resolve(false); }, timeoutMs);
    });
  }
  // The start call itself takes 10–15 s to return even though the doorbell is streaming
  // after 3–5 s, so callers watch the camera state rather than waiting for this.
  // When a stream has ended on its own, the integration sometimes still thinks it's
  // running, tries to stop it first and fails with "livestream not running" without
  // starting anything; one retry gets past that.
  async function startP2P() {
    const c = cfg(); if (!c.streamService || S().mode !== 'live') return;
    p2pStarted = true;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { await HD.ha.callService(c.streamService, 'start_p2p_livestream', { entity_id: c.camera }); return; }
      catch (e) {
        if (/already_running|AlreadyRunning/i.test(e.message) || S().state(c.camera) === 'streaming') return;   // streaming is fine
        if (attempt === 1) throw e;
        // Reset the integration's idea of the stream, then try again
        await HD.ha.callService(c.streamService, 'stop_p2p_livestream', { entity_id: c.camera }).catch(() => {});
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }
  // Start, and resolve once the doorbell is actually streaming (or false after timeoutMs)
  function wake(timeoutMs) {
    const started = startP2P();
    return Promise.race([waitForStreaming(timeoutMs), started.then(() => waitForStreaming(timeoutMs))]);
  }
  // Grab a fresh frame while the stream is up; the camera's picture becomes that frame
  function grabFrame() {
    const c = cfg();
    return HD.ha.callService(c.streamService, 'generate_image', { entity_id: c.camera })
      .catch(() => {}).then(() => { picVersion++; HD.store.emit(c.camera); });
  }

  // "Refresh" on the card: wake the doorbell just long enough to take a picture
  let refreshing = false;
  let note = '';   // why the last try didn't work, shown in the window (a toast would be behind it)
  async function refreshPicture() {
    if (refreshing || S().mode !== 'live') return;
    refreshing = true; note = ''; HD.store.emit(null);
    try {
      if (await wake(45000)) await grabFrame();
      else note = "The doorbell didn't wake up in time. Try again.";
    } catch (e) { note = `Couldn't take a new picture (${e.message})`; }
    if (!document.getElementById('doorbell-live').open) stopP2P();
    refreshing = false; HD.store.emit(null);
  }

  // Latest "on" times from history, so restarts don't reset "last rang"
  async function loadHistory() {
    if (!enabled() || S().mode !== 'live') return;
    const c = cfg();
    const ids = [c.ringing, c.person, c.motion];
    try {
      const res = await HD.ha.callWS({
        type: 'history/history_during_period', start_time: new Date(Date.now() - 14 * 864e5).toISOString(),
        entity_ids: ids, minimal_response: true, no_attributes: true,
      });
      const lastOn = (id) => {
        const rows = (res && res[id]) || [];
        for (let i = rows.length - 1; i >= 0; i--) {
          const st = rows[i].s ?? rows[i].state;
          if (st === 'on') return (rows[i].lu ?? Date.parse(rows[i].last_updated) / 1000) * 1000;
        }
        return null;
      };
      last.ring = lastOn(c.ringing); last.person = lastOn(c.person); last.motion = lastOn(c.motion);
      HD.store.emit(null);
    } catch (e) { console.warn('Doorbell history unavailable', e); }
  }

  // Days of battery left. Prefer the measured drain over the last 2+ weeks of
  // statistics; fall back to "% used since last charge ÷ days since charging".
  let drainPerDay = null;
  async function loadBatteryTrend() {
    if (!enabled() || S().mode !== 'live') return;
    try {
      const id = cfg().battery;
      const res = await HD.ha.stats([id], Date.now() - 21 * 864e5, null, 'hour', ['mean']);
      const pts = (res[id] || []).filter((r) => r.mean != null);
      if (pts.length < 72) return;                       // need ~3 days
      // Use the stretch since the last charge (where the level jumped up)
      let startIdx = 0;
      for (let i = 1; i < pts.length; i++) if (pts[i].mean - pts[i - 1].mean > 5) startIdx = i;
      const seg = pts.slice(startIdx);
      const days = (seg[seg.length - 1].start - seg[0].start) / 864e5;
      const used = seg[0].mean - seg[seg.length - 1].mean;
      if (days >= 3 && used > 0) drainPerDay = used / days;
    } catch (e) { /* statistics not available yet */ }
  }
  function batteryEstimate() {
    const c = cfg(); const bat = S().num(c.battery);
    if (bat == null || S().state(c.charging) === 'Charging') return null;
    let rate = drainPerDay;
    if (!rate) {
      const days = S().num(c.daysSinceCharge);
      if (days && days >= 1 && bat < 100) rate = (100 - bat) / days;
    }
    if (!rate || rate <= 0) return null;
    return { days: bat / rate, rate };
  }
  function estimateText() {
    const e = batteryEstimate(); if (!e) return '';
    const d = e.days;
    const left = d >= 60 ? `${Math.round(d / 30)} months` : d >= 14 ? `${Math.round(d / 7)} weeks` : Math.round(d) === 1 ? '1 day' : `${Math.max(0, Math.round(d))} days`;
    return `≈ ${left} left`;
  }

  function since(ts, none) { return ts ? ago(new Date(ts).toISOString()) : none; }

  // ── Recent rings: files in the snapshots media folder, newest first ──
  // Named ring_YYYYMMDD_HHMMSS.jpg (local time) by the automation; anything else is ordered by name.
  let rings = []; let ringsBusy = false;
  const demoGone = new Set();   // demo: pictures "deleted" this session
  const ringTime = (name) => {
    const m = /(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/.exec(name || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
  };
  async function loadRings() {
    const c = cfg(); const snaps = c && (c.snapshots ?? 'doorbell');   // false turns it off
    if (!c || !snaps || ringsBusy) return;
    if (S().mode === 'demo') { rings = (HD.demo.rings ? HD.demo.rings() : []).filter((r) => !demoGone.has(r.name)); HD.app.refresh(); return; }
    if (S().mode !== 'live') return;
    ringsBusy = true;
    try {
      const folder = String(snaps).replace(/^\/?(media\/)?/, '').replace(/\/$/, '');
      const dir = await HD.ha.callWS({ type: 'media_source/browse_media', media_content_id: `media-source://media_source/local/${folder}` });
      const files = ((dir && dir.children) || []).filter((f) => !f.can_expand && /\.(jpe?g|png|webp)$/i.test(f.title))
        .sort((a, b) => (b.title > a.title ? 1 : -1)).slice(0, c.ringCount || 6);
      const out = [];
      for (const f of files) {
        const r = await HD.ha.callWS({ type: 'media_source/resolve_media', media_content_id: f.media_content_id, expires: 24 * 3600 });
        if (r && r.url) out.push({ url: r.url.startsWith('http') ? r.url : `${HD.ha.baseUrl()}${r.url}`, at: ringTime(f.title), name: f.title, id: f.media_content_id });
      }
      rings = out; HD.app.refresh();
    } catch (e) {
      // No folder yet (no ring since the automation was added) is normal
      if (!/not.?found|unknown|does not exist/i.test(String(e && (e.message || e.code)))) console.warn('Doorbell ring pictures unavailable', e);
      rings = [];
    } finally { ringsBusy = false; }
  }
  // Today: the time; this week: the day and time; older: the date
  function shotLabel(ts) {
    const now = HD.u.now();
    const d = new Date(ts); const n = new Date(now);
    if (d.toDateString() === n.toDateString()) return time(ts);
    if (now - ts < 6 * 864e5) return `${HD.u.fmt(ts, { weekday: 'short' })} ${time(ts)}`;
    return HD.u.fmt(ts, { day: 'numeric', month: 'short' });
  }
  function ringsHtml() {
    if (!rings.length) return '';
    const canDelete = HD.access.canControl();
    return `<div class="ring-strip" aria-label="Recent rings">${rings.map((r, i) => `
      <div class="ring-item">
        <button class="ring-shot" data-ring-view="${i}" title="${r.at ? esc(HD.u.fmt(r.at, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : esc(r.name)}">
          <img src="${esc(r.url)}" alt="" loading="lazy" decoding="async">
          <span>${r.at ? esc(shotLabel(r.at)) : ''}</span>
        </button>
        ${canDelete ? `<button class="ring-del" data-ring-del="${i}" aria-label="Delete this picture" title="Delete this picture">&times;</button>` : ''}
      </div>`).join('')}</div>`;
  }
  // Delete one ring picture from the media folder (Home Assistant admins only), then
  // reload the list so the next older picture moves up
  async function deleteRing(i) {
    const r = rings[i]; if (!r || !HD.access.canControl()) return;
    const when = r.at ? HD.u.fmt(r.at, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : r.name;
    if (!window.confirm(`Delete the ring picture from ${when}? It can't be undone.`)) return;
    try {
      if (S().mode === 'demo') demoGone.add(r.name);
      else await HD.ha.callWS({ type: 'media_source/local_source/remove', media_content_id: r.id });
      rings = rings.filter((x) => x !== r); HD.app.refresh();
      loadRings();
    } catch (e) {
      console.warn('Could not delete the ring picture', e);
      window.alert(`Couldn't delete the picture: ${(e && e.message) || e}`);
    }
  }
  function viewRing(i) {
    const r = rings[i]; if (!r) return;
    let dlg = document.getElementById('ring-view');
    if (!dlg) {
      dlg = Object.assign(document.createElement('dialog'), { id: 'ring-view', className: 'ring-view' });
      dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('[data-ring-close]')) dlg.close(); });
      document.body.appendChild(dlg);
    }
    const when = r.at ? HD.u.fmt(r.at, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : r.name;
    dlg.innerHTML = `<figure><img src="${esc(r.url)}" alt="Doorbell ring, ${esc(when)}"><figcaption>${icon('bell')}Rang ${esc(when)}</figcaption></figure>
      <button class="btn ghost" data-ring-close>Close</button>`;
    dlg.showModal();
  }

  // The last ring: from history, else the newest ring picture
  const lastRing = () => last.ring || (rings[0] && rings[0].at) || null;
  const isRinging = () => S().state(cfg().ringing) === 'on';
  const isLow = (bat) => bat != null && bat < (cfg().lowBattery || 20);

  // Beside the house on Home, like the heat pump and the car
  function cardHtml() {
    if (!enabled()) return '';
    const c = cfg(); const name = c.name || 'Front door';
    const bat = S().num(c.battery); const ring = isRinging();
    const ago = lastRing() ? since(lastRing()) : '–'; const charging = S().state(c.charging) === 'Charging';
    return `<button type="button" class="node door ${ring ? 'ringing' : ''}" data-door aria-haspopup="dialog" title="Last ring ${esc(ago)}\nBattery ${bat == null ? 'unknown' : `${Math.round(bat)}%`}${charging ? ', charging' : ''}\nOpen ${esc(name)}">
          <span class="node-head">${icon('door')}<h4>${esc(name)}</h4></span>
          <span class="door-thumb">${doorImg(picture(), '')}</span>
          <p class="door-ring">${icon('bell')}<strong>${ring ? 'Ringing' : ago}</strong></p>
          <p class="door-bat ${isLow(bat) ? 'warn' : ''}">${HD.u.cell(bat)}${bat == null ? '–' : `${Math.round(bat)}%`}${charging ? icon('bolt') : ''}</p>
        </button>`;
  }

  // ── The window the card opens ──
  function windowHtml() {
    const c = cfg(); const name = c.name || 'Front door';
    const pic = picture(); const bat = S().num(c.battery); const ringAt = lastRing();
    const age = refreshing ? 'Waking the doorbell…' : pic && pic.at ? since(pic.at) : '';
    return `
      <header><h3>${icon('door')}${esc(name)}</h3><button type="button" class="btn ghost" data-door-close>Close</button></header>
      <div class="door-main">
        <div class="door-media">
          <button type="button" class="door-pic" data-doorbell-live aria-label="Open live view of the ${esc(name.toLowerCase())}">${doorImg(pic, 'Latest picture from the doorbell')}</button>
          ${age ? `<span class="pic-age">${age}</span>` : ''}
        </div>
        <div class="door-side">
          <dl class="door-facts">
            <div><dt>Last ring</dt><dd>${isRinging() ? 'Ringing now' : ringAt ? `${since(ringAt)}<small>${esc(HD.u.fmt(ringAt, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small>` : '–'}</dd></div>
            <div><dt>Battery</dt><dd class="${isLow(bat) ? 'warn' : ''}">${bat == null ? '–' : `${Math.round(bat)}%`}${S().state(c.charging) === 'Charging' ? '<small>Charging</small>' : estimateText() ? `<small>${estimateText()}</small>` : ''}</dd></div>
            <div><dt>Mode</dt><dd>${esc(S().state(c.guardMode) || '–')}</dd></div>
          </dl>
          <div class="door-actions">
            <button type="button" class="btn" data-doorbell-live>${icon('tv')}Live view</button>
            ${S().mode === 'live' && c.streamService ? `<button type="button" class="btn ghost" data-doorbell-refresh ${refreshing ? 'disabled aria-busy="true"' : ''} title="Wakes the doorbell for a few seconds">${refreshing ? 'Waking…' : 'New picture'}</button>` : ''}
          </div>
          <p class="sub" role="status">${esc(note)}</p>
        </div>
      </div>
      ${rings.length ? `<h4>Recent rings</h4>${ringsHtml()}` : ''}`;
  }
  const win = () => document.getElementById('door-view');
  // Called by Home on every update; only what differs is changed
  function draw() { const d = win(); if (d && d.open && enabled()) HD.u.patchHTML(d, windowHtml()); }
  function openWindow() {
    if (!enabled()) return;
    let d = win();
    if (!d) {
      d = Object.assign(document.createElement('dialog'), { id: 'door-view', className: 'door-view' });
      d.setAttribute('aria-label', cfg().name || 'Front door');
      d.addEventListener('click', (ev) => { if (ev.target === d || ev.target.closest('[data-door-close]')) d.close(); });
      document.body.appendChild(d);
    }
    note = '';
    HD.u.patchHTML(d, windowHtml());   // filled first, so opening puts the focus on a button in it
    if (!d.open) d.showModal();
  }

  function alerts() {
    if (!enabled()) return [];
    const c = cfg(); const out = [];
    const bat = S().num(c.battery);
    const est = batteryEstimate();
    if (bat != null && bat < (c.lowBattery || 20)) out.push(['alert', `Doorbell battery at ${Math.round(bat)}% — time to charge it`, 'warning', `${Math.round(bat)}% battery`, 'Doorbell']);
    else if (est && est.days < 7) out.push(['alert', `Doorbell battery runs out in about ${Math.max(1, Math.round(est.days))} days`, 'warning', `Battery: ${Math.max(1, Math.round(est.days))} days left`, 'Doorbell']);
    const base = S().get(c.baseConnected);
    if (base && base.state === 'off' && Date.now() - Date.parse(base.last_changed) > 120e3) out.push(['alert', 'Eufy HomeBase is disconnected', 'critical', 'Disconnected', 'HomeBase']);
    return out;
  }

  // ── Ring alert ──
  function showRing() {
    if (win() && win().open) win().close();   // the alert would be behind it
    const el = document.getElementById('doorbell-alert');
    const c = cfg();
    el.innerHTML = `
      <div class="ring-card" role="alertdialog" aria-labelledby="ring-title">
        <p id="ring-title" class="ring-title">${icon('alert')}Someone's at the ${esc((c.name || 'front door').toLowerCase())}</p>
        <p class="sub">${time(Date.now())}</p>
        <div class="ring-pic">${imgTag('', 'Picture from the doorbell')}</div>
        <div class="ring-actions">
          <button class="btn" data-doorbell-live>${icon('tv')}Live view</button>
          <button class="btn ghost" data-doorbell-dismiss>Dismiss</button>
        </div>
      </div>`;
    el.hidden = false;
    clearTimeout(alertTimer);
    alertTimer = setTimeout(hideRing, 90 * 1000);
    // The event picture lands a moment after the ring; refresh it
    setTimeout(() => { const box = el.querySelector('.ring-pic'); const u = pictureUrl(); if (!box || !u) return; const img = box.querySelector('img'); if (img) img.src = u; else box.innerHTML = `<img src="${esc(u)}" alt="Picture from the doorbell">`; }, 4000);
  }
  // On a ring, start waking the doorbell straight away so "Live view" opens quickly.
  // If nobody opens it within a minute, let it go back to sleep.
  function prewarm() {
    if (cfg().prewarmOnRing === false || S().mode !== 'live' || p2pStarted) return;
    startP2P().catch(() => {});
    clearTimeout(prewarmTimer);
    prewarmTimer = setTimeout(() => { if (!document.getElementById('doorbell-live').open) stopP2P(); }, 60000);
  }
  function hideRing() { const el = document.getElementById('doorbell-alert'); if (el) { el.hidden = true; el.innerHTML = ''; } }

  // ── Live view ──
  let hls = null;
  let p2pStarted = false;
  let liveReached = false;   // video actually played this session
  let prewarmTimer = null;
  function stopP2P() {
    const c = cfg();
    clearTimeout(prewarmTimer);
    if (p2pStarted && c.streamService && S().mode === 'live') HD.ha.callService(c.streamService, 'stop_p2p_livestream', { entity_id: c.camera }).catch(() => {});
    p2pStarted = false;
  }
  // Leaving the live view: keep a picture of what it showed, then let the doorbell sleep
  function endLive() {
    if (liveReached && p2pStarted && S().mode === 'live') { liveReached = false; grabFrame().finally(stopP2P); }
    else stopP2P();
  }
  // go2rtc add-on: where the Eufy integration publishes the doorbell's video. Found once
  // (the add-on through the Supervisor, the stream by listing go2rtc's streams through the
  // add-on's ingress); config.doorbell.go2rtcStream picks one if go2rtc has several.
  let g2 = null; let g2At = 0;
  async function go2rtc() {
    if (g2 && Date.now() - g2At < 3600e3) return g2;
    if (g2 === false && Date.now() - g2At < 300e3) return false;
    g2At = Date.now(); g2 = false;
    try {
      const c = cfg();
      const a = await HD.ha.addon((x) => /go2rtc/i.test(`${x.slug} ${x.name}`) && x.state === 'started');
      if (!a) return g2;
      const info = await HD.ha.addonInfo(a.slug);
      if (!info || !info.ingress_entry) return g2;
      const r = await fetch(`${HD.ha.baseUrl()}${info.ingress_entry}/api/streams`, { credentials: 'include' });
      const names = Object.keys(await r.json());
      const src = c.go2rtcStream || (names.length === 1 ? names[0] : names.find((n) => /^T82/i.test(n)));
      if (src) g2 = { ws: `${HD.ha.baseUrl().replace(/^http/, 'ws')}${info.ingress_entry}/api/ws?src=${encodeURIComponent(src)}` };
    } catch (e) { console.warn('go2rtc not available for the doorbell', e); }
    return g2;
  }

  // go2rtc's MSE player: fragmented MP4 over a WebSocket into a MediaSource, kept at the
  // live edge. ManagedMediaSource is the iPad/iPhone (Safari 17+) version of MediaSource.
  const MSClass = () => window.ManagedMediaSource || window.MediaSource;
  function mse(video, url, on) {
    const MS = MSClass();
    const ms = new MS();
    video.disableRemotePlayback = true;   // ManagedMediaSource needs this
    video.src = URL.createObjectURL(ms);
    const ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
    const queue = []; let sb = null; let closed = false;
    const codecs = ['avc1.640029', 'avc1.64002A', 'avc1.640033', 'hvc1.1.6.L153.B0', 'mp4a.40.2', 'mp4a.40.5', 'flac', 'opus']
      .filter((c) => MS.isTypeSupported(`video/mp4; codecs="${c}"`)).join(',');
    function pump() {
      if (!sb || sb.updating || closed) return;
      try {
        const b = sb.buffered;
        if (b.length && b.end(b.length - 1) - b.start(0) > 30) { sb.remove(b.start(0), b.end(b.length - 1) - 8); return; }
        if (queue.length) sb.appendBuffer(queue.shift());
        if (b.length) { const end = b.end(b.length - 1); if (end - video.currentTime > 3) video.currentTime = Math.max(0, end - 0.6); }
      } catch (e) { queue.length = 0; }
    }
    ws.onopen = () => ws.send(JSON.stringify({ type: 'mse', value: codecs }));
    ws.onmessage = (m) => {
      if (typeof m.data === 'string') {
        let msg = {}; try { msg = JSON.parse(m.data); } catch (e) { /* not ours */ }
        if (msg.type === 'mse') {
          const add = () => { if (closed) return; sb = ms.addSourceBuffer(msg.value); sb.mode = 'segments'; sb.addEventListener('updateend', pump); pump(); };
          if (ms.readyState === 'open') add(); else ms.addEventListener('sourceopen', add, { once: true });
        } else if (msg.type === 'error') on.error(new Error(msg.value), /connection refused|no such|not found/i.test(msg.value));
        return;
      }
      queue.push(m.data); pump(); on.data();
    };
    ws.onclose = () => { if (!closed) on.closed(); };
    return { close() { closed = true; try { ws.close(); } catch (e) { /* gone */ } try { if (ms.readyState === 'open') ms.endOfStream(); } catch (e) { /* gone */ } } };
  }

  // Live view. The S220 wakes in 3–5 s and video follows a few seconds later. Eufy ends a
  // battery doorbell's live view after about a minute, so while this is open it's
  // restarted automatically (a few times, then it asks you to tap to carry on).
  let session = 0;
  async function openLive() {
    hideRing(); clearTimeout(prewarmTimer); liveReached = false;
    teardown(); clearInterval(snapTimer);
    const my = ++session;
    const dlg = document.getElementById('doorbell-live');
    const c = cfg();
    dlg.innerHTML = `
      <div class="live-head"><h2>${esc(c.name || 'Front door')}</h2><button class="btn ghost" data-doorbell-close>Close</button></div>
      <div class="live-body"><video id="door-video" playsinline muted autoplay poster="${esc(pictureUrl() || '')}"></video>
      <p class="sub" id="live-status">Waking the doorbell… Streaming uses a little of its battery.</p></div>`;
    if (!dlg.open) dlg.showModal();
    if (S().mode !== 'live') { dlg.querySelector('#live-status').textContent = 'Live view needs a connection to Home Assistant.'; return; }
    const video = dlg.querySelector('#door-video');
    const status = dlg.querySelector('#live-status');
    const t0 = Date.now();
    const secs = () => `${Math.round((Date.now() - t0) / 1000)} s`;
    const still = () => dlg.open && my === session;
    try {
      const [g, awake] = await Promise.all([go2rtc(), c.streamService ? wake(40000) : Promise.resolve(true)]);
      if (!still()) return;
      if (!awake) throw new Error("the doorbell didn't wake up");
      status.textContent = `Doorbell awake after ${secs()}. Starting video…`;
      if (g && MSClass()) playGo2rtc(dlg, video, status, g, secs, still);
      else await playHls(dlg, video, status, c, secs, still);
    } catch (e) {
      if (!still()) return;
      status.textContent = `Couldn't start live video (${e.message}).`;
      startSnapshotFallback(dlg, status);
    }
  }

  let player = null; let keepAlive = null;
  function playGo2rtc(dlg, video, status, g, secs, still) {
    const c = cfg();
    let live = false; let everLive = false; let restarts = 0; let waking = false; let tries = 0; let retryTimer = null; let idleTimer = null;
    // The Eufy integration opens the feed go2rtc reads from a few seconds after the doorbell
    // reports "streaming"; until then go2rtc says "connection refused", so keep trying.
    // (If nothing reads the stream within ~10 s the doorbell gives up, hence the short gaps.)
    const connect = () => {
      clearTimeout(retryTimer);
      if (player) player.close();
      player = mse(video, g.ws, {
        data() { tries = 0; if (!live) video.play().catch(() => {}); },
        error(e, notYet) {
          if (!still()) return;
          if (notYet) {
            // The doorbell's video isn't in go2rtc (yet, or any more): keep trying while it
            // streams; otherwise wait for it to stream again (handled below)
            if (tries++ < 20 && S().state(c.camera) === 'streaming') retryTimer = setTimeout(() => { retryTimer = null; if (still()) connect(); }, 700);
            else status.textContent = 'Waiting for the doorbell…';
            return;
          }
          status.textContent = `Video error: ${e.message}`;
        },
        closed() { if (still() && !waking && !retryTimer) status.textContent = 'Video connection closed. Close and try again.'; },
      });
    };
    video.addEventListener('timeupdate', () => {
      if (!live && video.currentTime > 0) {
        live = true; liveReached = true;
        status.textContent = everLive ? 'Live again. The doorbell keeps dropping the video (weak Wi-Fi), so expect short pauses.' : `Live (took ${secs()}). Close this when you’re done to save the doorbell’s battery.`;
        everLive = true;
      }
    });
    connect();
    // The doorbell drops its stream every so often (after about a minute at best, after a few
    // seconds on a weak Wi-Fi link). While this is open: when it streams again, reconnect the
    // video; when it's gone idle, give the integration a moment to restart it itself, then
    // wake it (a few times, then ask before carrying on).
    if (keepAlive) keepAlive();
    let prev = S().state(c.camera);
    keepAlive = S().on((id) => {
      if (id !== c.camera || !still()) return;
      const now = S().state(c.camera); const was = prev; prev = now;
      if (now === was) return;   // attribute updates only
      if (now === 'streaming') { clearTimeout(idleTimer); idleTimer = null; if (!waking) { live = false; tries = 0; connect(); } return; }
      if (waking || idleTimer) return;
      status.textContent = 'The doorbell dropped the video. Reconnecting…';
      idleTimer = setTimeout(async () => {
        idleTimer = null;
        if (!still() || S().state(c.camera) === 'streaming') return;
        if (restarts >= 4) { status.innerHTML = 'Live view paused to save the doorbell’s battery. <button class="btn ghost" data-doorbell-live>Carry on watching</button>'; return; }
        restarts++; waking = true;
        const ok = await wake(40000).catch(() => false);
        waking = false;
        if (!still()) return;
        if (ok) { live = false; tries = 0; connect(); } else status.textContent = "The doorbell didn't wake up again. Close and try again.";
      }, 2500);
    });
    setTimeout(() => { if (!everLive && still()) { clearTimeout(retryTimer); clearTimeout(idleTimer); status.textContent = 'No video yet.'; startSnapshotFallback(dlg, status); } }, 40000);
  }

  // Home Assistant's own stream (HLS): the fallback. Slower, and HA's stream worker often
  // asks go2rtc for the video before it's there and then waits 10 s to try again.
  async function playHls(dlg, video, status, c, secs, still) {
    let url = null; let lastErr = null;
    for (let i = 0; i < 20 && !url && still(); i++) {
      try { ({ url } = await HD.ha.callWS({ type: 'camera/stream', entity_id: c.camera, format: 'hls' })); } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 1000)); }
    }
    if (!still()) return;
    if (!url) throw lastErr || new Error('the doorbell did not start streaming');
    const src = `${HD.ha.baseUrl()}${url}`;
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      let tries = 0;
      video.addEventListener('error', () => { if (still() && tries++ < 5) setTimeout(() => { video.src = src; video.play().catch(() => {}); }, 3000); });
      video.src = src;
    } else {
      if (!window.Hls) await loadScript('vendor/hls.min.js');   // bundled with the add-on
      if (!still()) return;
      let retries = 0;
      hls = new window.Hls({
        lowLatencyMode: true, liveSyncDurationCount: 1, maxLiveSyncPlaybackRate: 1.5,
        manifestLoadingTimeOut: 30000, manifestLoadingMaxRetry: 6, manifestLoadingRetryDelay: 2000,
        levelLoadingTimeOut: 30000, levelLoadingMaxRetry: 6,
        fragLoadingTimeOut: 30000, fragLoadingMaxRetry: 6,
      });
      hls.loadSource(src); hls.attachMedia(video);
      hls.on(window.Hls.Events.ERROR, (_, d) => {
        if (!d.fatal || !hls) return;
        if (d.type === window.Hls.ErrorTypes.NETWORK_ERROR && retries++ < 5) { setTimeout(() => hls && hls.startLoad(), 3000); return; }
        if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR) { hls.recoverMediaError(); return; }
        status.textContent = 'The stream stopped. Close and try again.';
      });
    }
    let live = false;
    video.addEventListener('timeupdate', () => {
      if (!live && video.currentTime > 0) { live = true; liveReached = true; status.textContent = `Live (took ${secs()}). Close this when you’re done to save the doorbell’s battery.`; }
    });
    setTimeout(() => { if (!live && still()) { status.textContent = 'No video yet.'; startSnapshotFallback(dlg, status); } }, 45000);
  }

  // While the doorbell is awake its picture refreshes; show that every 2 s instead of video
  let snapTimer = null;
  function startSnapshotFallback(dlg, status) {
    const c = cfg();
    const cam = S().get(c.camera); const img = S().get(c.image);
    const camPic = cam && cam.attributes.entity_picture;
    const evtPic = img && img.attributes.entity_picture;
    if (!camPic && !evtPic) return;
    const body = dlg.querySelector('.live-body');
    if (hls) { hls.destroy(); hls = null; }
    if (player) { player.close(); player = null; }
    const video = body.querySelector('video');
    if (video) video.replaceWith(Object.assign(document.createElement('img'), { className: 'live-snap', alt: 'Doorbell picture, refreshing' }));
    const el = body.querySelector('.live-snap');
    const withQ = (p, k, v) => `${HD.ha.baseUrl()}${p}${p.includes('?') ? '&' : '?'}${k}=${v}`;
    // The camera's picture 500s on a battery doorbell that isn't streaming; fall back to the event image
    // Wait for one picture to arrive (or fail) before asking for the next: on a slow Home
    // Assistant a new request every 2 s abandons each one before it finishes. Stuck for 10 s → ask again.
    let asked = 0;
    el.onload = () => { asked = 0; };
    el.onerror = () => {
      if (evtPic && !el.src.includes(evtPic.split('?')[0])) { asked = Date.now(); el.src = withQ(evtPic, 't', Date.now()); } else asked = 0;
    };
    const tick = () => {
      if (asked && Date.now() - asked < 10000) return;
      asked = Date.now();
      el.src = camPic ? withQ(camPic, 't', Date.now()) : withQ(evtPic, 't', Date.now());
    };
    tick(); clearInterval(snapTimer); snapTimer = setInterval(tick, 2000);
    status.textContent = `${status.textContent} Showing the doorbell's picture, refreshed every 2 seconds, instead.`.trim();
  }

  function teardown() {
    session++;
    if (hls) { hls.destroy(); hls = null; }
    if (player) { player.close(); player = null; }
    if (keepAlive) { keepAlive(); keepAlive = null; }
  }
  function closeLive() {
    const dlg = document.getElementById('doorbell-live');
    teardown();
    const v = dlg.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    endLive(); clearInterval(snapTimer);
    dlg.close(); dlg.innerHTML = '';
  }
  function loadScript(src) {
    return new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('video player failed to load')); document.head.appendChild(s); });
  }

  function init() {
    if (!cfg()) return;
    document.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-door]')) openWindow();
      else if (ev.target.closest('[data-doorbell-live]')) openLive();
      else if (ev.target.closest('[data-doorbell-dismiss]')) hideRing();
      else if (ev.target.closest('[data-doorbell-close]')) closeLive();
      else if (ev.target.closest('[data-doorbell-refresh]')) refreshPicture();
      else if (ev.target.closest('[data-ring-del]')) deleteRing(Number(ev.target.closest('[data-ring-del]').dataset.ringDel));
      else if (ev.target.closest('[data-ring-view]')) viewRing(Number(ev.target.closest('[data-ring-view]').dataset.ringView));
    });
    document.getElementById('doorbell-live').addEventListener('close', () => { teardown(); endLive(); clearInterval(snapTimer); });
    // Don't leave the doorbell streaming if the page is closed mid-view
    window.addEventListener('pagehide', stopP2P);
    S().on((id) => {
      const c = cfg();
      if (id === c.ringing && S().state(c.ringing) === 'on') { last.ring = Date.now(); showRing(); prewarm(); setTimeout(loadRings, 30e3); setTimeout(loadRings, 90e3); }
      else if (id === c.person && S().state(c.person) === 'on') { last.person = Date.now(); if (document.getElementById('doorbell-alert').hidden) HD.app.toast(`Person at the ${(c.name || 'front door').toLowerCase()}`); }
      else if (id === c.motion && S().state(c.motion) === 'on') last.motion = Date.now();
    });
    // One background refresh at a time: the next is skipped while the last is still waiting
    let refreshing15 = false;
    const refreshAll = () => {
      if (refreshing15) return;
      refreshing15 = true;
      Promise.all([loadHistory(), loadBatteryTrend(), loadRings()]).finally(() => { refreshing15 = false; });
    };
    refreshAll();
    setInterval(() => { if (!document.hidden) refreshAll(); }, 15 * 60 * 1000);
  }

  HD.doorbell = { init, cardHtml, draw, alerts };
})();
