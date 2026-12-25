// 許燈訊息的規則拆解。語言模型不能用時由它接手,也是盲測時的對照組。
import { T, fmt } from './shop.js';

const NUM = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12 };
const num = (s) => (/^\d+$/.test(s) ? Number(s) : NUM[s] ?? null);
const N = '(\\d{1,2}|十一|十二|[一二兩三四五六七八九十])';

function clock(h, m, now) {
  if (h == null || h > 24) return null;
  if (h >= 13 || h === 0) return T(h % 24, m);
  if (h === 12) return T(0, m);
  if (h >= 5) return T(h + 12, m); // 五點到十一點一律當晚上
  return now >= 1440 || h <= 2 ? T(h, m) : T(h + 12, m);
}

export function findTimes(text, now) {
  const out = [];
  const re = new RegExp(`(\\d{1,2})[::](\\d{2})|${N}\\s*點\\s*(半|多|左右|(\\d{1,2}|十五|三十|四十五|十|二十|四十|五十)\\s*分?)?`, 'g');
  for (const m of text.matchAll(re)) {
    let t = null;
    if (m[1]) t = clock(Number(m[1]), Number(m[2]), now);
    else {
      const tail = m[4];
      const min = tail === '半' ? 30 : ({ 十五: 15, 三十: 30, 四十五: 45, 十: 10, 二十: 20, 四十: 40, 五十: 50 })[tail?.replace('分', '')] ?? (/^\d+/.test(tail || '') ? parseInt(tail, 10) : 0);
      t = clock(num(m[3]), min, now);
    }
    if (t != null) out.push({ t, i: m.index, len: m[0].length });
  }
  const rel = new RegExp(`(再|還要|大概|約)?\\s*(半|${N})\\s*(個)?\\s*(小時|鐘頭|分鐘|分)(?:後|到|左右|就到|會到)`, 'g');
  for (const m of text.matchAll(rel)) {
    const unit = /小時|鐘頭/.test(m[5]) ? 60 : 1;
    const q = m[2] === '半' ? 0.5 : num(m[2]);
    if (q) out.push({ t: now + q * unit, i: m.index, len: m[0].length, rel: true });
  }
  if (/現在|馬上|等等就|等一下就|正要過去|在路上|快到了/.test(text) && !out.length) out.push({ t: now + 10, i: 0, len: 0, rel: true });
  return out.sort((a, b) => a.i - b.i);
}

export function parseRules(text, now) {
  const s = text.normalize('NFKC');
  const day = /明天|明晚|明日/.test(s) ? 'tomorrow' : /後天|下週|下禮拜|週[一二四五六日]|禮拜[一二四五六日]|星期[一二四五六日]/.test(s) ? 'other' : 'tonight';

  let party = null;
  const p = s.match(new RegExp(`${N}\\s*(個人|個大人|大人|位|人(?!民|家))`));
  if (p) party = num(p[1]);
  const kid = s.match(new RegExp(`${N}\\s*(個)?\\s*(小孩|小朋友)`));
  if (kid && party) party += num(kid[1]);
  if (party == null) {
    if (/一個人|自己|獨自|我一人|單人/.test(s)) party = 1;
    else if (/我跟|我和|我與|跟我(女友|男友|老婆|老公|媽|爸|同事|朋友)/.test(s)) party = 2;
    else if (/情侶|小倆口/.test(s)) party = 2;
  }

  const times = findTimes(s, now);
  let first = null; let last = null; let leaveBy = null;
  const arrivals = [];
  for (const x of times) {
    const tail = s.slice(x.i + x.len, x.i + x.len + 6).split(/[,,。 、;!?]/)[0]; const head = s.slice(Math.max(0, x.i - 4), x.i);
    if (/^(前|以前|之前)?(就|一定)?(要走|要離開|得走|離開|閃|末班|的車|的末班)/.test(tail) || /(趕|最晚待到|待到)$/.test(head)) leaveBy = fmt(x.t);
    else arrivals.push(x.t);
  }
  if (!leaveBy && /末班車/.test(s)) leaveBy = '00:04';
  if (arrivals.length) {
    first = fmt(arrivals[0]);
    last = fmt(arrivals.length > 1 && /晚到|晚點|後到|才到|才會到|先到/.test(s) ? Math.max(...arrivals) : arrivals[0]);
  }

  let spicy = null;
  const no = /不(吃|敢吃|能吃|要|太能吃)?辣|怕辣|沒辦法吃辣|零辣/.test(s);
  const yes = /麻辣|吃辣|想辣|要辣|夠辣|大辣|很辣/.test(s.replace(/不(要|太)?(能|敢|會)?(吃)?辣|怕辣|零辣/g, ''));
  if (/一半.*辣|有人.*辣|一個.*辣.*一個|鴛鴦/.test(s) && (no || yes)) spicy = 'mixed';
  else if (no && yes) spicy = 'mixed';
  else if (/小辣|微辣|一點點辣|一點辣/.test(s)) spicy = 'mild';
  else if (no) spicy = 'no';
  else if (yes) spicy = 'yes';

  const seat = /吧台|吧檯/.test(s) ? 'bar' : /桌|坐一起/.test(s) || party >= 3 ? 'table' : null;
  const pet = /狗|貓|毛小孩|毛孩|柴柴|寵物/.test(s) && !/沒(有)?帶(狗|貓)/.test(s);
  return { day, party, first, last, leaveBy, spicy, seat, pet };
}

// 老闆的一句話:湯量、滿座、公休、提早收、進貨。
export function sayRules(text) {
  const s = text.normalize('NFKC');
  const broth = /藥膳|當歸/.test(s) ? 'herbal' : /蒙古|白鍋|奶白/.test(s) ? 'mongol' : /麻辣|天香/.test(s) ? 'spicy' : null;
  if (broth) {
    if (/沒了|賣完|完售|沒有了/.test(s)) return { intent: 'broth', broth, left: 0 };
    const m = s.match(new RegExp(`${N}\\s*(鍋|份)`));
    if (m) return { intent: 'broth', broth, left: num(m[1]) };
  }
  if (/(吧台|吧檯|位子|座位|店裡|全).{0,3}(滿|坐滿)|客滿/.test(s)) return { intent: 'full' };
  if (/(有|空).{0,3}(位|席)|空出來/.test(s)) return { intent: 'free' };
  if (/公休|不開|休息一天|店休/.test(s)) return { intent: 'closed' };
  if (/提早|早點收|先收/.test(s)) {
    const t = findTimes(s, T(20))[0];
    return { intent: 'early', at: t ? fmt(t.t) : null };
  }
  if (/元|塊|箱|斤|進貨|買了|叫貨/.test(s)) {
    const cost = s.match(/(\d{2,6})\s*(元|塊)?\s*$/) || s.match(/(\d{2,6})\s*(元|塊)/);
    return { intent: 'purchase', cost: cost ? Number(cost[1]) : null };
  }
  return { intent: 'note' };
}
