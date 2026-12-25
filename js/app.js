import { openStore } from './store.js';
import { mountBoss } from './boss.js';
import { mountGuest } from './guest.js';
import { mountDoor } from './door.js';
import { director, BEATS } from './show.js';
import { Scene } from './scene.js';
import { doorPanels } from '../engine/lamps.js';
import { SOURCES, BROTHS, fmt } from '../engine/shop.js';
import { esc, put, calm } from './ui.js';

const $ = (q) => document.querySelector(q);
const store = await openStore();
const view = $('#view'); const page = $('#page'); let off = null;

$('#sources').innerHTML = SOURCES.map((x) => `<li><p>${esc(x.text)}</p><cite>${x.url ? `<a href="${esc(x.url)}" rel="noopener">${esc(x.from)}</a>` : esc(x.from)}</cite></li>`).join('');
document.querySelectorAll('.dots').forEach((d) => { d.innerHTML = Array.from({ length: 40 }, (_, i) => `<i class="${i < Number(d.dataset.n) ? 'on' : ''}"></i>`).join(''); });

/* 開場:一片黑,點一下,湯亮了,魚游過來 */
const hero = new Scene($('#hero-scene'), { ambient: innerWidth < 700 ? 7 : 13 });
const KINDS = ['mongol', 'herbal', 'spicy']; let turnTo = -1;
const heroPots = () => {
  const w = hero.w ?? innerWidth; const h = hero.h ?? innerHeight; const [x, y, k] = w < 700 ? [0.4, 0.575, 0.42] : w < 1120 ? [0.33, 0.52, 0.355] : [0.37, 0.5, 0.245];
  const r = Math.min(0.355, (k * w) / h); const kind = KINDS[Math.max(0, turnTo)]; hero.setPots([{ id: kind, x, y, r, kind, on: turnTo >= 0 }]);
  Object.assign($('#ignite').style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${r * h * 2}px` });
  const o = $('.hero').getBoundingClientRect(); hero.keep = ['.hero h1', '.lede', '.top'].map((q) => { const e = $(q).getBoundingClientRect(); return [e.left - o.left - 34, e.top - o.top - 34, e.right - o.left + 34, e.bottom - o.top + 34]; });
};
hero.layout = heroPots; heroPots();
const ignite = () => { turnTo = (turnTo + 1) % 3; $('.hero').classList.add('lit'); $('.hero').dataset.kind = KINDS[turnTo]; const b = BROTHS[KINDS[turnTo]]; $('#ignite-t').textContent = b.name; $('#ignite').setAttribute('aria-label', `${b.name}，點一下換一鍋`); heroPots(); if (calm) hero.once(); };
$('#ignite').onclick = () => { clearTimeout(self); ignite(); }; const self = setTimeout(() => { if (turnTo < 0) ignite(); }, calm ? 0 : 5200); // 沒人點,過一會兒自己亮

/* 一晚的舞台 */
let boss; let guest; let show; let water;
function stage() {
  boss ??= mountBoss($('#s-boss'), store); guest ??= mountGuest($('#s-guest'), store);
  if (!water) { water = new Scene($('#stage-scene'), { ambient: innerWidth < 700 ? 5 : 9, onFrame: tags }); water.layout = scene; }
  if (store.mode !== 'demo' || show) return;
  const chips = $('#beats'); chips.innerHTML = BEATS.map((b, i) => (b.chip ? `<button data-k="${i}">${esc(b.chip)}</button>` : '')).join('');
  const btn = $('#play');
  show = director(store, {
    boss, guest,
    playing(on, end) { btn.textContent = on ? '暫停' : end ? '再看一次' : '播放這一晚'; btn.setAttribute('aria-pressed', String(on)); document.body.classList.toggle('playing', on); },
    beat(k) { const b = BEATS[k]; put($('#cap'), `<h2>${esc(b.cap[0])}</h2><p>${esc(b.cap[1])}</p>`); let at = 0; BEATS.forEach((x, i) => { if (x.chip && i <= k) at = i; }); chips.querySelectorAll('button').forEach((x) => { const on = Number(x.dataset.k) === at; x.setAttribute('aria-current', String(on)); if (on && !calm) x.parentElement.parentElement.scrollTo({ left: x.offsetLeft - 60, behavior: 'smooth' }); }); pane(b.who); },
    taken() { put($('#cap'), '<h2>換你了</h2><p>傳一句話留位，或點亮一鍋湯。</p>'); },
  });
  btn.onclick = () => show.toggle(); chips.onclick = (e) => { const b = e.target.closest('button'); if (b) show.jump(Number(b.dataset.k)); };
  $('#skip').onclick = () => { store.touch(); show.clock(10); };
  show.start();
}
const pane = (who) => { document.body.dataset.pane = who; document.querySelectorAll('#panes button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.p === who))); };
const keepOut = () => { if (!water) return; const o = $('.stage').getBoundingClientRect(); water.keep = ['.clock', '#shop-sign', '#cap', '.ctrl'].map((q) => { const e = $(q); const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return [b.left - o.left - 26, b.top - o.top - 26, b.right - o.left + 26, b.bottom - o.top + 26]; }); };
$('#panes').onclick = (e) => { const b = e.target.closest('button'); if (b) pane(b.dataset.p); }; pane('guest');

let turn = 0; setInterval(() => { turn += 1; scene(); }, 4600); const were = new Map();
function scene() {
  const s = store.state; const ps = doorPanels(s); const p = ps[turn % ps.length]; const el = $('#shop-sign');
  el.classList.toggle('dark', p.kind === 'off'); if (put(el, esc(p.big.join('，'))) && !calm) { el.classList.remove('turn'); void el.offsetWidth; el.classList.add('turn'); }
  put($('#clock'), fmt(s.now)); if (!water) return;
  const w = water.w ?? 1000; const h = water.h ?? 700; const wide = w >= 1120; const lit = s.lamps.filter((l) => l.status === 'lit').slice(0, 2).reverse(); const top = wide ? 120 : 108; const bot = h - (wide ? 312 : 254); // 鍋只佔時鐘與招牌字之間的空間
  const r = (Math.min((bot - top) / 2, wide ? (w - 764) * 0.27 : w * 0.3) / h) * (lit.length > 1 ? 0.72 : 1); const y = (top + bot) / 2 / h; const gap = (r * h * 1.12) / w;
  water.from = wide ? [(450 / h) * 4, 1.75] : [w < 700 ? 0.42 : 0.62, 3.35]; water.setPots(lit.length ? lit.map((l, i) => ({ id: l.id, kind: l.broth, on: true, r, y, x: 0.5 + (lit.length > 1 ? (i ? gap : -gap) : 0) })) : [{ id: 'idle', kind: 'mongol', on: false, r, y, x: 0.5 }]);
  $('.stage').classList.toggle('glow', lit.length > 0); $('.stage').style.setProperty('--gl', { mongol: '#f3cf8f', herbal: '#f08a2c', spicy: '#f0401f' }[lit[0]?.broth] ?? '#f3cf8f'); $('.stage').style.setProperty('--signy', `${(y + r) * h}px`);
  const go = s.slips.filter((x) => x.status === 'coming').slice(0, 4);
  for (const [id, code] of were) if (!go.some((x) => x.id === id)) { water.finish(id, s.slips.find((x) => x.id === id)?.status === 'here' ? 'home' : 'lost'); were.delete(id); void code; }
  go.forEach((x) => were.set(x.id, x.code)); const left = (x) => Math.max(0, x.at - s.now);
  water.setGuests([...go.map((x) => ({ id: x.id, pot: x.lampId, label: `${x.code}　${left(x) > 90 ? fmt(x.at) : left(x) ? `${left(x)} 分` : '已到時間'}`, k: 1 - Math.min(1, left(x) / Math.max(20, x.at - x.issued)) })), ...[...water.guests.values()].filter((g) => g.end)]);
  requestAnimationFrame(keepOut); if (calm) water.once();
}
function tags(w) {
  const box = $('#tags'); const live = [...w.guests.values()]; while (box.children.length < live.length) box.append(document.createElement('span')); while (box.children.length > live.length) box.lastChild.remove();
  live.forEach((g, i) => { const [x, y] = w.px(g.x, g.y); const e = box.children[i]; if (e.textContent !== g.label) e.textContent = g.label; e.style.transform = `translate(${x.toFixed(1)}px,${(y + 26).toFixed(1)}px) translateX(-50%)`; e.style.opacity = g.end ? 0 : Math.max(0, g.al); });
}
store.on(scene);

function route() {
  const h = location.hash.slice(1); off?.(); off = null; const solo = ['boss', 'guest', 'door'].includes(h) ? h : store.mode === 'server' && !h ? 'guest' : null;
  document.body.dataset.view = solo ?? 'page'; page.hidden = Boolean(solo); view.hidden = !solo; view.innerHTML = '';
  if (solo) { if (store.mode === 'demo' && !show) stage(); const m = { boss: mountBoss, guest: mountGuest, door: mountDoor }[solo](view, store); off = m.off ?? m; scrollTo(0, 0); if (store.mode === 'demo') view.insertAdjacentHTML(solo === 'door' ? 'beforeend' : 'afterbegin', '<a class="back" href="#top">示範畫面，回作品頁</a>'); } else { stage(); if (h) document.getElementById(h)?.scrollIntoView(); }
}
addEventListener('hashchange', route); route(); scene();
document.body.classList.add('ready');
