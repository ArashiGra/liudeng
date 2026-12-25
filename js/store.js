import { reduce, newNight } from '../engine/lamps.js';
import { makeAI } from '../engine/ai.js';

class Base {
  constructor() { this.fns = new Set(); this.mine = []; this.ai = makeAI(null); this.aiName = '規則'; }
  on(fn) { this.fns.add(fn); return () => this.fns.delete(fn); }
  emit() { for (const f of this.fns) f(this.state); }
}

// 展示用:整晚在瀏覽器裡跑,同一台電腦開兩個分頁會同步。
export class DemoStore extends Base {
  constructor() {
    super(); this.mode = 'demo'; this.state = newNight({ date: '2026-12-25', sim: true });
    try { this.bc = new BroadcastChannel('liudeng'); this.bc.onmessage = (e) => { if (e.data?.state?.v === 1) { this.state = e.data.state; this.mine = e.data.mine; this.emit(); } }; } catch { /* 沒有也能單頁運作 */ }
  }
  set(state, mine) { this.state = state; if (mine) this.mine = mine; this.share(); this.emit(); }
  share() { try { this.bc?.postMessage({ state: this.state, mine: this.mine }); } catch { /* 同上 */ } }
  async act(a) {
    if (a.type === 'wish' && !a.id) { a = { ...a, id: `me${Date.now()}` }; }
    if (a.type === 'wish') this.mine = [a.id];
    this.state = reduce(this.state, a); this.share(); this.emit(); return this.state;
  }
}

// 正式用:一台伺服器,老闆手機、門口平板、客人手機都連它。
export class ServerStore extends Base {
  constructor(first) {
    super(); this.mode = 'server'; this.state = first.state; this.aiName = first.ai;
    try { this.mine = JSON.parse(localStorage.getItem('liudeng-mine') || '[]'); this.pin = localStorage.getItem('liudeng-pin') || ''; } catch { this.pin = ''; }
    this.ai = { name: () => this.aiName, wish: (i) => this.post('ai', { task: 'wish', input: { text: i.text } }), say: (i) => this.post('ai', { task: 'say', input: { text: i.text } }), lamps: async () => null };
    this.listen();
  }
  key() { return `mine=${encodeURIComponent(this.mine.join(','))}`; }
  listen() {
    this.es?.close(); this.es = new EventSource(`./api/events?${this.key()}`);
    this.es.onmessage = () => this.pull(); this.es.onerror = () => this.fail(true); this.es.onopen = () => { this.fail(false); this.pull(); };
  }
  fail(x) { if (this.offline !== x) { this.offline = x; this.emit(); } }
  async pull() { const r = await fetch(`./api/state?${this.key()}`, { headers: { 'x-pin': this.pin } }); if (r.ok) { const j = await r.json(); this.boss = j.boss; this.state = j.state; this.emit(); } }
  async post(path, body) {
    const r = await fetch(`./api/${path}`, { method: 'POST', signal: AbortSignal.timeout(25000), headers: { 'content-type': 'application/json', 'x-pin': this.pin }, body: JSON.stringify(body) }).catch(() => { throw new Error('連線斷了，這個動作還沒送出。'); });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || '連不上店裡的系統'), { status: r.status }); return j;
  }
  async login(pin) { this.pin = pin; const j = await this.post('login', {}); if (j.ok) { try { localStorage.setItem('liudeng-pin', pin); } catch { /* 下次再輸入 */ } await this.pull(); } return j.ok; }
  async act(a) {
    const j = await this.post('act', { ...a, wish: this.mine[0] });
    if (j.wishId) { this.mine = [j.wishId, ...this.mine].slice(0, 5); try { localStorage.setItem('liudeng-mine', JSON.stringify(this.mine)); } catch { /* 這次還在 */ } this.listen(); }
    await this.pull(); if (j.warn) { this.state.warn = j.warn; this.emit(); } return this.state;
  }
}

export async function openStore() {
  if (/^https?:$/.test(location.protocol) && !window.claude) {
    try { const r = await fetch('./api/hello', { headers: { accept: 'application/json' } }); if (r.ok) { const j = await r.json(); if (j.liudeng) return new ServerStore(j); } } catch { /* 沒有伺服器就走展示 */ }
  }
  const store = new DemoStore();
  window.claude?.use?.('sample').then((sample) => {
    if (!sample) return;
    store.ai = makeAI((prompt, task) => sample.json(prompt, { modelTier: 'default', cache: task !== 'lamps' }), 'Claude'); store.aiName = 'Claude'; store.emit();
  }).catch(() => {});
  return store;
}
