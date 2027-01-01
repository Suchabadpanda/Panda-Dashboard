/*
 * Health of the two boxes the house runs on (Devices page): Home Assistant and the NAS.
 *
 * Home Assistant: processor and memory of the whole machine (the figures behind Settings →
 * System → Hardware, every few seconds while the page is open), storage, updates waiting,
 * repairs, last and next backup, and how long it's been running. Needs an administrator;
 * other users see the parts that don't.
 *
 * NAS: Synology DSM integration. Found by itself from sensor.<id>_volume_1_status, or set
 * config.nas = { name, id, warm (65 °C), hot (75 °C), driveWarm (50 °C), driveHot (60 °C) };
 * nas: false leaves it out. warm/hot colour the temperatures; they're ours, not Synology's.
 * Trouble with a volume or a drive, or a hot NAS, also goes to Attention on Home.
 */
window.HD = window.HD || {};

(function () {
  const { esc, icon, ago, until } = HD.u;
  const S = () => HD.store;
  const seen = (id) => S().get(id) && S().available(id);
  const read = (id) => (seen(id) ? S().state(id) : null);

  // ── NAS ──
  function nas() {
    const c = HD.config.nas; if (c === false) return null;
    let id = c && c.id;
    if (!id) { const hit = Object.keys(S().states).find((x) => /^sensor\..+_volume_1_status$/.test(x)); id = hit && hit.slice(7, -16); }
    return id ? { name: 'NAS', warm: 65, hot: 75, driveWarm: 50, driveHot: 60, ...(c || {}), id } : null;
  }
  const numbered = (id, what, tail) => Array.from({ length: 12 }, (_, i) => i + 1).filter((n) => S().get(`sensor.${id}_${what}_${n}_${tail}`));
  const NAS_WORDS = { normal: 'Normal', not_use: 'Not in use', initialized: 'Ready', degrade: 'Degraded', crashed: 'Crashed', background: 'Busy', repairing: 'Repairing' };
  const word = (s) => NAS_WORDS[s] || HD.u.cap(String(s).replace(/_/g, ' '));
  const level = (v, warm, hot) => (v == null ? '' : v >= hot ? 'bad' : v >= warm ? 'mid' : '');

  // Things wrong: [text, level]; level 'critical' | 'warning' | 'info'
  function nasIssues(c) {
    const out = [];
    numbered(c.id, 'volume', 'status').forEach((n) => {
      const s = read(`sensor.${c.id}_volume_${n}_status`);
      if (s && s !== 'normal') out.push([`Volume ${n}: ${word(s).toLowerCase()}`, /crash|degrade/.test(s) ? 'critical' : 'warning']);
    });
    numbered(c.id, 'drive', 'status').forEach((n) => {
      const s = read(`sensor.${c.id}_drive_${n}_status`); const on = (k) => read(`binary_sensor.${c.id}_drive_${n}_${k}`) === 'on';
      if (s && !['normal', 'not_use', 'initialized'].includes(s)) out.push([`Drive ${n}: ${word(s).toLowerCase()}`, 'critical']);
      if (on('exceeded_max_bad_sectors')) out.push([`Drive ${n} has too many bad sectors: replace it`, 'critical']);
      if (on('below_min_remaining_life')) out.push([`Drive ${n} is near the end of its life`, 'warning']);
      const t = S().num(`sensor.${c.id}_drive_${n}_temperature`);
      if (level(t, c.driveWarm, c.driveHot)) out.push([`Drive ${n} is ${t >= c.driveHot ? 'hot' : 'warm'}: ${Math.round(t)}°`, t >= c.driveHot ? 'warning' : 'info']);
    });
    const t = S().num(`sensor.${c.id}_temperature`);
    if (level(t, c.warm, c.hot)) out.push([`Running ${t >= c.hot ? 'hot' : 'warm'}: ${Math.round(t)}°`, t >= c.hot ? 'warning' : 'info']);
    if (read(`binary_sensor.${c.id}_security_status`) === 'on') out.push(['Security Advisor found a problem', 'warning']);
    if (read(`update.${c.id}_dsm_update`) === 'on') out.push(['DSM update available', 'info']);
    return out;
  }
  // On Home: only what needs doing something about
  function alerts() {
    const c = nas(); if (!c) return [];
    return nasIssues(c).filter(([, l]) => l !== 'info').map(([t, l]) => ['server', `${c.name}: ${t.charAt(0).toLowerCase()}${t.slice(1)}`, l, t, c.name]);
  }

  // ── Home Assistant ──
  let sys = null; let sysAt = 0; let stop = null; let asking = false;
  let box = null; let boxAt = 0;
  const showing = () => !!document.getElementById('devices');
  // Processor and memory, followed only while the page is on screen
  async function follow() {
    if (stop && Date.now() - sysAt > 60e3) { stop(); stop = null; }   // gone quiet, e.g. after a reconnect
    if (stop || asking || S().mode !== 'live') return;
    asking = true; sysAt = Date.now(); let n = 0;
    try {
      const end = await HD.ha.subscribe({ type: 'hardware/subscribe_system_status' }, (e) => {
        sysAt = Date.now();
        if (!showing()) { if (stop) { stop(); stop = null; } return; }
        n += 1; if (n === 1) e = { ...e, cpu_percent: null };   // the first has no processor figure yet (0)
        sys = e; HD.app.refresh();
      });
      stop = end;
    } catch (e) { stop = () => {}; sysAt = Date.now() + 30 * 60e3; }   // not an administrator: leave it
    finally { asking = false; }
  }
  // Storage, boot time and repairs, from the Supervisor: slow to answer, so every 30 min
  async function load() {
    if (S().mode === 'demo') { ({ sys, box } = HD.demo.health); return; }
    follow();
    if (S().mode !== 'live' || Date.now() - boxAt < 30 * 60e3) return;
    boxAt = Date.now();
    const ask = (endpoint) => HD.ha.callWS({ type: 'supervisor/api', endpoint, method: 'get' }).catch(() => null);
    const [h, r] = await Promise.all([ask('/host/info'), ask('/resolution/info')]);
    box = {
      disk: h && h.disk_total ? { total: h.disk_total, used: h.disk_used, free: h.disk_free } : null,
      boot: h && h.boot_timestamp ? h.boot_timestamp / 1000 : null,
      issues: r ? (r.issues || []).length : null, unhealthy: r ? r.unhealthy || [] : [],
    };
    if (showing()) HD.app.refresh();
  }
  const isNas = (id) => { const c = nas(); return !!c && id.includes(c.id); };
  function updates() {
    return Object.keys(S().states).filter((id) => id.startsWith('update.') && !isNas(id) && read(id) === 'on')
      .map((id) => { const a = S().get(id).attributes; return `${(a.title || a.friendly_name || id).replace(/ update$/i, '')}${a.latest_version ? ` ${a.latest_version}` : ''}`; });
  }
  function haIssues() {
    const out = []; const d = HD.config.devices || {};
    if (box && box.unhealthy.length) out.push(['Home Assistant reports it is unhealthy', 'critical']);
    if (box && box.disk && box.disk.free < 6) out.push([`Storage is getting full: ${box.disk.free.toFixed(1)} GB free`, box.disk.free < 3 ? 'critical' : 'warning']);
    const b = S().state(d.backupLast); if (b && Date.now() - Date.parse(b) > 8 * 864e5) out.push([`The last backup was ${ago(b)}`, 'warning']);
    if (sys && sys.memory_used_percent >= 90) out.push([`Memory is ${Math.round(sys.memory_used_percent)}% used`, 'warning']);
    if (box && box.issues) out.push([`${box.issues} ${box.issues === 1 ? 'repair' : 'repairs'} waiting in Settings`, 'info']);
    const u = updates(); if (u.length) out.push([`${u.length === 1 ? 'Update' : `${u.length} updates`} available: ${u.join(', ')}`, 'info']);
    return out;
  }

  // ── Cards ──
  const dial = (label, v, text, small, cls = '') => `<div class="dial ${cls}">${HD.card.ring(v, `<b>${text}</b>${small ? `<small>${small}</small>` : ''}`)}<span>${label}</span></div>`;
  function pill(issues) {
    const l = issues.map((x) => x[1]);
    return l.includes('critical') ? '<span class="hl-pill bad">Problem</span>' : l.includes('warning') ? '<span class="hl-pill mid">Check</span>' : '<span class="hl-pill">Healthy</span>';
  }
  const notes = (issues) => (issues.length ? `<ul class="hl-notes">${issues.map(([t, l]) => `<li class="${l}">${icon(l === 'info' ? 'update' : 'alert')}<span>${esc(t)}</span></li>`).join('')}</ul>` : '');
  const upFor = (ms) => { const h = ms / 3600e3; return h < 48 ? `${Math.round(h)} h` : `${Math.floor(h / 24)} days`; };

  function haHtml() {
    const d = HD.config.devices || {}; const issues = haIssues(); const disk = box && box.disk;
    const pct = (v) => (v == null ? '…' : `${Math.round(v)}%`);
    const last = S().state(d.backupLast); const next = S().state(d.backupNext);
    return `<section class="panel hl-panel"><header><h2>${icon('house')}Home Assistant</h2>${pill(issues)}</header>
      ${sys || disk ? `<div class="dials">
        ${sys ? dial('Processor', sys.cpu_percent, pct(sys.cpu_percent), '', level(sys.cpu_percent, 85, 95)) : ''}
        ${sys ? dial('Memory', sys.memory_used_percent, pct(sys.memory_used_percent), `of ${((sys.memory_used_mb + sys.memory_free_mb) / 1024).toFixed(1)} GB`, level(sys.memory_used_percent, 80, 90)) : ''}
        ${disk ? dial('Storage', (disk.used / disk.total) * 100, pct((disk.used / disk.total) * 100), `${disk.free.toFixed(1)} GB free`, disk.free < 3 ? 'bad' : disk.free < 6 ? 'mid' : '') : ''}
      </div>` : ''}${notes(issues)}
      ${HD.card.facts([last && !issues.some(([t]) => /last backup/.test(t)) ? ['check', `Backed up ${ago(last)}`, 'ok'] : null, next ? ['calendar', `Next backup ${until(next)}`] : null, box && box.boot ? ['clock', `Running for ${upFor(HD.u.now() - box.boot)}`] : null])}</section>`;
  }
  function nasHtml() {
    const c = nas(); if (!c) return '';
    const n = (k) => S().num(`sensor.${c.id}_${k}`); const issues = nasIssues(c);
    if (!seen(`sensor.${c.id}_volume_1_status`)) return `<section class="panel hl-panel"><header><h2>${icon('server')}${esc(c.name)}</h2><span class="hl-pill off">Offline</span></header><p class="note">Home Assistant can't reach it.</p></section>`;
    const t = n('temperature'); const cpu = n('cpu_utilisation_total') ?? n('cpu_utilization_total'); const mem = n('memory_usage_real');
    // Used space comes in whichever unit Home Assistant shows it in
    const size = (id) => { const v = S().num(id); return v == null ? '' : `${v < 10 ? v.toFixed(2) : Math.round(v)} ${esc(S().attr(id, 'unit_of_measurement') || '')} used`; };
    const good = (s) => ['normal', 'not_use', 'initialized'].includes(s);
    // How full volume 1 is, where the integration gives a percentage; else each volume's used space
    const full = (() => { const id = `sensor.${c.id}_volume_1_volume_used`; return S().attr(id, 'unit_of_measurement') === '%' ? S().num(id) : null; })();
    const vols = numbered(c.id, 'volume', 'status').map((i) => { const s = read(`sensor.${c.id}_volume_${i}_status`);
      return [s === 'normal' ? 'check' : 'alert', [`Volume ${i}`, s === 'normal' ? '' : s ? word(s).toLowerCase() : 'unknown', size(`sensor.${c.id}_volume_${i}_used_space`)].filter(Boolean).join(', '), s === 'normal' ? 'ok' : 'bad']; });
    const drives = numbered(c.id, 'drive', 'status').map((i) => { const s = read(`sensor.${c.id}_drive_${i}_status`); const dt = n(`drive_${i}_temperature`); const lvl = level(dt, c.driveWarm, c.driveHot);
      return `<li class="${!good(s) ? 'bad' : lvl} ${s === 'not_use' ? 'idle' : ''}" title="${esc(`Drive ${i}: ${s ? word(s) : 'unknown'}`)}"><span>Drive ${i}</span><b>${dt == null ? '–' : `${Math.round(dt)}°`}</b><small>${s ? word(s) : 'Unknown'}</small></li>`; });
    return `<section class="panel hl-panel"><header><h2>${icon('server')}${esc(c.name)}</h2>${pill(issues)}</header>
      <div class="dials">
        ${dial('Processor', cpu, cpu == null ? '–' : `${Math.round(cpu)}%`)}
        ${dial('Memory', mem, mem == null ? '–' : `${Math.round(mem)}%`, '', level(mem, 85, 95))}
        ${full != null ? dial('Storage', full, `${Math.round(full)}%`, '', level(full, 85, 95)) : ''}
        ${dial('Temperature', t, t == null ? '–' : `${Math.round(t)}°`, '', level(t, c.warm, c.hot))}
      </div>${notes(issues)}
      ${drives.length ? `<ul class="bays">${drives.join('')}</ul>` : ''}${HD.card.facts(vols)}</section>`;
  }

  // The NAS's own entities, and every update entity Home Assistant has (known by the time
  // ha.js asks, just after it has read all states once)
  const extraIds = () => { const c = nas(); return Object.keys(S().states).filter((id) => id.startsWith('update.') || (c && new RegExp(`^(sensor|binary_sensor)\\.${c.id}_`).test(id))); };

  HD.health = { load, haHtml, nasHtml, alerts, extraIds };
})();
