// 展示情境:把一個營業夜快轉。所有客人、天氣、湯量與五週紀錄都是模擬,規則與正式版是同一份。
import { newNight, reduce } from '../engine/lamps.js';
import { createRng } from '../engine/learn.js';
import { CANDIDATES, SHOP, T, fmt } from '../engine/shop.js';
import { parseRules } from '../engine/parse.js';
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;

const DATE = '2026-12-25';
// 藏在模擬裡的「真相」:引擎看不到,只看得到結果。
const TRUTH = { offwork: 0.62, lasttrain: 0.55, nightshift: 0.4, pair: 0.34, elders: 0.16, dog: 0.3, souponly: 0.42 };
export function fakeHistory() {
  const r = createRng(20261225); const rows = []; const d0 = new Date(`${DATE}T12:00:00Z`);
  for (let back = 35; back >= 1; back -= 1) {
    const d = new Date(d0 - back * 864e5); if (d.getUTCDay() === SHOP.closedWeekday) continue;
    const night = d.toISOString().slice(0, 10); const n = back > 28 ? 1 : 2;
    for (let i = 0; i < n; i += 1) {
      const c = CANDIDATES[Math.floor((r() ** 1.35) * CANDIDATES.length)]; const places = c.who === 'elders' ? 1 : 2; let claimed = 0; let arrived = 0;
      for (let k = 0; k < places; k += 1) if (r() < TRUTH[c.who] + 0.16) { claimed += 1; if (r() < TRUTH[c.who] / (TRUTH[c.who] + 0.16)) arrived += 1; }
      rows.push({ night, ...c, places, claimed, arrived, idleMin: arrived * 5 + (claimed - arrived) * 15, groups: null, control: false, source: 'sim' });
    }
  }
  return rows;
}
const fresh = () => newNight({ date: DATE, now: T(16, 30), sim: true, seed: 4, history: fakeHistory(), weather: { rain: true, temp: 15, text: '小雨 15°C' }, broths: { herbal: 9, mongol: 8, spicy: 7 } });

const wish = (id, text) => (s) => ({ type: 'wish', id, text, cond: parseRules(text, s.now), line: null, by: '規則', sim: true });
const LINE = { a: '先坐下，湯馬上就好。', b: '已備註會帶寵物。', c: '兩種湯，各半鍋。' };

// 每一拍:時間、誰的畫面、字幕、動作
export const BEATS = [
  { t: T(16, 30), chip: '16:30 提案', who: 'boss', cap: ['開店前，先有三個提案', '每盞燈為一種客人留位。今晚點哪一鍋，由老闆決定。'], do: [{ type: 'propose' }], hold: 6500 },
  { t: T(16, 52), chip: '點亮一鍋', who: 'boss', cap: ['湯亮了，燈牌也換了字', 'LINE 回覆和限時動態的草稿也寫好了。'], do: [(s) => ({ type: 'light', id: (s.ideas.find((l) => ['late', 'last'].includes(l.slot) && l.seat === 'bar') ?? s.ideas[0]).id })], hold: 6000 },
  { t: T(21, 5), chip: '21:05 改湯量', who: 'boss', cap: ['忙的時候，說一句就好', '輸入「麻辣剩兩鍋」，門口燈牌立刻更新。'], say: ['麻辣剩兩鍋', { intent: 'broth', broth: 'spicy', left: 2, by: '規則' }], hold: 6000 },
  { t: T(21, 24), chip: '客人留位', who: 'guest', cap: ['客人說一句，店家留個位', '輸入一句話，確認人數和時間就送出。'], ask: ['a', '剛下班，一個人，十點到，不要辣'], hold: 7500 },
  { t: T(22, 1), chip: '22:01 到店', who: 'boss', cap: ['說出暗號，就能入座', '客人說「花椒」，老闆按「到了」，吧台的位子就交給他。'], do: [(s) => ({ type: 'arrive', id: s.slips.find((x) => x.wishId === 'a')?.id })], hold: 5500 },
  { t: T(22, 18), chip: '還沒點燈', who: 'guest', cap: ['還沒點燈，也能先問老闆', '兩組客人都想在十一點前後來，目前還沒有開放留位。'], do: [wish('b', '一個人，十點五十到，帶狗')], ask: ['c', '我跟朋友，一個吃辣一個不吃，十一點十分到'], hold: 7500 },
  { t: T(22, 27), chip: '湊成一盞', who: 'boss', cap: ['兩組客人，湊成一盞燈', '老闆點亮後，兩組同時收到暗號。'], do: [(s) => ({ type: 'light', id: s.ideas.find((l) => l.source === 'wish')?.id })], hold: 7000 },
  { t: T(22, 52), chip: '保留與釋出', who: 'boss', cap: ['帶狗的客人到了', '另一組約好 23:10 到，位子保留到 23:20。'], do: [(s) => ({ type: 'arrive', id: s.slips.find((x) => x.wishId === 'b')?.id })], hold: 5500 },
  { t: T(23, 24), who: 'guest', cap: ['保留十分鐘，逾時釋出', '另一組沒有出現，位子開放現場入座。'], do: [], hold: 4500 },
  { t: T(1), chip: '01:00 收燈', who: 'boss', cap: ['收燈，看今晚的結果', '到店紀錄會更新估計，供下次提案參考。'], do: [{ type: 'closeNight' }], hold: 9000 },
];

export function director(store, ui) {
  let i = -1; let playing = false; let run = 0; let done = false;
  const sleep = (ms, id) => new Promise((ok) => { const t0 = performance.now(); const f = () => { if (id !== run) ok(false); else if (!playing) setTimeout(f, 120); else if (performance.now() - t0 >= ms) ok(true); else setTimeout(f, 60); }; f(); });
  const to = (s, a) => (typeof a === 'function' ? a(s) : a);
  // 直接算到某一拍之前,跳著看也會得到同一個結果。
  function upto(n) {
    let s = fresh(); let mine = [];
    for (let k = 0; k < n; k += 1) {
      const b = BEATS[k]; s = reduce(s, { type: 'tick', now: b.t }); for (const a of b.do ?? []) { const x = to(s, a); s = reduce(s, x); }
      if (b.say) s = reduce(s, { type: 'broth', broth: b.say[1].broth, left: b.say[1].left });
      if (b.ask) { const w = wish(...b.ask)(s); w.line = LINE[b.ask[0]]; s = reduce(s, w); mine = [b.ask[0]]; }
    }
    return [s, mine];
  }
  async function play(from) {
    const id = (run += 1); playing = true; done = false; store.auto = true; ui.playing(true);
    let k = from; const [s, mine] = upto(k); store.set(s, mine); ui.boss.reset(); mine.length ? ui.guest.show() : ui.guest.reset();
    for (; k < BEATS.length; k += 1) {
      const b = BEATS[k]; i = k; const a = store.state.now;
      const steps = calm ? 1 : Math.min(26, Math.max(1, Math.round((b.t - a) / 6)));
      for (let q = 1; q <= steps; q += 1) { if (id !== run) return; store.act({ type: 'tick', now: Math.round(a + ((b.t - a) * q) / steps) }); if (steps > 1 && !(await sleep(70, id))) return; }
      ui.beat(k); if (!(await sleep(900, id))) return;
      if (b.say) await ui.boss.say(b.say[0], b.say[1], calm ? 0 : 90);
      for (const x of b.do ?? []) { await store.act(to(store.state, x)); if (!(await sleep(500, id))) return; }
      if (b.ask) { const [wid, text] = b.ask; store.mine = []; await ui.guest.type(text, { cond: parseRules(text, store.state.now), line: LINE[wid], by: '規則', sim: true, id: wid }, calm ? 0 : 65); if (!(await sleep(2400, id))) return; await ui.guest.send(); }
      if (!(await sleep(b.hold, id))) return;
    }
    playing = false; done = true; store.auto = false; ui.playing(false, true);
  }
  // 有人動手,就把時間停下來交給他。
  store.touch = () => { if (playing) { playing = false; run += 1; store.auto = false; ui.playing(false); ui.taken(); } };
  return {
    toggle() { if (playing) { playing = false; run += 1; store.auto = false; ui.playing(false); } else play(done || i < 0 ? 0 : Math.min(i + 1, BEATS.length - 1)); },
    jump(k) { play(k); }, start() { const [s] = upto(1); store.set(s, []); i = 0; ui.beat(0); ui.playing(false); }, get playing() { return playing; },
    clock(min) { store.act({ type: 'tick', now: store.state.now + min }); }, label: () => fmt(store.state.now),
  };
}
