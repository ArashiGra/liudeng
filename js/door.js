import { doorPanels } from '../engine/lamps.js';
import { SHOP, fmt } from '../engine/shop.js';
import { esc, put, calm } from './ui.js';

// 門口燈牌:整個螢幕就是那鍋湯的顏色,夜裡亮到巷口看得見。舊手機、平板或電視全螢幕打開就能用。
export function mountDoor(el, store) {
  el.innerHTML = '<div class="door"><img class="d-pot" alt=""><div class="d-copy"><div class="d-text"></div><div class="d-foot"></div></div><div class="d-id"></div><div class="d-qr" hidden></div></div>';
  const root = el.firstChild; const [img, copy, id, code] = root.children; const [text, foot] = copy.children; let i = 0; let was = '';
  if (store.mode === 'server' && window.qrcode) { const q = window.qrcode(0, 'M'); q.addData(`${location.origin}${location.pathname}#guest`); q.make(); code.innerHTML = `${q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}<span>掃碼詢問留位</span>`; code.hidden = false; }
  const draw = () => {
    const s = store.state; const ps = doorPanels(s); const p = ps[i % ps.length]; const lamp = s.lamps.find((l) => l.id === p.id);
    const kind = p.kind === 'off' ? 'off' : p.kind === 'soup' ? p.broth : lamp?.broth ?? 'mongol'; const key = `${kind}${p.big.join('')}`;
    root.dataset.kind = kind; if (img.dataset.k !== kind) { img.dataset.k = kind; img.src = `art/pot-${kind}.webp`; }
    put(text, p.big.map((b) => `<b style="--n:${Math.max(3, [...b].length)}">${esc(b)}</b>`).join('')); if (was !== key) { was = key; if (!calm) { root.classList.remove('turn'); void root.offsetWidth; root.classList.add('turn'); } }
    put(foot, `<p>${esc(p.small)}${p.foot ? `<br>${esc(p.foot)}` : ''}</p>`);
    put(id, s.open && p.kind !== 'off' ? `<b>${SHOP.name}</b><span>藥膳火鍋，一人一鍋 ${SHOP.priceFrom} 元起，開到 ${fmt(s.close)}</span>` : `<b>${SHOP.name}</b><span>藥膳火鍋，17:00 到 01:00，週三公休</span>`);
  };
  const off = store.on(draw); const t = setInterval(() => { i += 1; draw(); }, 6000); draw();
  return () => { off(); clearInterval(t); };
}
