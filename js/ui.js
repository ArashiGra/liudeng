import { BROTHS, fmt } from '../engine/shop.js';
export const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// 只有內容真的變了才換,輸入框與動畫不會被打斷。
const seen = new WeakMap();
export function put(el, html) { if (el && seen.get(el) !== html) { seen.set(el, html); el.innerHTML = html; return true; } return false; }

// 一鍋湯就是一盞燈:on 亮、wait 還沒點(看得出是哪鍋湯)、其餘全暗。兩種湯時左右各半。
export const pot = (list, { on = true, wait = false } = {}) => {
  const [a, b] = list; const img = (k, c = '') => `<img class="${c}" src="art/pot-${esc(k)}.webp" alt="">`;
  return `<span class="pot${on ? ' on' : wait ? ' wait' : ''}${b ? ' half' : ''}" data-a="${esc(a)}" data-b="${esc(b ?? a)}">${on || wait ? img(a, 'l') + (b ? img(b, 'r') : '') : img('off')}</span>`;
};
export const potName = (list) => (list.length > 1 ? `鴛鴦：${list.map((b) => BROTHS[b].name).join(' + ')}` : BROTHS[list[0]].name);

export const signText = (l) => esc(l.sign.join('，'));
export const span = (l) => `${fmt(l.from)}–${fmt(l.to)}`;
export const seatText = (l) => (l.seat === 'bar' ? `吧台留 ${l.places} 組` : '四人桌 1 張');

export const onAct = (root, act) => root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act, b.dataset.id, b); });
export const copyText = async (text, btn) => { const was = btn.textContent; try { await navigator.clipboard.writeText(text); btn.textContent = '已複製'; } catch { btn.textContent = '請長按文字複製'; } setTimeout(() => { btn.textContent = was; }, 1600); };
