/*
 * Rooms view: the floor plan (lights and presence, temperatures, or the robot vacuum),
 * how balanced the house is around the comfort target, 24 hours of room temperatures
 * and the AC units. The hot water tank is on the Energy page.
 */
window.HD = window.HD || {};
HD.views = HD.views || {};

(function () {
  const { esc, temp, pct, icon } = HD.u;
  const S = () => HD.store;
  const ROOM_COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)', 'var(--s-grid)', '#3fb7c4', 'var(--s-solar)'];

  // Half-width of the comfort band on the 24 h chart (config.comfortBand, default 1 °C)
  const bandWidth = () => HD.config.comfortBand ?? 1;

  function rooms() { return HD.config.floors.flatMap((f) => f.rooms.map((r) => ({ ...r, floor: f.short }))); }

  function balanceHtml() {
    const target = HD.config.comfortTarget;
    const list = rooms().map((r) => ({ ...r, t: S().num(r.temp), h: S().num(r.hum) })).filter((r) => r.t != null);
    if (!list.length) return '<p class="empty">No room temperatures yet.</p>';
    const ts = list.map((r) => r.t);
    const spread = Math.max(...ts) - Math.min(...ts);
    const avg = ts.reduce((a, b) => a + b, 0) / ts.length;
    const [verdict, cls] = spread <= 1.5 ? ['Well balanced', ''] : spread <= 2.5 ? ['A little uneven', 'mid'] : ['Uneven', 'bad'];
    list.sort((a, b) => b.t - a.t);
    const warm = list[0]; const cool = list[list.length - 1];
    // Each room's bar grows from the target in the middle: left when cooler, right when warmer.
    // The ends are 3° away, further when a room is
    const reach = Math.max(3, ...ts.map((t) => Math.abs(t - target)));
    const row = (r) => {
      const d = r.t - target; const side = d < 0 ? 'cool' : 'warm'; const w = (Math.abs(d) / reach) * 50;
      return `<li><span class="floor-chip">${esc(r.floor)}</span><span class="name">${esc(r.name)}</span>
        <span class="off-target ${side}" role="img" aria-label="${Math.abs(d).toFixed(1)}° ${d < 0 ? 'below' : 'above'} target"><i style="width:${w.toFixed(1)}%"></i></span>
        <span class="t ${side}">${temp(r.t)}</span><span class="h">${icon('drop')}${pct(r.h)}</span></li>`;
    };
    return `
      <div class="balance-head">
        <p class="big">${spread.toFixed(1)}°</p>
        <div><span class="hl-pill ${cls}">${verdict}</span>
          <p>between ${esc(warm.name)} and ${esc(cool.name)}. Aim for 1–1.5°.</p></div>
      </div>
      <ol class="room-list">
        <li class="axis" aria-hidden="true"><span></span><span></span><span><em>${target}°</em></span></li>
        ${list.map(row).join('')}
      </ol>
      <p class="balance-avg"><span>House average <b>${temp(avg)}</b></span><span>Target <b>${target}°</b></span></p>`;
  }

  // Each line ends at the room's live reading (the statistics lag 5–10 minutes)
  let drawnAt = 0; let drawnKey = '';
  const liveKey = () => rooms().map((r) => (r.temp ? S().num(r.temp) : '')).join('|');
  function withLive(id, pts) {
    const now = S().num(id); if (now == null) return pts;
    return pts.concat([[HD.u.now(), now]]);
  }
  function drawCharts() {
    const d = HD.data.temps; if (!d) return;
    if (!document.getElementById('chart-temps')) return;
    drawnAt = Date.now(); drawnKey = liveKey();
    const list = rooms().filter((r) => r.temp && d[r.temp]);
    HD.chart.line(document.getElementById('chart-temps'), {
      label: 'Room temperatures, last 24 hours', height: 260, fill: true, band: [HD.config.comfortTarget - bandWidth(), HD.config.comfortTarget + bandWidth()],
      format: (v, tick) => (tick ? `${v}°` : `${v.toFixed(1)}°C`), xHours: 4,
      series: list.map((r, i) => ({ name: r.name, short: r.name.replace("'s room", ''), points: withLive(r.temp, d[r.temp]), color: ROOM_COLORS[i] })),
    });
  }

  let planMode = 'live';
  try { planMode = localStorage.getItem('hd.planMode') || 'live'; } catch (e) { /* storage blocked */ }
  function planHeader() {
    const vac = HD.vacuum && HD.vacuum.configured();
    if (planMode === 'vac' && !vac) planMode = 'live';
    const titles = { live: 'Around the house', temp: 'Room temperatures', vac: 'Robot vacuum' };
    return `<h2>${titles[planMode]}</h2>
      <div class="seg" role="group" aria-label="Floor plan shows">
        <button data-plan-mode="live" class="${planMode === 'live' ? 'on' : ''}">Lights</button>
        <button data-plan-mode="temp" class="${planMode === 'temp' ? 'on' : ''}">Temperature</button>
        ${vac ? `<button data-plan-mode="vac" class="${planMode === 'vac' ? 'on' : ''}">Vacuum</button>` : ''}
      </div>`;
  }

  // The Home vacuum tile opens Rooms on the vacuum plan
  document.addEventListener('click', (ev) => {
    const g = ev.target.closest('[data-plan-goto]'); if (!g) return;
    planMode = g.dataset.planGoto;
    try { localStorage.setItem('hd.planMode', planMode); } catch (e) { /* storage blocked */ }
  });

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-plan-mode]'); const head = document.getElementById('plan-head');
    if (!b || !head) return;
    planMode = b.dataset.planMode;
    try { localStorage.setItem('hd.planMode', planMode); } catch (e) { /* storage blocked */ }
    HD.u.setHTML(head, planHeader());
    HD.views.rooms.update();
  });

  HD.views.rooms = {
    title: 'Rooms',
    mount(root) {
      root.innerHTML = `
      <div class="panel-grid climate">
        ${HD.config.floorplan ? `<section class="panel wide plan-panel"><header id="plan-head">${planHeader()}</header><div id="climate-plan"></div></section>` : ''}
        <section class="panel"><header><h2>Balance</h2></header><div id="balance"></div></section>
        <section class="panel wide-2 temps-panel"><header><h2>Last 24 hours</h2><p>Band shows ${HD.config.comfortTarget}° ±${bandWidth()}°.</p></header><div id="chart-temps" class="chart-box fill"></div></section>
        ${HD.damp && HD.damp.enabled() ? '<section class="panel wide damp-panel"><header><h2>Damp and condensation</h2></header><div id="damp"></div></section>' : ''}
        <section class="panel wide ac-panel"><header><h2>Air conditioning</h2></header><div id="ac"></div></section>
      </div>`;
      this.update(); this.redraw();
    },
    update() {
      const b = document.getElementById('balance'); if (!b) return;
      HD.u.setHTML(b, balanceHtml());
      HD.u.setHTML(document.getElementById('plan-head'), planHeader());
      // The Dreame map <img> is kept so it only reloads when the map changes
      HD.u.setHTML(document.getElementById('climate-plan'), HD.plan.html(planMode), '.vac-map img');
      const ac = document.getElementById('ac'); if (HD.u.setHTML(ac, HD.ac.html())) HD.u.keepMoving(ac);
      const damp = document.getElementById('damp'); if (damp) HD.u.setHTML(damp, HD.damp.html());
      // Follow live readings, at most once a minute (several sensors report every few seconds)
      if (Date.now() - drawnAt > 60e3 && liveKey() !== drawnKey) drawCharts();
    },
    redraw: drawCharts,
  };
})();
