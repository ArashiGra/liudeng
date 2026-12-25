import { SHOP, BROTHS, SLOTS, WHO, fmt } from '../engine/shop.js';
import { outputs, maxLit, tonightControl, pendingGroups } from '../engine/lamps.js';
import { buildModel, confidence, lift } from '../engine/learn.js';
import { context } from '../engine/ai.js';
import { esc, put, pot, signText, onAct, copyText, span, seatText } from './ui.js';

const WD = '日一二三四五六';
export function mountBoss(el, store) {
  el.innerHTML = `<div class="boss"><header class="b-head"></header>
    <nav class="b-tabs" role="tablist"><button role="tab" data-act="tab" data-id="tonight" aria-selected="true">今晚</button><button role="tab" data-act="tab" data-id="book" aria-selected="false">燈記</button></nav>
    <div class="b-tonight"><section class="b-river"></section>
      <section class="b-lit"></section><section class="b-ideas"></section><section class="b-soup"></section></div>
    <div class="b-book" hidden></div><form class="b-say"><p class="b-heard" aria-live="polite"></p><label for="b-text">跟燈說一句</label><div><input id="b-text" aria-label="跟燈說一句" autocomplete="off" maxlength="80" placeholder="麻辣剩 2 鍋"><button class="btn line" type="submit">說</button></div></form></div>`;
  const $ = (q) => el.querySelector(q); let tab = 'tonight'; let open = null; let heard = '';
  const writing = new Set();

  // AI 只在老闆看得到提案時寫一次字。寫不出來或沒過守門,就用範本。
  async function dress() {
    const s = store.state; const list = s.ideas.filter((l) => l.source === 'engine' && l.by === '規則' && !l.rejected && !writing.has(l.id)); if (!list.length) return;
    list.forEach((l) => writing.add(l.id)); draw();
    const r = await store.ai.lamps({ lamps: list, ctx: context(s) }); list.forEach((l) => writing.delete(l.id));
    if (r) { for (const c of r.lamps) await store.act({ type: 'copy', id: c.id, copy: c, by: r.by }); if (r.wild) await store.act({ type: 'wild', lamp: r.wild, by: r.by }); }
    draw();
  }

  function river(s) {
    const list = s.slips.filter((x) => x.status === 'coming').sort((a, b) => a.at - b.at);
    if (s.report) return report(s);
    if (!list.length) return `<p class="quiet">${s.open ? '還沒有人在路上。' : esc(s.closedWhy || '今天沒開')}</p>`;
    return `<ul class="coming">${list.map((x) => { const w = x.at - s.now; return `<li class="${x.knock ? 'knocked' : ''}"><strong>${esc(x.code)}</strong><div><p>${x.party} 位，${x.seat === 'bar' ? '吧台' : '四人桌'}，${x.broth.map((b) => BROTHS[b].short).join('配')}</p><p class="hint">${[x.knock ? '說到門口了' : w > 90 ? `${fmt(x.at)} 到` : w > 0 ? `${w} 分後到` : `已等 ${-w} 分，${fmt(x.holdTo)} 放位`, x.pet ? '帶毛小孩' : '', x.last > x.at ? `有人 ${fmt(x.last)} 才到` : '', x.leaveBy ? `${esc(x.leaveBy)} 前要走` : ''].filter(Boolean).join('，')}</p></div><span class="acts"><button class="btn" data-act="arrive" data-id="${esc(x.id)}">到了</button>${x.knock && w < 0 ? `<button class="btn line" data-act="absent" data-id="${esc(x.id)}">沒看到人</button>` : ''}</span></li>`; }).join('')}</ul>`;
  }
  function report(s) {
    const r = s.report;
    return `<div class="report"><h2>${r.people} 個人<br>跟著燈進來</h2>
      <p class="nums"><b>${r.claimed}</b> 組拿了燈籤，<b>${r.arrived}</b> 組真的到店，位子空等 <b>${r.idleMin}</b> 分鐘。</p>
      ${r.lamps.map((l) => `<p class="rl"><b>${esc(l.whoName)}</b><span>${l.arrived}/${l.places} 組到，空等 ${l.idleMin} 分</span></p>`).join('')}
      ${r.learned.length ? `<h3>明天會因此改變</h3>${r.learned.map((l) => `<p class="learn"><span>${esc(l.who)}</span><i>每 10 個名額，原本估 ${(l.from * 10).toFixed(1)} 組會到，現在 ${(l.to * 10).toFixed(1)} 組</i><em>${(l.to * 10).toFixed(1) > (l.from * 10).toFixed(1) ? '多排一點' : (l.to * 10).toFixed(1) < (l.from * 10).toFixed(1) ? '少排一點' : '維持'}</em></p>`).join('')}` : ''}
      ${s.sim ? '' : `<p class="hint">${esc(r.lift.sentence)}</p>`}</div>`;
  }
  function idea(l) {
    const heads = l.wishIds?.length ? store.state.wishes.filter((w) => l.wishIds.includes(w.id)).reduce((a, w) => a + (w.cond.party ?? 1), 0) : l.places * (l.party ?? 1);
    const cost = l.seat === 'bar' ? `同時最多扣 ${Math.min(2, heads)} 席，各 15 分鐘` : '扣一張四人桌 15 分鐘';
    return `<article class="lamp"><button class="light" data-act="light" data-id="${esc(l.id)}" aria-label="點亮「${esc(l.sign.join(''))}」">${pot([l.broth], { on: false, wait: true })}<span>點亮</span></button><div>
      <h3>${signText(l)}</h3><p>${l.source === 'wish' ? '<b>有人在問。</b>' : l.source === 'wild' ? '<b>AI 新點子。</b>' : ''}給${esc(l.whoName)}</p><p><span class="nb">${span(l)}</span>，${esc(BROTHS[l.broth].name)}</p><p class="because">${esc(l.why)}</p>
      <p class="hint">${l.source === 'engine' ? `${esc(l.role)}，${esc(l.conf?.label ?? '')}${l.conf?.n != null ? `，試過 ${l.conf.n} 盞` : ''}。` : ''}${cost}。${writing.has(l.id) ? 'AI 正在寫招牌…' : ''}</p></div></article>`;
  }
  function litCard(l, s) {
    const o = outputs(l, s); const n = s.slips.filter((x) => x.lampId === l.id && !['gone', 'cancel', 'void'].includes(x.status)).length;
    return `<article class="lamp lit"><button class="light" data-act="off" data-id="${esc(l.id)}" aria-label="熄掉「${esc(l.sign.join(''))}」">${pot([l.broth])}<span>熄燈</span></button><div>
      <h3>${signText(l)}</h3><p>給${esc(l.whoName)}，<span class="nb">${span(l)}</span></p><p class="fill">${Array.from({ length: l.places }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}<span>${n ? `${n} 組要來` : '還沒有人'}，${seatText(l)}</span></p>
      <button class="link" data-act="copyopen" data-id="${esc(l.id)}" aria-expanded="${open === l.id}">${open === l.id ? '收起貼文' : '貼文寫好了'}</button></div>
      ${open === l.id ? `<div class="posts">${[['line', 'LINE 回覆'], ['story', '限時動態'], ['google', 'Google 商家']].map(([k, t]) => `<div><h4>${t}</h4><pre>${esc(o[k])}</pre><button class="link" data-act="copy" data-id="${esc(l.id)}:${k}">複製</button></div>`).join('')}<p class="hint">已檢查療效字眼與數字。</p></div>` : ''}</article>`;
  }
  function book(s) {
    const m = buildModel(s.history, { today: s.date, countSim: s.sim }); const ctl = tonightControl(s);
    const rows = [...m.factors.who].filter(([k]) => k !== 'wish').map(([k, v]) => ({ k, name: WHO[k]?.name ?? s.history.findLast?.((h) => h.who === k)?.whoName ?? k.replace('wild:', ''), mean: v.a / (v.a + v.b), n: v.n, sd: Math.sqrt((v.a * v.b) / ((v.a + v.b) ** 2 * (v.a + v.b + 1))) })).sort((a, b) => b.mean - a.mean);
    return `<h2>哪種人，燈一亮真的會來</h2>${s.sim ? '<p class="simtag">模擬的五週紀錄</p>' : ''}
      ${rows.length ? `<div class="bars">${rows.map((r) => { const lo = Math.max(0, r.mean - 1.64 * r.sd); const hi = Math.min(1, r.mean + 1.64 * r.sd); return `<div><span>${esc(r.name)}</span><i><u style="left:${(lo * 100).toFixed(1)}%;width:${((hi - lo) * 100).toFixed(1)}%"></u><b style="left:${(r.mean * 100).toFixed(1)}%"></b></i><em>${confidence(r.n, lo, hi).label}，${r.n} 盞</em></div>`; }).join('')}</div><p class="hint">點是目前的估計：每留 10 個名額，大概幾組會到（0 到 10）。橫線越短，越有把握。</p>` : '<p>點過第一盞燈，這裡就會開始有東西。</p>'}
      <h3>這週的對照</h3><p>週${WD[ctl.weekday]}「${esc(SLOTS[ctl.slot].name)}」故意不點燈。拿 iCHEF 那個時段的組數比，才知道人是燈帶來的，還是本來就會來。</p>${s.sim ? '' : `<p class="hint">${esc(lift(s.history).sentence)}</p>`}
      ${s.sim ? '' : pendingGroups(s).slice(0, 4).map((p) => `<form class="ichef" data-night="${p.night}" data-slot="${p.slot}"><label for="g-${p.night}-${p.slot}">${Number(p.night.slice(5, 7))}/${Number(p.night.slice(8))} ${esc(SLOTS[p.slot].name)}${p.control ? '（對照）' : ''}，iCHEF 上幾組？</label><input id="g-${p.night}-${p.slot}" type="number" min="0" max="99" inputmode="numeric" required><button class="btn line" type="submit">記</button></form>`).join('')}
      <h3>順手記</h3>${s.notes.length ? `<ul class="notes">${s.notes.map((n) => `<li><time>${fmt(n.t)}</time><span>${esc(n.text)}</span><em>${n.cost != null ? `${esc(n.cost)} 元` : ''}</em></li>`).join('')}</ul>` : '<p>在「跟燈說一句」講「高麗菜 3 箱 900」，就會記在這裡。</p>'}
      ${store.mode === 'server' ? '<p><a class="btn line" href="./api/export.csv" data-csv>下載 CSV 給試算表</a></p>' : ''}`;
  }
  function draw() {
    const s = store.state; const d = new Date(`${s.date}T12:00:00`); const active = document.activeElement;
    if (store.mode === 'server' && !store.boss) { if (!el.querySelector('.pin')) { el.querySelector('.boss').hidden = true; el.insertAdjacentHTML('beforeend', '<form class="pin"><h2>老闆密碼</h2><label class="vh" for="pin">密碼</label><input id="pin" type="password" inputmode="numeric" autocomplete="current-password"><button class="btn" type="submit">進店</button><p class="hint" aria-live="polite"></p></form>'); el.querySelector('.pin').addEventListener('submit', async (e) => { e.preventDefault(); try { await store.login(el.querySelector('#pin').value); } catch (x) { el.querySelector('.pin .hint').textContent = x.message; } }); } return; }
    el.querySelector('.pin')?.remove(); el.querySelector('.boss').hidden = false;
    const n = s.lamps.filter((l) => l.status === 'lit').length;
    put($('.b-head'), `<div><strong>${d.getMonth() + 1}/${d.getDate()} 週${WD[d.getDay()]} ${fmt(s.now)}</strong><span>${s.weather ? esc(s.weather.text) : ''}${s.sim ? '・模擬夜' : ''}${store.offline ? '・連線中斷，重連中' : ''}</span></div><button class="btn ${s.full ? 'alarm' : 'line'}" data-act="full" aria-pressed="${s.full}">${s.full ? '滿座中' : '坐滿了'}</button>`);
    put($('.b-river'), river(s) + (s.warn ? `<p class="warn">${esc(s.warn)}</p>` : ''));
    put($('.b-heard'), esc(heard));
    $('.b-tonight').classList.toggle('ask-soup', !s.brothOk && s.open && !s.report);
    put($('.b-lit'), n ? `<h2>亮著 ${n} 盞</h2>${s.lamps.filter((l) => l.status === 'lit').map((l) => litCard(l, s)).join('')}` : '');
    put($('.b-ideas'), s.report || !s.open ? '' : s.ideas.length ? `<h2>${s.ideas.some((l) => l.source === 'wish') ? '有人在許燈' : '今晚可以替誰留燈'}</h2>${s.ideas.map(idea).join('')}<p class="hint">同時最多亮 ${maxLit(s.nights)} 盞。現場客人永遠先坐。</p>${store.mode === 'demo' && store.aiName !== '規則' && !store.auto && s.ideas.some((l) => l.source === 'engine' && l.by === '規則' && !l.rejected && !writing.has(l.id)) ? `<button class="btn line wide" data-act="dress">請 AI 寫招牌，再想一種人</button>` : ''}` : `<button class="btn line wide" data-act="propose">想三盞燈給我挑</button>`);
    put($('.b-soup'), s.report || !s.open ? '' : `<h2>${s.brothOk ? '今天的湯' : '今天各有幾鍋？'}</h2><div class="soups">${Object.entries(s.broths).map(([b, k]) => `<div class="${k < 1 ? 'out' : ''}">${pot([b], { on: k >= 0.5 })}<b>${k > 0 && k < 1 ? '半' : Math.floor(k)}</b><span>${esc(BROTHS[b].name)}</span><p><button data-act="less" data-id="${b}" aria-label="${esc(BROTHS[b].name)}少一鍋">−</button><button data-act="more" data-id="${b}" aria-label="${esc(BROTHS[b].name)}多一鍋">+</button></p></div>`).join('')}</div>${s.brothOk ? '' : '<button class="btn wide" data-act="brothok">就是這些，可以留位</button><p class="hint">數字先帶上次的。確認後才會發燈籤。</p>'}${s.now >= Math.min(s.close, SHOP.close) - 90 ? '<button class="btn line wide" data-act="close">收燈，看今晚結果</button>' : ''}`);
    if (tab === 'book') put($('.b-book'), book(s));
    if (active && el.contains(active) && document.activeElement !== active && active.isConnected) active.focus();
  }
  async function hear(t, given) {
    const x = t.trim(); if (!x) return null; heard = '聽…'; draw();
    let r; try { r = given ?? await store.ai.say({ text: x, now: store.state.now });
    if (r.intent === 'broth') { await store.act({ type: 'broth', broth: r.broth, left: r.left }); heard = `${BROTHS[r.broth].name}改成 ${r.left} 鍋，燈牌同步換字。`; }
    else if (r.intent === 'full' || r.intent === 'free') { await store.act({ type: 'full', full: r.intent === 'full' }); heard = r.intent === 'full' ? `先不發新的燈籤。` : `繼續發燈籤。`; }
    else if (r.intent === 'closed') { await store.act({ type: 'closed', why: '臨時休息' }); heard = `今天不開，燈牌已換成「今天沒開」。`; }
    else if (r.intent === 'early' && r.at) { await store.act({ type: 'early', at: r.at }); heard = `燈牌改成開到 ${r.at}。`; }
    else { await store.act({ type: 'note', text: x, kind: r.intent === 'purchase' ? 'purchase' : 'note', cost: r.cost ?? null }); heard = r.intent === 'purchase' ? `記到進貨${r.cost ? `，${r.cost} 元` : ''}。` : `記下了。`; }
    } catch (e) { heard = `「${x}」還沒送出。${e.message}`; draw(); return false; }
    draw(); const now = heard; setTimeout(() => { if (heard === now) { heard = ''; draw(); } }, 9000); return true;
  }
  $('.b-say').addEventListener('submit', (e) => { e.preventDefault(); store.touch?.(); const i = $('#b-text'); const b = $('.b-say button'); if (b.disabled) return; b.disabled = true; hear(i.value).then((ok) => { b.disabled = false; b.textContent = ok === false ? '重試' : '說'; if (ok) i.value = ''; }); });
  $('.b-book').addEventListener('submit', (e) => { const f = e.target.closest('.ichef'); if (!f) return; e.preventDefault(); store.act({ type: 'groups', night: f.dataset.night, slot: f.dataset.slot, n: Number(f.querySelector('input').value) }); });
  const act = async (a, id, b) => { try { await run(a, id, b); } catch (e) { heard = e.message; draw(); } };
  const run = async (a, id, b) => {
    store.touch?.(); const s = store.state;
    if (a === 'light' || a === 'off') await store.act({ type: a, id }); else if (a === 'arrive' || a === 'absent' || a === 'brothok') await store.act({ type: a, id });
    else if (a === 'full') await store.act({ type: 'full', full: !s.full }); else if (a === 'less' || a === 'more') await store.act({ type: 'broth', broth: id, delta: a === 'less' ? -1 : 1 });
    else if (a === 'propose') { await store.act({ type: 'propose' }); } else if (a === 'dress') dress(); else if (a === 'close') await store.act({ type: 'closeNight' });
    else if (a === 'copyopen') { open = open === id ? null : id; draw(); } else if (a === 'copy') { const [lid, k] = id.split(':'); copyText(outputs(s.lamps.find((l) => l.id === lid), s)[k], b); }
    else if (a === 'tab') { tab = id; el.querySelectorAll('.b-tabs button').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.id === id))); $('.b-tonight').hidden = id !== 'tonight'; $('.b-book').hidden = id !== 'book'; draw(); }
  };
  onAct(el, act);
  el.addEventListener('click', async (e) => { const a = e.target.closest('[data-csv]'); if (!a) return; e.preventDefault(); const r = await fetch('./api/export.csv', { headers: { 'x-pin': store.pin } }); const u = URL.createObjectURL(await r.blob()); Object.assign(document.createElement('a'), { href: u, download: '留燈-燈記.csv' }).click(); URL.revokeObjectURL(u); });
  const off = store.on(draw); draw();
  return { off, dress, hear, tab: (t) => act2(t), say: async (t, given, ms) => { const i = $('#b-text'); i.value = ''; for (const c of t) { i.value += c; if (ms) await new Promise((k) => setTimeout(k, ms)); } i.value = ''; await hear(t, given); }, reset() { heard = ''; open = null; tab = 'tonight'; $('.b-tonight').hidden = false; $('.b-book').hidden = true; el.querySelectorAll('.b-tabs button').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.id === 'tonight'))); draw(); }, el };
  function act2(t) { const was = store.touch; store.touch = null; act('tab', t); store.touch = was; }
}
