/*
 * The pieces the cards on Devices are made of, so they read as one family.
 *   HD.card.ring(v, inner, cls)   a ring filled to v% (null: an empty one) around what's inside
 *   HD.card.facts([[icon, text, cls]])   short facts in a row; cls 'ok' | 'low' | 'bad' for a state
 *   HD.card.fold(key, label, html, keep)   a part that opens on a tap; keep: remembered on this screen
 *   HD.card.appliance({ … })   dishwasher, washing machine, tumble dryer
 *   HD.card.left(ms)   '1 h 12 min'
 */
window.HD = window.HD || {};

(function () {
  const { esc, icon } = HD.u;

  const clamp = (v) => Math.max(0, Math.min(100, v));
  const ring = (v, inner, cls = '') => `<div class="ring ${cls}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="track" cx="50" cy="50" r="44"/>${v == null || v <= 0 ? '' : `<circle class="arc" cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="${clamp(v).toFixed(1)} 100"/>`}</svg><div>${inner}</div></div>`;

  const facts = (list) => { const l = list.filter(Boolean); return l.length ? `<ul class="facts">${l.map(([ic, text, cls = '']) => `<li class="${cls}">${icon(ic)}<span>${esc(text)}</span></li>`).join('')}</ul>` : ''; };

  const LS = 'hd.folds'; let open = {};
  try { open = JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { /* storage blocked */ }
  const isOpen = (key) => !!open[key];
  const fold = (key, label, html, keep) => (html ? `<div class="fold ${isOpen(key) ? 'open' : ''}"><button data-fold="${key}" ${keep ? 'data-keep' : ''} aria-expanded="${isOpen(key)}"><span>${label}</span>${icon('chevron-right')}</button>${isOpen(key) ? `<div>${html}</div>` : ''}</div>` : '');
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-fold]'); if (!b) return;
    const key = b.dataset.fold; open[key] = !open[key];
    // A programme picker is for now; more figures are a way of looking at the page
    if (b.hasAttribute('data-keep')) try { localStorage.setItem(LS, JSON.stringify({ [key]: open[key] })); } catch (e) { /* not kept */ }
    HD.views.devices.update();
    const again = document.querySelector(`[data-fold="${key}"]`); if (again) again.focus({ preventScroll: true });
  });

  const left = (ms) => { const m = Math.max(1, Math.round(ms / 60e3)); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };

  // tone: the appliance's colour. busy: it's part-way through. turning: its drum is going round.
  // big, sub: the state in large type and a line under it. pct: how far through. head: for the corner.
  function appliance({ cls = '', name, tone, ic, icCls = '', busy, turning, head, headCls = '', big, sub, pct, facts: f = [], warn = '', fold: more = '', actions = '', why = '' }) {
    return `<section class="panel apc ${busy ? 'busy' : ''} ${cls}" style="--tone:${tone}">
      <header><h2>${esc(name)}</h2><span class="hl-pill ${headCls || (busy ? 'on' : 'off')}">${esc(head)}</span></header>
      <div class="apc-main">
        ${ring(busy ? pct : null, `<span class="apc-icon ${icCls} ${turning ? 'running' : ''}">${icon(ic)}</span>${busy && pct != null ? `<b>${Math.round(pct)}%</b>` : ''}`)}
        <div><p class="apc-big">${esc(big)}</p>${sub ? `<p class="apc-sub">${esc(sub)}</p>` : ''}</div>
      </div>
      ${warn}${facts(f)}${more}
      <div class="apc-foot">${actions ? `<div class="dw-actions">${actions}</div>` : ''}${why ? `<p class="sub dw-why">${esc(why)}</p>` : ''}</div>
    </section>`;
  }

  HD.card = { ring, facts, fold, isOpen, appliance, left };
})();
