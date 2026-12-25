// 一個營業夜的全部規則。純函式:reduce(state, action) → 新 state。
// 伺服器、線上展示、測試都跑這一份,所以「AI 說的話」永遠碰不到席位與時間。
import { SHOP, BROTHS, SLOTS, WHO, CANDIDATES, CODES, T, fmt, toMin } from './shop.js';
import { createRng, buildModel, pick, confidence, controlSlot, lift } from './learn.js';
import { checkCopy } from './compliance.js';

export const RULE = {
  before: 5, // 到店前幾分鐘開始留席
  after: 10, // 過了幾分鐘釋出
  barHold: 2, // 同一時間最多替燈扣住幾個吧台席
  tableHold: 1,
};
export const maxLit = (nights) => (nights < 7 ? 1 : 2); // 第一週一次只亮一盞

const uid = (s, p) => `${p}${(s.seq += 1)}`;
const say = (s, text, kind = 'note') => { s.feed.unshift({ id: uid(s, 'f'), t: s.now, text, kind }); s.feed.length = Math.min(s.feed.length, 40); };
const plural = (n) => (n === 1 ? '1 組' : `${n} 組`);

export function newNight({ date, now = SHOP.open - 30, weather = null, history = [], wishes = [], broths, brothOk, seed = 7, sim = false } = {}) {
  const nights = new Set(history.map((h) => h.night)).size;
  const closed = new Date(`${date}T12:00:00`).getDay() === SHOP.closedWeekday;
  return {
    v: 1, seq: 0, sim, seed, date, now, nights,
    open: !closed, closedWhy: closed ? '週三公休' : '', close: SHOP.close,
    full: false, weather,
    broths: { ...(broths ?? { herbal: 10, mongol: 10, spicy: 10 }) }, plan: { ...(broths ?? { herbal: 10, mongol: 10, spicy: 10 }) },
    brothOk: brothOk ?? sim, // 正式營業日要老闆先確認湯量,才會發籤
    ideas: [], lamps: [], slips: [], wishes, notes: [], feed: [], history, report: null, warn: null,
  };
}

/* ── 提案 ─────────────────────────────────────────── */
function reason(c, s) {
  const bits = [];
  if (s.weather?.rain && ['offwork', 'lasttrain', 'souponly'].includes(c.who)) bits.push('正在下雨');
  if (s.weather?.temp != null && s.weather.temp <= 17) bits.push(`${s.weather.temp}°C`);
  if (c.slot === 'last') bits.push('離末班車還有一段時間');
  if (c.slot === 'late') bits.push('附近仍營業的店變少');
  if (c.slot === 'dusk') bits.push('剛開店，桌子還空著');
  if (c.slot === 'deep') bits.push('這條路上仍營業的店不多');
  return bits.join('，');
}

export function buildLamp(s, c, extra = {}) {
  const w = WHO[c.who] ?? {}; const slot = SLOTS[c.slot];
  const seat = extra.seat ?? w.seat ?? 'bar';
  return {
    id: uid(s, 'L'), who: c.who, whoName: extra.whoName ?? w.name, slot: c.slot, broth: c.broth,
    from: Math.max(slot.from, s.now), to: Math.min(slot.to, SHOP.lastArrive),
    seat, places: seat === 'table' ? 1 : 2, party: w.party ?? 1,
    sign: w.sign, sub: w.sub, call: null, status: 'idea', source: 'engine', role: '把握',
    why: reason(c, s), conf: null, by: '規則', litAt: null, offWhy: null, claimed: 0, arrived: 0, idleMin: 0,
    ...extra,
  };
}

export function tonightControl(s) {
  const d = new Date(`${s.date}T12:00:00`); const monday = new Date(d); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const p = (n) => String(n).padStart(2, '0');
  const key = `${monday.getFullYear()}-${p(monday.getMonth() + 1)}-${p(monday.getDate())}`;
  const slots = []; // 每週從「營業日×時段」抽一格不點燈
  for (const wd of [1, 2, 4, 5, 6, 0]) for (const k of ['late', 'last']) slots.push(`${wd}:${k}`);
  const [wd, k] = String(controlSlot({ weekKey: key, slots, seed: 11 })).split(':');
  return { today: Number(wd) === d.getDay() ? k : null, weekday: Number(wd), slot: k };
}

function propose(s) {
  const rng = createRng(s.seed + s.date.split('-').reduce((a, x) => a * 31 + Number(x), 0));
  const model = buildModel(s.history, { today: s.date, countSim: s.sim });
  if (s.nights < 1) { // 第一晚沒有任何紀錄：固定情境，不假裝有推論
    const first = [['offwork', 'late'], ['lasttrain', 'last'], ['nightshift', 'deep']].find(([, k]) => SLOTS[k].to - s.now > 30);
    if (!first) { s.ideas = []; return; }
    const l = buildLamp(s, { who: first[0], slot: first[1], broth: 'mongol' }, { role: '起手式', why: '第一週固定從這盞開始，先確認有多少人看到' });
    l.conf = { label: '還在猜', sentence: '還沒有任何紀錄，先試再說。' };
    s.ideas = [l]; return;
  }
  const ctl = tonightControl(s);
  const pool = CANDIDATES.filter((c) => c.slot !== ctl.today && s.broths[c.broth] >= 1 && SLOTS[c.slot].to - s.now > 30);
  const picked = pick({ candidates: pool, model, rng, max: 3, explore: 1 });
  s.ideas = picked.map((c) => {
    const l = buildLamp(s, c, { role: c.kind });
    l.conf = { ...confidence(c.n, c.low, c.high), n: c.n, mean: c.mean, low: c.low, high: c.high, idle: c.idle };
    if (c.kind === '把握' && l.conf.label === '還在猜') l.role = '再看看'; // 試過的次數不夠，不能說有把握
    return l;
  }).sort((a, b) => (b.conf.n - a.conf.n));
}

/* ── 詢問與配燈 ───────────────────────────────────── */
const active = (l, s) => l.taken ?? s.slips.filter((x) => x.lampId === l.id && x.status !== 'gone' && x.status !== 'cancel').length;
const overlap = (a, b) => a.holdFrom < b.holdTo && b.holdFrom < a.holdTo;

// 一個人算一鍋,鴛鴦是兩種湯各半鍋。不夠就換湯,換不了就不發。
export function chooseBroth(cond, lampBroth, broths) {
  const n = cond.party ?? 1; const has = (b, k = n) => broths[b] >= k;
  if (cond.spicy === 'mixed') {
    const mild = has('mongol', n / 2) ? 'mongol' : has('herbal', n / 2) ? 'herbal' : null;
    if (mild && has('spicy', n / 2)) return [mild, 'spicy'];
  }
  const order = cond.spicy === 'yes' || cond.spicy === 'mild' ? ['spicy', lampBroth, 'herbal', 'mongol']
    : cond.spicy === 'no' ? [lampBroth === 'spicy' ? 'mongol' : lampBroth, 'mongol', 'herbal']
      : [lampBroth, 'herbal', 'mongol', 'spicy'];
  const b = order.find((x) => has(x));
  return b ? [b] : null;
}

const lastCall = (s) => Math.min(SHOP.lastArrive, s.close - 45);
export function matchLamp(s, cond) {
  if (s.report || s.now >= s.close) return { why: 'closed' };
  if (!s.open) return { why: 'closed' };
  if (cond.day !== 'tonight') return { why: 'later' };
  const at = toMin(cond.first);
  if (at == null) return { why: 'time' };
  if (at < SHOP.open) return { why: 'early' };
  if (at < s.now - 2) return { why: 'time' }; // 說的時間已經過了
  if (at > lastCall(s)) return { why: 'late' };
  if ((cond.party ?? 1) > SHOP.tableSeats) return { why: 'big' };
  if (!Object.values(s.broths).some((n) => n >= 0.5)) return { why: 'soup' };
  const seat = (cond.party ?? 1) >= 3 || cond.seat === 'table' ? 'table' : 'bar';
  const hold = { holdFrom: at - RULE.before, holdTo: at + RULE.after };
  const need = seat === 'bar' ? cond.party ?? 1 : 1; // 吧台算人頭,四人桌算張數
  const holds = s.slips.filter((x) => x.status === 'coming' && x.seat === seat && overlap(x, hold)).reduce((a, x) => a + (seat === 'bar' ? x.party : 1), 0);
  const lamp = s.lamps.find((l) => l.status === 'lit' && l.seat === seat && at >= l.from - 10 && at <= l.to && active(l, s) < l.places);
  if (s.full) return { why: 'full', seat }; // 滿座時一律先記下,等老闆說有位子
  if (!lamp || !s.brothOk) return { why: 'nolamp', seat };
  if (holds + need > (seat === 'bar' ? RULE.barHold : RULE.tableHold)) return { why: 'busy', seat };
  const broth = chooseBroth(cond, lamp.broth, s.broths);
  if (!broth) return { why: 'soup' };
  return { lamp, seat, at, ...hold, broth };
}

function issue(s, wish, m) {
  const used = new Set(s.slips.filter((x) => x.status === 'coming').map((x) => x.code));
  let i = (s.seed * 5 + s.slips.length * 7) % CODES.length;
  while (used.has(CODES[i])) i = (i + 1) % CODES.length;
  const slip = {
    id: uid(s, 'S'), code: CODES[i], lampId: m.lamp.id, wishId: wish.id, party: wish.cond.party ?? 1,
    at: m.at, last: toMin(wish.cond.last) ?? m.at, leaveBy: wish.cond.leaveBy, holdFrom: m.holdFrom, holdTo: m.holdTo,
    seat: m.seat, broth: m.broth, units: (wish.cond.party ?? 1) / m.broth.length, pet: !!wish.cond.pet, line: wish.line, status: 'coming', issued: s.now, sim: !!wish.sim,
  };
  for (const b of m.broth) s.broths[b] -= slip.units;
  s.slips.push(slip); m.lamp.claimed += 1; wish.status = 'slip'; wish.slipId = slip.id;
  say(s, `${slip.code}・${slip.party} 位，${fmt(slip.at)} 到`, 'fish');
}

// 還沒有燈的許願,自動湊成一盞給老闆看。一個人問也算數,因為 12 席的店一個人就有差。
function gather(s) {
  s.ideas = s.ideas.filter((l) => l.source !== 'wish');
  const wait = s.wishes.filter((w) => w.status === 'waiting' && w.cond.day === 'tonight' && toMin(w.cond.first) + RULE.after > s.now)
    .sort((a, b) => toMin(a.cond.first) - toMin(b.cond.first));
  const groups = [];
  for (const w of wait) {
    const seat = (w.cond.party ?? 1) >= 3 || w.cond.seat === 'table' ? 'table' : 'bar'; const at = toMin(w.cond.first);
    const g = groups.find((x) => x.seat === seat && at - x.from <= 45);
    if (g) { g.list.push(w); g.to = at; } else groups.push({ seat, from: at, to: at, list: [w] });
  }
  for (const g of groups) {
    const sp = g.list.map((w) => w.cond.spicy); const cnt = (v) => sp.filter((x) => x === v).length;
    const mood = cnt('mixed') ? 'mixed' : cnt('yes') > cnt('no') ? 'yes' : cnt('no') ? 'no' : null;
    const sign = { mixed: ['一半要辣', '一半不要'], yes: ['今晚有人', '想吃麻辣'], no: ['今晚有人', '想喝不辣'] }[mood] ?? ['今晚有人', '想喝熱湯'];
    const slot = Object.keys(SLOTS).find((k) => g.from <= SLOTS[k].to) ?? 'deep';
    s.ideas.unshift(buildLamp(s, { who: 'wish', slot, broth: mood === 'yes' ? 'spicy' : 'mongol' }, {
      source: 'wish', role: '有人在問', seat: g.seat, places: g.seat === 'table' ? 1 : g.list.length,
      whoName: `正在詢問的 ${plural(g.list.length)}`, wishIds: g.list.map((w) => w.id),
      from: Math.max(g.from - 10, s.now), to: Math.min(g.to + 20, SHOP.lastArrive), sign,
      sub: g.seat === 'table' ? '四人桌一張，先到先坐' : '吧台也坐得舒服',
      why: g.list.map((w) => `${w.cond.first} 到、${w.cond.party ?? 1} 位${w.cond.spicy === 'no' ? '、不辣' : w.cond.spicy === 'yes' ? '、要辣' : w.cond.spicy === 'mixed' ? '、辣與不辣各半' : ''}`).join('；'),
      conf: { label: '真的有人', sentence: '點亮就會自動回覆他們。' },
    }));
  }
}

/* ── 時間流動 ─────────────────────────────────────── */
// 空等只算真的扣住位子的那一段
function settle(s, slip, to) { const l = s.lamps.find((x) => x.id === slip.lampId); if (l) l.idleMin += Math.max(0, Math.min(to, slip.holdTo) - slip.holdFrom); }

// 一張籤結束的唯一出口:退湯、只算真的扣住的分鐘。
function release(s, x, status, why = null) {
  x.status = status; x.why = why; settle(s, x, s.now); for (const b of x.broth) s.broths[b] += x.units;
  if (status !== 'gone') { const l = s.lamps.find((y) => y.id === x.lampId); if (l) l.claimed -= 1; } // 店家或客人先說的,不算燈失約
}
// 店家改變計畫:來不及兌現的籤當場作廢,客人頁與 LINE 都會說原因。
function revoke(s, why, keep = () => false) {
  for (const x of s.slips) if (x.status === 'coming' && !keep(x)) release(s, x, 'void', why);
  for (const w of s.wishes) if (w.status === 'waiting' && w.cond.day === 'tonight' && !keep({ at: toMin(w.cond.first) })) { w.status = 'no'; w.why = 'closed'; }
}
// 有位子空出來時,回頭看剛才等著的人。
function retry(s) {
  for (const w of s.wishes) if (w.status === 'waiting' && w.cond.day === 'tonight') { const m = matchLamp(s, w.cond); if (m.lamp) issue(s, w, m); else w.why = m.why; }
}

function tick(s) {
  let freed = false;
  for (const x of s.slips) if (x.status === 'coming' && s.now > x.holdTo && !x.knock) { release(s, x, 'gone'); freed = true; say(s, `${x.code} 沒有到，席位已放回`, 'gone'); }
  if (freed) { retry(s); gather(s); }
  for (const l of s.lamps) if (l.status === 'lit' && s.now > l.to && !s.slips.some((x) => x.lampId === l.id && x.status === 'coming')) { l.status = 'off'; l.offWhy = '時間到'; }
  s.ideas = s.ideas.filter((l) => l.to - s.now > 10);
  for (const w of s.wishes) if (w.status === 'waiting' && w.cond.day === 'tonight' && toMin(w.cond.first) + RULE.after < s.now) w.status = 'missed';
}

/* ── 對外的話 ─────────────────────────────────────── */
export function outputs(l, s) {
  const b = BROTHS[l.broth].name; const till = fmt(l.to); const seat = l.seat === 'bar' ? '吧台的位子' : '一張四人桌'; const place = l.seat === 'bar' ? '吧台' : '四人桌';
  const hook = l.call || `${l.sign.join('，')}。${l.sub}。`;
  const parts = {
    line: `${hook}\n${fmt(l.from)}–${till} 開放${place}留位。\n回覆「幾點到、幾個人」，有位子就替你保留。`,
    story: `${l.sign.join('\n')}\n${b}・${seat}\n${fmt(l.from)}–${till}`,
    google: `今晚 ${fmt(l.from)}–${till} 開放${place}留位。${hook}營業到 ${fmt(s.close)}，${SHOP.address}。`,
  };
  for (const k of Object.keys(parts)) { const c = checkCopy(parts[k]); if (!c.ok) parts[k] = c.fixed; }
  return parts;
}

// 文案守門:療效字眼、自己發明的優惠與數字一律退回範本。
export function guard(copy, l) {
  const text = [copy.sign?.join(''), copy.sub, copy.call].filter(Boolean).join('。');
  if (!Array.isArray(copy.sign) || copy.sign.length !== 2 || copy.sign.some((x) => !x || [...x].length > 5)) return { ok: false, why: '招牌字數不合' };
  if ([...(copy.sub ?? '')].length > 18 || [...(copy.call ?? '')].length > 70) return { ok: false, why: '太長' };
  if (!checkCopy(text).ok) return { ok: false, why: '有療效或誇大字眼' };
  if (/折|免費|(?<!外)送|贈|優惠|特價|買一/.test(text)) return { ok: false, why: '自己加了優惠' };
  const allowed = new Set([280, 30, 12, 5, 4, 3, 2, 1, 17, l.from, l.to, SHOP.close].flatMap((n) => (n > 1000 ? [fmt(n), ...fmt(n).split(':')] : [String(n)])).map((x) => x.replace(/^0(?=\d)/, '')));
  const nums = text.match(/\d{1,2}:\d{2}|\d+/g) ?? [];
  if (nums.some((n) => !allowed.has(n.replace(/^0(?=\d)/, '')))) return { ok: false, why: '出現查無來源的數字' };
  return { ok: true };
}

export function doorPanels(s) {
  if (!s.open) return [{ kind: 'off', big: ['今天沒開', '改天見'], small: s.closedWhy || '臨時休息' }];
  if (s.now >= s.close) return [{ kind: 'off', big: ['今晚收了', '明天見'], small: '17:00 再開，週三公休' }];
  const base = { kind: 'base', big: ['藥膳火鍋', '一人一鍋'], small: `280 元起，開到 ${fmt(s.close)}` };
  if (s.now < SHOP.open) return [{ ...base, small: '17:00 開門' }];
  if (!Object.values(s.broths).some((n) => n >= 0.5)) return [{ kind: 'off', big: ['今天的湯', '賣完了'], small: '下次營業 17:00 供應' }];
  const lit = s.lamps.filter((l) => l.status === 'lit').map((l) => ({
    kind: 'lamp', id: l.id, big: l.sign,
    small: s.full ? '目前客滿，請稍候' : active(l, s) >= l.places ? '本時段留位已滿，現場請洽店家' : `${l.sub}`,
    foot: `${fmt(l.from)}–${fmt(l.to)}`,
  }));
  const soup = Object.entries(s.broths).filter(([, n]) => s.brothOk && n >= 0.5 && n <= 2).map(([b, n]) => ({ kind: 'soup', broth: b, big: [BROTHS[b].name, `剩${n < 1 ? '半' : ` ${Math.floor(n)} `}鍋`], small: BROTHS[b].taste }));
  return [base, ...lit, ...soup];
}

/* ── 收燈 ─────────────────────────────────────────── */
function closeNight(s) {
  for (const x of s.slips) if (x.status === 'coming') { if (s.now > x.holdTo) release(s, x, 'gone'); else release(s, x, 'void', '今晚收燈了'); }
  for (const w of s.wishes) if (w.status === 'waiting') w.status = 'missed';
  const lit = s.lamps.filter((l) => l.litAt != null);
  const rows = lit.map((l) => ({ night: s.date, who: l.who, whoName: l.whoName, slot: l.slot, broth: l.broth, places: l.places, claimed: l.claimed, arrived: l.arrived, idleMin: l.idleMin, groups: null, control: false, source: s.sim ? 'sim' : 'real' }));
  const opt = { today: s.date, countSim: s.sim }; const before = buildModel(s.history, opt); const history = [...s.history, ...rows]; const after = buildModel(history, opt);
  const learned = rows.filter((r) => r.who !== 'wish').map((r) => {
    const a = before.factors.who.get(r.who); const b = after.factors.who.get(r.who); const m = (x) => (x ? x.a / (x.a + x.b) : 1.5 / 4);
    return { who: r.whoName, from: m(a), to: m(b), n: b?.n ?? 0 };
  });
  for (const l of s.lamps) if (l.status === 'lit') { l.status = 'off'; l.offWhy = '打烊'; }
  const people = s.slips.filter((x) => x.status === 'here').reduce((a, x) => a + x.party, 0);
  s.report = {
    lamps: rows, people, arrived: rows.reduce((a, r) => a + r.arrived, 0), claimed: rows.reduce((a, r) => a + r.claimed, 0),
    idleMin: rows.reduce((a, r) => a + r.idleMin, 0), missed: s.wishes.filter((w) => w.status === 'missed').length,
    later: s.wishes.filter((w) => w.status === 'later').length, learned, lift: lift(history),
  };
  s.history = history; s.ideas = []; s.now = Math.max(s.now, s.close);
  say(s, `收燈：${plural(s.report.arrived)}跟著燈進來`, 'close');
}

// 還沒填 iCHEF 組數的時段:點過燈的,和故意沒點的對照。最多往回看兩週。
export function pendingGroups(s) {
  const first = s.history.find((h) => !h.control)?.night; if (!first) return [];
  const out = []; const seen = new Set();
  for (let i = 1; i <= 14; i += 1) {
    const night = new Date(Date.parse(`${s.date}T12:00:00Z`) - i * 864e5).toISOString().slice(0, 10); if (night < first) break;
    const ctl = tonightControl({ date: night }).today;
    if (ctl && !s.history.some((h) => h.night === night && h.slot === ctl)) out.push({ night, slot: ctl, control: true });
    for (const h of s.history) if (h.night === night && h.groups == null && !h.control && !seen.has(night + h.slot)) { seen.add(night + h.slot); out.push({ night, slot: h.slot, control: false }); }
  }
  return out;
}

/* ── 唯一入口 ─────────────────────────────────────── */
export function reduce(prev, a) {
  const s = structuredClone(prev); s.warn = null;
  const idea = () => s.ideas.find((l) => l.id === a.id); const lamp = () => s.lamps.find((l) => l.id === a.id);
  switch (a.type) {
    case 'tick': if (a.now > s.now) { s.now = a.now; tick(s); } break;
    case 'weather': s.weather = a.weather; break;
    case 'propose': propose(s); gather(s); break;
    case 'copy': { // AI 寫的字，過了守門才換上
      const l = idea() ?? lamp(); if (!l) break;
      const g = guard(a.copy, l);
      if (g.ok) Object.assign(l, { sign: a.copy.sign, sub: a.copy.sub || l.sub, call: a.copy.call || null, by: a.by ?? 'AI' }); else l.rejected = g.why;
      break;
    }
    case 'wild': { // AI 自己想到、引擎名單裡沒有的一種人
      const w = a.lamp; if (!SLOTS[w?.slot] || !BROTHS[w?.broth] || !w.whoName || s.broths[w.broth] <= 0 || SLOTS[w.slot].to - s.now < 30) break;
      const l = buildLamp(s, { who: `wild:${w.whoName}`, slot: w.slot, broth: w.broth }, { whoName: String(w.whoName).slice(0, 14), role: 'AI 新點子', source: 'wild', sign: ['', ''], sub: '', why: String(w.why ?? '').slice(0, 40), conf: { label: '還在猜', sentence: '名單裡沒有這種人，沒有任何紀錄。' }, by: a.by ?? 'AI' });
      if (guard(w, l).ok && checkCopy(l.why).ok) { Object.assign(l, { sign: w.sign, sub: w.sub ?? '', call: w.call ?? null }); s.ideas = [...s.ideas.filter((x) => x.source !== 'wild'), l]; }
      break;
    }
    case 'light': {
      const l = idea(); if (!l) break;
      if (!s.open || s.report || s.now >= s.close) { s.warn = '今天沒開，不能點燈。'; break; }
      if (!s.brothOk) { s.warn = '先確認今天各有幾鍋湯，才能替客人留位。'; break; }
      const cap = maxLit(s.nights);
      if (s.lamps.filter((x) => x.status === 'lit').length >= cap) { s.warn = cap === 1 ? '第一週一次只亮一盞。先熄一盞再點。' : `同時最多亮 ${cap} 盞，才不會擠掉散客。先熄一盞再點。`; break; }
      s.ideas = s.ideas.filter((x) => x.id !== l.id);
      Object.assign(l, { status: 'lit', litAt: s.now, from: Math.max(l.from, s.now) }); s.lamps.unshift(l); say(s, `點亮「${l.sign.join('')}」`, 'lamp');
      if (l.wishIds) for (const id of l.wishIds) { const w = s.wishes.find((x) => x.id === id && x.status === 'waiting'); if (w) { const m = matchLamp(s, w.cond); if (m.lamp) issue(s, w, m); } }
      gather(s); break;
    }
    case 'off': { const l = lamp(); if (l?.status === 'lit') { l.status = 'off'; l.offWhy = a.why ?? '老闆熄燈'; say(s, `熄了「${l.sign.join('')}」，已經在路上的照留`, 'lamp'); } break; }
    case 'skip': s.ideas = s.ideas.filter((l) => l.id !== a.id); break;
    case 'wish': {
      const w = { id: a.id ?? uid(s, 'W'), text: String(a.text ?? '').slice(0, 200), cond: a.cond, line: a.line && checkCopy(a.line).ok ? a.line : null, by: a.by ?? '規則', at: s.now, status: 'waiting', sim: !!a.sim, key: a.key ?? null };
      if (w.key && s.wishes.some((x) => x.key === w.key)) break; // 連按或重送
      s.wishes.push(w);
      const m = matchLamp(s, w.cond);
      if (m.lamp) issue(s, w, m); else { w.why = m.why; if (m.why === 'later') w.status = 'later'; else if (['closed', 'time', 'early', 'late', 'soup', 'big'].includes(m.why)) w.status = 'no'; else say(s, `有人詢問：${w.cond.first} 到、${w.cond.party ?? 1} 位`, 'wish'); }
      gather(s); break;
    }
    case 'arrive': {
      const x = s.slips.find((y) => (a.id ? y.id === a.id : y.code === a.code) && y.status === 'coming'); if (!x || !s.open || s.report) { s.warn = '這個暗號已經失效。'; break; }
      x.status = 'here'; x.hereAt = s.now; settle(s, x, s.now); const l = s.lamps.find((y) => y.id === x.lampId); if (l) l.arrived += 1; say(s, `${x.code} 到了`, 'here'); break;
    }
    case 'knock': { const x = s.slips.find((y) => y.id === a.id && y.status === 'coming'); if (x && !x.knock) { x.knock = s.now; say(s, `${x.code} 說到門口了`, 'fish'); } break; } // 客人自己說的,等老闆看到人才算到店
    case 'absent': { const x = s.slips.find((y) => y.id === a.id && y.status === 'coming'); if (x) { release(s, x, 'gone'); say(s, `${x.code} 沒看到人，席位放回`, 'gone'); retry(s); gather(s); } break; }
    case 'brothok': s.brothOk = true; s.plan = { ...s.broths }; say(s, '今天的湯量確認了', 'soup'); retry(s); gather(s); break;
    case 'cancel': {
      const x = s.slips.find((y) => y.id === a.id && y.status === 'coming'); if (!x) break;
      release(s, x, 'cancel'); say(s, `${x.code} 取消了，席位放回`, 'gone'); retry(s); gather(s); break;
    }
    case 'broth': {
      const n = a.left ?? s.broths[a.broth] + a.delta; s.broths[a.broth] = Math.max(0, Math.min(99, n));
      if (s.broths[a.broth] < 0.5) for (const l of [...s.lamps, ...s.ideas]) if (l.status !== 'off' && l.broth === a.broth) { const alt = ['mongol', 'herbal', 'spicy'].find((b) => s.broths[b] >= 1); if (alt) l.broth = alt; else if (l.status === 'lit') { l.status = 'off'; l.offWhy = '湯賣完'; } }
      say(s, s.broths[a.broth] >= 0.5 ? `${BROTHS[a.broth].name}剩 ${Math.floor(s.broths[a.broth])} 鍋` : `${BROTHS[a.broth].name}賣完，燈牌已經換字`, 'soup'); break;
    }
    case 'full': s.full = !!a.full; say(s, s.full ? '店裡坐滿，暫停留位' : '有位子了，恢復留位', 'seat'); if (!s.full) retry(s); gather(s); break;
    case 'closed': revoke(s, '今天臨時休息'); s.open = false; s.closedWhy = a.why ?? '臨時休息'; for (const l of s.lamps) if (l.status === 'lit') { l.status = 'off'; l.offWhy = '今天不開'; } s.ideas = []; say(s, '今天不開，燈牌已經換字', 'seat'); break;
    case 'early': { const t = toMin(a.at); if (t && t > s.now) { s.close = t; for (const l of [...s.lamps, ...s.ideas]) l.to = Math.min(l.to, lastCall(s)); revoke(s, `今晚提早到 ${fmt(t)} 打烊`, (x) => x.at <= lastCall(s)); say(s, `今晚提早到 ${fmt(t)} 打烊`, 'seat'); tick(s); } break; }
    case 'note': s.notes.unshift({ id: uid(s, 'N'), date: s.date, t: s.now, text: a.text, kind: a.kind ?? 'note', cost: a.cost ?? null }); say(s, a.kind === 'purchase' ? `記下進貨：${a.text}` : `記下：${a.text}`, 'note'); break;
    case 'groups': { // 老闆從 iCHEF 抄來的該時段組數,拿來比有燈和沒燈
      if (!SLOTS[a.slot] || !Number.isInteger(a.n) || a.n < 0 || a.n > 99 || !/^\d{4}-\d{2}-\d{2}$/.test(a.night)) break;
      const rows = s.history.filter((h) => h.night === a.night && h.slot === a.slot);
      if (rows.length) for (const h of rows) h.groups = a.n;
      else if (pendingGroups(s).some((p) => p.night === a.night && p.slot === a.slot)) s.history.push({ night: a.night, who: '-', whoName: '對照,沒點燈', slot: a.slot, broth: '-', places: 0, claimed: 0, arrived: 0, idleMin: 0, groups: a.n, control: true, source: s.sim ? 'sim' : 'real' });
      break;
    }
    case 'closeNight': if (!s.report) closeNight(s); break;
    default: break;
  }
  return s;
}

// 給客人看的版本:拿掉別人的話與老闆的帳。
export function guestView(s, mine = []) {
  return {
    v: s.v, date: s.date, now: s.now, open: s.open, closedWhy: s.closedWhy, close: s.close, full: s.full, sim: s.sim, broths: s.broths, weather: s.weather,
    lamps: s.lamps.filter((l) => l.status === 'lit').map((l) => ({ ...l, taken: active(l, s) })).map(({ taken, id, whoName, sign, sub, from, to, seat, places, claimed, broth, status }) => ({ taken, id, whoName, sign, sub, from, to, seat, places, claimed, broth, status })),
    slips: s.slips.filter((x) => mine.includes(x.wishId)), wishes: s.wishes.filter((w) => mine.includes(w.id)),
    brothOk: s.brothOk,
    ideas: [], notes: [], feed: [], history: [], report: null, warn: null,
  };
}
