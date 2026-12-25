import { SHOP, BROTHS, ROUTE, T, fmt, toMin } from '../engine/shop.js';
import { doorPanels } from '../engine/lamps.js';
import { esc, put, pot, potName, onAct, copyText, seatText, span } from './ui.js';

const SAY = ['剛下班，一個人，半小時後到', '兩個人，一個吃辣一個不吃', '帶狗散步路過，可以進去嗎'];
const SPICY = { '': '辣度都可以', no: '不要辣', mild: '小辣', yes: '要辣', mixed: '辣和不辣各半' };
const WHY = {
  closed: ['今天沒開', '週三公休，其他日子 17:00 開。'],
  early: ['還沒開門', '17:00 開門，那之後都可以。'],
  late: ['太晚了，湯來不及滾', `最晚 ${fmt(SHOP.lastArrive)} 到店，明天可以早一點。`],
  soup: ['今天的湯賣完了', '湯一天只熬一次，明天 17:00 再來。'],
  time: ['幾點會到？', '選一個大概的時間就好。'],
  big: ['五位以上要併桌', `店裡只有兩張四人桌，請直接打 ${SHOP.phone} 找老闆安排。`],
  later: ['記下了', '開店那天會先看這些話，再決定點哪一盞燈。你要來時再許一次，會替你留位子。'],
};

export function mountGuest(el, store) {
  el.innerHTML = `<div class="guest"><div class="g-top"><div class="g-pot"></div><p class="g-sign"></p></div>
    <div class="g-ask"><h2>今晚怎麼了？</h2><p class="g-status"></p>
      <form class="g-form"><label class="vh" for="g-text">說一句你今晚的狀況</label><textarea id="g-text" rows="2" maxlength="120" placeholder="剛下班，一個人，十點半到，不要辣"></textarea><button class="btn" type="submit">許燈</button></form>
      <div class="g-say"><p>也可以從這裡開始</p>${SAY.map((x) => `<button type="button" data-act="say" data-id="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    </div><div class="g-card" aria-live="polite"></div></div>`;
  const $ = (q) => el.querySelector(q); const text = $('#g-text'); const ask = $('.g-ask'); const card = $('.g-card');
  let step = 'ask'; let draft = null; let busy = false; let note = '';

  const times = () => { const out = []; const s = store.state; for (let t = Math.ceil((Math.max(s.now, T(17)) + 5) / 10) * 10; t <= Math.min(SHOP.lastArrive, s.close - 45); t += 10) out.push(t); return out; };
  const nearest = (hhmm) => { const t = toMin(hhmm); const list = times(); if (t == null || !list.length) return ''; return list.includes(t) ? t : t < list[0] || t > list.at(-1) ? '' : t; };

  function check() {
    const c = draft.cond; const at = nearest(c.first); const list = times(); if (at !== '' && !list.includes(at)) { list.push(at); list.sort((a, b) => a - b); }
    const later = c.day !== 'tonight';
    return `<div class="slip check"><h3>${later ? '這是別天的事' : '這樣對嗎？'}</h3>
      <p class="quote">「${esc(draft.text)}」</p>
      ${later ? '' : `<div class="picks">
      <label>幾位<select id="g-party">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}"${n === Math.min(5, c.party ?? 1) ? ' selected' : ''}>${n === 5 ? '5 位以上' : `${n} 位`}</option>`).join('')}</select></label>
      <label>${c.last && c.last !== c.first ? '第一個人到' : '幾點到'}<select id="g-first"><option value="">選時間</option>${list.map((t) => `<option value="${fmt(t)}"${t === at ? ' selected' : ''}>${fmt(t)}</option>`).join('')}</select></label>
      <label>湯<select id="g-spicy">${Object.entries(SPICY).map(([k, v]) => `<option value="${k}"${k === (c.spicy ?? '') ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>`}
      <p class="hint">${[c.last && c.last !== c.first ? `你先到先坐，朋友 ${esc(c.last)} 到也沒關係` : '', c.leaveBy ? `${esc(c.leaveBy)} 前要走，會提醒店裡` : '', c.pet ? '會帶毛小孩' : '', c.party == null && !later ? '你沒說幾位，先當一位' : ''].filter(Boolean).join('。') || '不對就直接改。'}</p>
      <div class="row"><button class="btn" data-act="send">${later ? '先記下' : '替我留燈'}</button><button class="btn line" data-act="back">重說</button></div></div>`;
  }

  function slipCard(x, s) {
    const wait = Math.max(0, x.at - s.now); const way = 1 - Math.min(1, wait / Math.max(20, x.at - x.issued));
    if (x.status === 'void') return `<div class="slip"><h3>先別出門</h3><p>抱歉，${esc(x.why)}，這個位子留不住了。改天再替你留一盞。</p><div class="row"><button class="btn" data-act="again">改別的時間</button></div></div>`;
    if (x.status === 'gone') return `<div class="slip"><h3>燈先熄了</h3><p>我們等到 ${fmt(x.holdTo)}，位子已經放給別人。還是可以直接過來，有空位就坐。</p><div class="row"><button class="btn" data-act="again">再許一次</button></div></div>`;
    if (x.status === 'cancel') return '<div class="slip"><h3>取消了</h3><p>謝謝你先說一聲，位子已經放回去。</p><div class="row"><button class="btn" data-act="again">再許一次</button></div></div>';
    if (x.status === 'here') return `<div class="slip"><h3>坐吧，<br>湯來了</h3><p class="hand">${esc(potName(x.broth))}</p><p>${esc(BROTHS[x.broth[0]].taste)}。喝完可以加湯。</p></div>`;
    return `<div class="slip ticket">
      <p class="t-say">到店說</p><strong class="code">${esc(x.code)}</strong><p class="hand">${esc(x.line || '湯在火上，路上小心。')}</p>
      <div class="path" style="--k:${way.toFixed(3)}"><i></i><span>${wait ? `還有 ${wait} 分` : '到門口了嗎'}</span></div>
      <dl><div><dt>到店</dt><dd>${fmt(x.at)}</dd></div><div><dt>留到</dt><dd>${fmt(x.holdTo)}</dd></div><div><dt>位子</dt><dd>${x.seat === 'bar' ? '吧台' : '四人桌'} ${x.party} 位</dd></div></dl>
      <p class="soup">${esc(potName(x.broth))}</p>${x.last > x.at ? '<p class="hint">第一個人到就先坐，不用等到齊。</p>' : ''}${x.knock ? '<p class="knock">跟老闆說這個暗號，就帶你入座。</p>' : ''}
      <div class="row">${x.knock ? '' : '<button class="btn" data-act="here">我到了</button>'}<button class="btn line" data-act="share">傳給朋友</button><button class="btn line" data-act="cancel">不去了</button></div>
      <details ${wait < 20 ? 'open' : ''}><summary>最後 300 公尺怎麼走</summary><ol>${ROUTE.map((r) => `<li>${esc(r)}</li>`).join('')}</ol><p class="hint">Google 地圖可能帶你走進另一條巷子，認這盞燈就對了。</p></details></div>`;
  }

  function draw() {
    const s = store.state; const me = s.wishes.find((w) => store.mine[0] === w.id); const slip = me && s.slips.find((x) => x.wishId === me.id);
    const p = doorPanels(s); const face = p.find((x) => x.kind === 'lamp') ?? p[0];
    const top = s.lamps.find((l) => l.status === 'lit'); const mineOn = slip && ['coming', 'here'].includes(slip.status); const dark = face.kind === 'off' || slip?.status === 'gone' || slip?.status === 'void';
    put($('.g-pot'), pot(mineOn ? slip.broth : [top?.broth ?? 'mongol'], { on: mineOn || (Boolean(top) && !dark) })); put($('.g-sign'), esc(face.big.join('，')));
    const lit = s.lamps.filter((l) => l.status === 'lit' && (l.taken ?? l.claimed) < l.places);
    put($('.g-status'), !s.open || s.now >= s.close ? esc(`${face.big.join(',')}。${face.small}。`) : s.full ? '店裡現在坐滿。說一句，有位子就回你。'
      : lit.length ? `現在亮著 ${lit.length} 盞燈。${lit.map((l) => `<b>${span(l)}</b> ${seatText(l)}`).join(',')}` : '說一句就好，我們替你問老闆。不留位子直接來也可以。');
    if (offline !== store.offline) { offline = store.offline; }
    const showing = step === 'check' && draft ? check() : me && step !== 'ask' ? (slip ? slipCard(slip, s) : me.status === 'waiting' ? `<div class="slip"><h3>正在幫你問老闆</h3><p class="quote">「${esc(me.text)}」</p><p>今晚還沒有這個時段的燈。老闆一點亮，這裡就會出現你的暗號。急的話直接過來，有空位就坐。</p><div class="row"><button class="btn line" data-act="again">改一下</button></div></div>`
      : me.status === 'missed' ? '<div class="slip"><h3>這次沒趕上</h3><p>老闆在忙，沒來得及點燈。直接過來也可以，有空位就坐。</p><div class="row"><button class="btn" data-act="again">再許一次</button></div></div>'
        : `<div class="slip"><h3>${WHY[me.why]?.[0] ?? '這次留不了'}</h3><p>${WHY[me.why]?.[1] ?? '換個時間再試一次。'}</p><div class="row"><button class="btn" data-act="again">再許一次</button></div></div>`) : note ? `<p class="oops">${esc(note)}</p>` : '';
    if (step !== 'check' || !card.querySelector('.check')) put(card, showing);
    ask.hidden = Boolean(showing) && !note;
    el.firstChild.classList.toggle('mine', Boolean(mineOn) && step !== 'ask');
  }
  let offline;

  async function understand(t, given) {
    if (!t.trim() || busy) return; busy = true; note = ''; const b = $('.g-form button'); b.textContent = '聽你說…'; b.disabled = true;
    try { const r = given ?? await store.ai.wish({ text: t.trim(), now: store.state.now }); draft = { text: t.trim(), ...r }; step = 'check'; put(card, ''); } catch (e) { note = `${e.message}。先直接來，或打 ${SHOP.phone}。`; }
    b.textContent = '許燈'; b.disabled = false; busy = false; draw();
  }
  let sending = false;
  async function send() {
    if (!draft || sending) return; const c = { ...draft.cond };
    if (c.day === 'tonight') { const f = $('#g-first')?.value; if (!f) { $('#g-first')?.focus(); $('.check .hint').textContent = '選一下幾點會到，我們才知道位子留到什麼時候。'; return; } const shift = c.last && c.first ? toMin(c.last) - toMin(c.first) : 0; c.party = Number($('#g-party').value); c.first = f; c.last = fmt(toMin(f) + shift); c.spicy = $('#g-spicy').value || null; if (c.party >= 3) c.seat = 'table'; else if (c.seat === 'table' && c.party < 2) c.seat = null; }
    sending = true; draft.key ??= crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}-${Math.random()}`; const b = card.querySelector('[data-act=send]'); if (b) { b.disabled = true; b.textContent = '留位中…'; }
    try { await store.act({ type: 'wish', key: draft.key, text: draft.text, cond: c, line: draft.line, by: draft.by, ...(draft.sim ? { sim: true, id: draft.id } : {}) }); step = 'slip'; draft = null; text.value = ''; } catch (e) { if (b) { b.disabled = false; b.textContent = '再送一次'; } const h = card.querySelector('.check .hint'); if (h) h.textContent = `${e.message}再按一次就好，不會重複留位。`; } sending = false; draw();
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
