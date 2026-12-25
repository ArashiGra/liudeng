import { SHOP, BROTHS, ROUTE, T, fmt, toMin } from '../engine/shop.js';
import { doorPanels } from '../engine/lamps.js';
import { esc, put, pot, potName, onAct, copyText, seatText, span } from './ui.js';

const SAY = ['剛下班，一個人，半小時後到', '兩個人，一個吃辣一個不吃', '帶狗散步路過，可以進去嗎'];
const SPICY = { '': '辣度都可以', no: '不要辣', mild: '小辣', yes: '要辣', mixed: '辣和不辣各半' };
const WHY = {
  closed: ['目前沒有營業', '平常 17:00 開門，週三公休。'],
  early: ['還沒開門', '17:00 開門，之後的時間都可以留位。'],
  late: ['超過最晚到店時間', `最晚 ${fmt(SHOP.lastArrive)} 到店，請改選早一點的時間。`],
  soup: ['湯底份量不足', '這次無法安排，請改選口味或直接洽詢店家。'],
  time: ['請選擇到店時間', '選大概的時間就可以。'],
  big: ['五位以上請洽詢店家', '線上無法安排，請直接向店家詢問座位。'],
  later: ['已先記下', '這次沒有保留位子，請在用餐當天再傳一次。'],
};

export function mountGuest(el, store) {
  el.innerHTML = `<div class="guest"><div class="g-top"><div class="g-pot"></div><p class="g-sign"></p></div>
    <div class="g-ask"><h2>今晚幾點來？</h2><p class="g-status"></p>
      <form class="g-form"><label class="vh" for="g-text">說明人數、時間和口味</label><textarea id="g-text" rows="2" maxlength="120" placeholder="剛下班，一個人，十點半到，不要辣"></textarea><button class="btn" type="submit">請店家留位</button></form>
      <div class="g-say"><p>也可以直接點選</p>${SAY.map((x) => `<button type="button" data-act="say" data-id="${esc(x)}">${esc(x)}</button>`).join('')}</div>${store.mode === 'demo' ? '<p class="hint demo">示範畫面，不會向川魚堂送出留位。</p>' : ''}
    </div><div class="g-card" aria-live="polite"></div></div>`;
  const $ = (q) => el.querySelector(q); const text = $('#g-text'); const ask = $('.g-ask'); const card = $('.g-card');
  let step = 'ask'; let draft = null; let busy = false; let note = '';

  const times = () => { const out = []; const s = store.state; for (let t = Math.ceil((Math.max(s.now, T(17)) + 5) / 10) * 10; t <= Math.min(SHOP.lastArrive, s.close - 45); t += 10) out.push(t); return out; };
  const nearest = (hhmm) => { const t = toMin(hhmm); const list = times(); if (t == null || !list.length) return ''; return list.includes(t) ? t : t < list[0] || t > list.at(-1) ? '' : t; };

  function check() {
    const c = draft.cond; const at = nearest(c.first); const list = times(); if (at !== '' && !list.includes(at)) { list.push(at); list.sort((a, b) => a - b); }
    const later = c.day !== 'tonight';
    return `<div class="slip check"><h3>${later ? '這是其他日期' : '這樣對嗎？'}</h3>
      <p class="quote">「${esc(draft.text)}」</p>
      ${later ? '' : `<div class="picks">
      <label>幾位<select id="g-party">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}"${n === Math.min(5, c.party ?? 1) ? ' selected' : ''}>${n === 5 ? '5 位以上' : `${n} 位`}</option>`).join('')}</select></label>
      <label>${c.last && c.last !== c.first ? '第一個人到' : '幾點到'}<select id="g-first"><option value="">選時間</option>${list.map((t) => `<option value="${fmt(t)}"${t === at ? ' selected' : ''}>${fmt(t)}</option>`).join('')}</select></label>
      <label>口味<select id="g-spicy">${Object.entries(SPICY).map(([k, v]) => `<option value="${k}"${k === (c.spicy ?? '') ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>`}
      <p class="hint">${[c.last && c.last !== c.first ? `已備註朋友 ${esc(c.last)} 到` : '', c.leaveBy ? `${esc(c.leaveBy)} 前離開，會提醒店家` : '', c.pet ? '已備註會帶寵物' : '', c.party == null && !later ? '沒有提到人數，先以 1 位計算' : ''].filter(Boolean).join('。') || '有誤可以直接修改。'}</p>
      <div class="row"><button class="btn" data-act="send">${later ? '先登記' : '送出留位'}</button><button class="btn line" data-act="back">重新輸入</button></div></div>`;
  }

  function slipCard(x, s) {
    const wait = Math.max(0, x.at - s.now); const way = 1 - Math.min(1, wait / Math.max(20, x.at - x.issued));
    if (x.status === 'void') return `<div class="slip"><h3>這次無法保留</h3><p>抱歉，${esc(x.why)}，原本的留位已取消。若已在路上，請先向店家確認。</p><div class="row"><button class="btn" data-act="again">改選時間</button></div></div>`;
    if (x.status === 'gone') return `<div class="slip"><h3>已過保留時間</h3><p>位子保留到 ${fmt(x.holdTo)}，現已開放現場入座。仍可直接到店，有空位就能坐。</p><div class="row"><button class="btn" data-act="again">重新留位</button></div></div>`;
    if (x.status === 'cancel') return '<div class="slip"><h3>已取消</h3><p>謝謝你提前告知，位子已經釋出。</p><div class="row"><button class="btn" data-act="again">重新留位</button></div></div>';
    if (x.status === 'here') return `<div class="slip"><h3>請坐，<br>湯來了</h3><p class="hand">${esc(potName(x.broth))}</p><p>${esc(BROTHS[x.broth[0]].taste)}。</p></div>`;
    return `<div class="slip ticket">
      <p class="t-say">到店請說</p><strong class="code">${esc(x.code)}</strong><p class="hand">${esc(x.line || '湯在火上，路上小心。')}</p>
      <div class="path" style="--k:${way.toFixed(3)}"><i></i><span>${wait ? `還有 ${wait} 分` : '已到預計時間'}</span></div>
      <dl><div><dt>到店</dt><dd>${fmt(x.at)}</dd></div><div><dt>保留到</dt><dd>${fmt(x.holdTo)}</dd></div><div><dt>位子</dt><dd>${x.seat === 'bar' ? '吧台' : '四人桌'} ${x.party} 位</dd></div></dl>
      <p class="soup">${esc(potName(x.broth))}</p>${x.last > x.at ? '<p class="hint">已備註同行的人會晚到。</p>' : ''}${x.knock ? '<p class="knock">已通知老闆你到了，請說出暗號。</p>' : ''}
      <div class="row">${x.knock ? '' : '<button class="btn" data-act="here">我到了</button>'}<button class="btn line" data-act="share">傳給朋友</button><button class="btn line" data-act="cancel">取消留位</button></div>
      <details ${wait < 20 ? 'open' : ''}><summary>最後 300 公尺怎麼走</summary><ol>${ROUTE.map((r) => `<li>${esc(r)}</li>`).join('')}</ol><p class="hint">地圖有時會導到另一條巷子，請對照門牌：${SHOP.address}。</p></details></div>`;
  }

  function draw() {
    const s = store.state; const me = s.wishes.find((w) => store.mine[0] === w.id); const slip = me && s.slips.find((x) => x.wishId === me.id);
    const p = doorPanels(s); const face = p.find((x) => x.kind === 'lamp') ?? p[0];
    const top = s.lamps.find((l) => l.status === 'lit'); const mineOn = slip && ['coming', 'here'].includes(slip.status); const dark = face.kind === 'off' || slip?.status === 'gone' || slip?.status === 'void';
    put($('.g-pot'), pot(mineOn ? slip.broth : [top?.broth ?? 'mongol'], { on: mineOn || (Boolean(top) && !dark) })); put($('.g-sign'), esc(face.big.join('，')));
    const lit = s.lamps.filter((l) => l.status === 'lit' && (l.taken ?? l.claimed) < l.places);
    put($('.g-status'), !s.open || s.now >= s.close ? esc(`${face.big.join(',')}。${face.small}。`) : s.full ? '目前客滿。傳一句話，有位子會在這裡通知你。'
      : lit.length ? `可留位時段：${lit.map((l) => `<b>${span(l)}</b> ${seatText(l)}`).join(',')}` : '傳一句話，我們替你詢問老闆。不留位也可以直接到店。');
    if (offline !== store.offline) { offline = store.offline; }
    const showing = step === 'check' && draft ? check() : me && step !== 'ask' ? (slip ? slipCard(slip, s) : me.status === 'waiting' ? `<div class="slip"><h3>正在詢問老闆</h3><p class="quote">「${esc(me.text)}」</p><p>老闆確認後，這裡會出現暗號。收到暗號才算留位成功。</p><div class="row"><button class="btn line" data-act="again">修改</button></div></div>`
      : me.status === 'missed' ? '<div class="slip"><h3>這次未能安排位子</h3><p>可以改選其他時間，或直接到店詢問。</p><div class="row"><button class="btn" data-act="again">重新留位</button></div></div>'
        : `<div class="slip"><h3>${WHY[me.why]?.[0] ?? '這次無法留位'}</h3><p>${WHY[me.why]?.[1] ?? '換個時間再試一次。'}</p><div class="row"><button class="btn" data-act="again">重新留位</button></div></div>`) : note ? `<p class="oops">${esc(note)}</p>` : '';
    if (step !== 'check' || !card.querySelector('.check')) put(card, showing);
    ask.hidden = Boolean(showing) && !note;
    el.firstChild.classList.toggle('mine', Boolean(mineOn) && step !== 'ask');
  }
  let offline;

  async function understand(t, given) {
    if (!t.trim() || busy) return; busy = true; note = ''; const b = $('.g-form button'); b.textContent = '讀取中…'; b.disabled = true;
    try { const r = given ?? await store.ai.wish({ text: t.trim(), now: store.state.now }); draft = { text: t.trim(), ...r }; step = 'check'; put(card, ''); } catch (e) { note = `${e.message}。請稍後再試，或直接洽詢店家。`; }
    b.textContent = '請店家留位'; b.disabled = false; busy = false; draw();
  }
  let sending = false;
  async function send() {
    if (!draft || sending) return; const c = { ...draft.cond };
    if (c.day === 'tonight') { const f = $('#g-first')?.value; if (!f) { $('#g-first')?.focus(); $('.check .hint').textContent = '請選擇到店時間，才能安排保留時段。'; return; } const shift = c.last && c.first ? toMin(c.last) - toMin(c.first) : 0; c.party = Number($('#g-party').value); c.first = f; c.last = fmt(toMin(f) + shift); c.spicy = $('#g-spicy').value || null; if (c.party >= 3) c.seat = 'table'; else if (c.seat === 'table' && c.party < 2) c.seat = null; }
    sending = true; draft.key ??= crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}-${Math.random()}`; const b = card.querySelector('[data-act=send]'); if (b) { b.disabled = true; b.textContent = '留位中…'; }
    try { await store.act({ type: 'wish', key: draft.key, text: draft.text, cond: c, line: draft.line, by: draft.by, ...(draft.sim ? { sim: true, id: draft.id } : {}) }); step = 'slip'; draft = null; text.value = ''; } catch (e) { if (b) { b.disabled = false; b.textContent = '重新送出'; } const h = card.querySelector('.check .hint'); if (h) h.textContent = `${e.message}請再按一次，不會重複留位。`; } sending = false; draw();
  }
  $('.g-form').addEventListener('submit', (e) => { e.preventDefault(); store.touch?.(); understand(text.value); });
  text.addEventListener('focus', () => store.touch?.());
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); understand(text.value); } });
  onAct(el, (act, id, b) => {
    store.touch?.(); const s = store.state; const me = s.wishes.find((w) => store.mine[0] === w.id); const slip = me && s.slips.find((x) => x.wishId === me.id);
    if (act === 'say') { text.value = id; understand(id); } else if (act === 'send') send();
    else if (act === 'back' || act === 'again') { const was = draft?.text ?? me?.text ?? ''; if (act === 'again' && me?.status === 'waiting') text.value = was; step = 'ask'; draft = null; draw(); if (act === 'back') { text.value = was; text.focus(); } }
    else if (act === 'here' || act === 'cancel') { b.disabled = true; store.act({ type: act === 'here' ? 'knock' : 'cancel', id: slip.id }).catch((e) => { b.disabled = false; b.textContent = '再按一次'; b.title = e.message; }); }
    else if (act === 'share') copyText(`${SHOP.name}藥膳火鍋，${fmt(slip.at)} 到，${slip.party} 位，暗號「${slip.code}」。\n${ROUTE.join('→')}\n${SHOP.address}`, b);
  });
  if (store.mine.length) step = 'slip';
  const off = store.on(draw); draw();
  return {
    off,
    reset() { step = 'ask'; draft = null; note = ''; text.value = ''; draw(); },
    show() { step = 'slip'; draft = null; draw(); },
    async type(t, r, ms) { step = 'ask'; draft = null; draw(); text.value = ''; for (const ch of t) { text.value += ch; if (ms) await new Promise((k) => setTimeout(k, ms)); } await understand(t, r); },
    send,
  };
}
