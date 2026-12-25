// 夜裡的水面。燈(一鍋湯)亮了,水才有光;魚會往光游。
// 三層:水面(半解析度)→ 鍋與魚 → 霧光與顆粒。沒有 WebGL2 時退回靜態圖片。
import { calm } from './ui.js';

const DEEP = { mongol: 2.1, herbal: 0.75, spicy: 0.45 }; // 光線越暗越偏色的程度
const TINT = { mongol: [1.0, 0.86, 0.64], herbal: [1.0, 0.5, 0.13], spicy: [1.0, 0.16, 0.07] };
const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}`;
const VS = `#version 300 es
in vec2 a;out vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0,1);}`;
const LIGHTS = 'uniform vec4 uP[3];uniform vec4 uC[3];uniform vec2 uR;uniform float uT;';
// 水:光穿過水面,在水底聚成細細的光絲。越靠近鍋越亮、越密,水波經過時會把光絲推開
const WATER = `#version 300 es
precision highp float;in vec2 v;out vec4 o;${LIGHTS}uniform vec4 uW[8];${NOISE}
const mat3 M=mat3(-2.,-1.,2.,3.,-2.,1.,1.,2.,2.);
float web(vec3 a){float d=1.;a=a*(M*.5);d=min(d,length(.5-fract(a)));a=a*(M*.4);d=min(d,length(.5-fract(a)));a=a*(M*.3);d=min(d,length(.5-fract(a)));return d;}
vec2 push(vec2 p){vec2 s=vec2(0);for(int i=0;i<8;i++){float g=uW[i].z;if(g<=0.)continue;vec2 d=p-uW[i].xy;float L=max(length(d),1e-3);float w=L-g*1.05;s+=d/L*uW[i].w*cos(w*15.)*exp(-w*w*22.)*exp(-g*1.35)*.16;}return s;}
void main(){vec2 p=(v*uR)/uR.y*4.;vec2 w=push(p);float t=uT*.085;
 vec2 q=p+w+.34*vec2(fb(p*.62+t)-.5,fb(p*.62-t+9.)-.5);
 float big=web(vec3(q*.30+3.7,t*1.0));float fine=web(vec3(q*.62-1.3,t*1.35));
 float fil=pow(big,6.)*30.+pow(fine,7.)*20.;float sw=fb(p*.9+vec2(t*1.6,-t));
 vec3 col=vec3(.0018,.0034,.0034)+vec3(.002,.0055,.0055)*sw*sw*2.+vec3(.004,.010,.011)*pow(big,6.)*4.;
 for(int i=0;i<3;i++){float on=uP[i].w;if(on<=.001)continue;vec2 d=p-uP[i].xy;float L=length(d);float r=uP[i].z;float x=max(L-r*.97,0.)/r;
  float fall=on*exp(-x*2.15)*(.55+.45*smoothstep(.0,.16,x));float ring=.5+.5*sin(L*9.-uT*1.1+sw*5.);
  float k=fall*(.055+fil*(.34+.40*ring)*(.45+1.1*sw)+length(w)*2.2);k*=1.35;k=k/(1.+k*.6);
  col+=pow(uC[i].rgb,vec3(1.+uC[i].a*(1.-min(k,1.))))*k;}
 o=vec4(col,1);}`;
const LAST = `#version 300 es
precision highp float;in vec2 v;out vec4 o;${LIGHTS}${NOISE}
void main(){vec2 p=(v*uR)/uR.y*4.;vec3 g=vec3(0);
 for(int i=0;i<3;i++){float on=uP[i].w;if(on<=.001)continue;float r=uP[i].z;vec2 d=p-uP[i].xy;float L=length(d)/r;
  float haze=exp(-max(L-.8,0.)*2.9)*.06;vec2 w=d/r;float st=fb(w*1.7+vec2(uT*.035,-uT*.055)+fb(w*1.3-uT*.03)*1.2);
  vec2 up=(p-uP[i].xy)/r-vec2(.25,.75);float steam=smoothstep(.46,.95,st)*exp(-dot(up,up)*.75)*.17;g+=on*(uC[i].rgb*haze+mix(uC[i].rgb,vec3(1),.35)*steam);}
 float a=h21(v*uR+fract(uT)*61.)-.5;o=vec4(g+a*.014,0);}`;
const SVS = `#version 300 es
in vec2 a;out vec2 v;uniform vec4 uQ;uniform vec3 uA;uniform float uAsp;uniform vec3 uSw;
void main(){v=a;vec2 q=a-.5;float tail=pow(1.-a.x,1.6);q.y+=(tail+.14)*uSw.x*sin(a.x*5.2+uSw.y)/max(uSw.z,.01);
 vec2 s=vec2(q.x*uQ.z,q.y*uQ.w);s=mat2(uA.x,uA.y,-uA.y,uA.x)*s;vec2 c=(uQ.xy+s)/4.*2.;gl_Position=vec4(c.x/uAsp-1.,c.y-1.,0,1);}`;
const FISH = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uX;uniform vec4 uL;uniform vec2 uZ;
void main(){vec4 t=texture(uX,vec2(v.x,1.-v.y));float lum=dot(t.rgb,vec3(.33));vec3 c=t.rgb*(mix(vec3(0),vec3(.13,.19,.19)+uL.rgb*2.5,uL.a));
 float al=t.a*uZ.x;o=vec4(c*al,al);}`;
const POT = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uX,uY;uniform vec4 uL;uniform vec2 uZ;uniform float uT;${NOISE}
void main(){vec2 u=vec2(v.x,1.-v.y);vec2 q=u-.5;float r=length(q);float in_=smoothstep(.355,.30,r);
 vec2 w=vec2(vn(q*9.+uT*.22),vn(q*9.-uT*.19+7.))-.5;vec2 uu=u+w*.0075*in_;
 vec3 lit=texture(uX,uu).rgb;vec3 off=texture(uY,u).rgb;float on=uZ.y;
 lit*=1.+.05*sin(uT*1.3)+.1*(vn(q*4.+uT*.3)-.5);vec3 c=mix(off*mix(1.,.55,smoothstep(.37,.33,r)),lit*(.25+.86*on),smoothstep(0.,.35,on));
 float al=smoothstep(.424,.415,r)*uZ.x;o=vec4(c*al,al);}`;

const sheets = new Map();
const load = (src) => { if (!sheets.has(src)) sheets.set(src, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; })); return sheets.get(src); };

export class Scene {
  constructor(host, { ambient = 8, onFrame = null } = {}) {
    this.host = host; this.pots = []; this.guests = new Map(); this.waves = []; this.onFrame = onFrame; this.t = 20; this.ambient = ambient; this.seen = true;
    this.c = document.createElement('canvas'); this.c.className = 'water'; this.c.setAttribute('aria-hidden', 'true'); host.prepend(this.c);
    const gl = this.c.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' }); this.gl = gl;
    let ok = Boolean(gl); if (ok) try { this.setup(); } catch { ok = false; }
    if (!ok) { this.gl = null; this.c.remove(); new ResizeObserver(() => { const r = host.getBoundingClientRect(); this.w = r.width || undefined; this.h = r.height || undefined; this.layout?.(); }).observe(host); return; }
    new ResizeObserver(() => { this.size(); if (calm) this.once(); }).observe(host);
    new IntersectionObserver((e) => { this.seen = e.at(-1).isIntersecting; if (this.seen) this.run(); }).observe(host);
    document.addEventListener('visibilitychange', () => this.run());
    let last = 0; host.addEventListener('pointermove', (e) => { const n = performance.now(); if (n - last > 170 && e.pointerType === 'mouse') { last = n; const p = this.at(e); this.ripple(p.x, p.y, 0.32); this.scare = { ...p, t: n }; } });
    this.size();
  }
  prog(vs, fs, attr = 'a') { const gl = this.gl; const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.bindAttribLocation(p, 0, attr); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link'); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); } return { p, u }; }
  setup() {
    const gl = this.gl; this.pW = this.prog(VS, WATER); this.pL = this.prog(VS, LAST); this.pF = this.prog(SVS, FISH); this.pP = this.prog(SVS, POT);
    this.pB = this.prog(VS, `#version 300 es\nprecision highp float;in vec2 v;out vec4 o;uniform sampler2D uX;void main(){o=texture(uX,v);}`);
    const buf = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); return b; };
    this.quad = buf([-1, -1, 3, -1, -1, 3]); const s = []; for (let i = 0; i <= 18; i += 1) s.push(i / 18, 0, i / 18, 1); this.strip = buf(s);
    this.tex = {}; const need = { off: 'art/pot-off.webp', mongol: 'art/pot-mongol.webp', herbal: 'art/pot-herbal.webp', spicy: 'art/pot-spicy.webp', f0: 'art/fish-a.webp', f1: 'art/fish-b.webp', f2: 'art/fish-c.webp' };
    this.ready = Promise.all(Object.entries(need).map(async ([k, src]) => { const im = await load(src); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); this.tex[k] = { t, asp: im.width / im.height }; })).then(() => { this.loaded = true; if (calm) this.once(); }).catch(() => {});
    this.fbT = gl.createTexture(); this.fb = gl.createFramebuffer();
  }
  size() {
    const r = this.host.getBoundingClientRect(); if (!r.width || !this.gl) return; const q = this.q ?? 1; const d = Math.min(devicePixelRatio || 1, 1.75) * (q < 0.6 ? 0.75 : 1); this.w = r.width; this.h = r.height; this.asp = r.width / r.height;
    this.c.width = Math.round(r.width * d); this.c.height = Math.round(r.height * d); const gl = this.gl; this.lw = Math.max(2, Math.round(this.c.width * 0.6 * q)); this.lh = Math.max(2, Math.round(this.c.height * 0.6 * q));
    gl.bindTexture(gl.TEXTURE_2D, this.fbT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.lw, this.lh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fbT, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!this.school) this.school = Array.from({ length: this.ambient }, (_, i) => ({ x: Math.random() * 4 * this.asp, y: Math.random() * 4, a: Math.random() * 6.28, s: 0.52 + Math.random() * 0.3, k: i % 3, ph: Math.random() * 6, v: 0.25, ring: 1.2 + ((i * 0.618) % 1) * 0.42, dir: i % 5 ? 1 : -1 }));
    this.layout?.();
  }
  at(e) { const r = this.host.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.height) * 4, y: 4 - ((e.clientY - r.top) / r.height) * 4 }; }
  px(x, y) { return [(x / 4) * this.h, this.h - (y / 4) * this.h]; }
  ripple(x, y, k = 1) { this.waves.push({ x, y, t: 0.001, k }); if (this.waves.length > 8) this.waves.shift(); }
  // pots: [{id, x(0..1 寬), y(0..1 高,由上往下), r(佔高度), kind, on}]
  setPots(list) {
    if (!this.gl) { this.host.innerHTML = list.map((p) => `<img class="fp" alt="" src="art/pot-${p.on ? p.kind : 'off'}.webp" style="left:${p.x * 100}%;top:${p.y * 100}%;height:${(p.r * 200) / 0.84}%">`).join(''); return; } // 沒有 WebGL2:靜態的鍋
    this.pots = list.map((n) => { const o = this.pots.find((p) => p.id === n.id); if (o && !o.on && n.on) this.ripple(n.x * 4 * this.asp, 4 - n.y * 4, 1.5); return { lit: 0, seen: 0, ...o, ...n, gone: false }; }).concat(this.pots.filter((p) => !list.some((n) => n.id === p.id)).map((p) => ({ ...p, on: false, gone: true })));
  }
  // guests: [{id, k(0..1 走了多遠), pot, kind}]
  setGuests(list) {
    for (const g of list) { const o = this.guests.get(g.id); if (o) Object.assign(o, g); else this.guests.set(g.id, { ...g, x: -0.5, y: (this.from?.[1] ?? 1.1) + (this.guests.size % 3) * 0.3, a: 0, v: 0.5, ph: 0, f: this.guests.size % 3, al: 0, lane: this.guests.size % 3 }); }
    for (const [id, o] of this.guests) if (!list.some((g) => g.id === id) && !o.end) o.end = 'lost';
  }
  finish(id, how) { const g = this.guests.get(id); if (g) g.end = how; }
  step(dt) {
    this.t += dt; const lights = this.pots.filter((p) => p.lit > 0.3); const A = this.asp;
    for (const p of this.pots) { p.seen += ((p.gone ? 0 : 1) - p.seen) * Math.min(1, dt * 3); const goal = p.on ? 1 : 0; p.lit += (goal - p.lit) * Math.min(1, dt * (p.on ? 1.7 : 3)); }
    this.pots = this.pots.filter((p) => !(p.gone && p.seen < 0.02));
    for (const w of this.waves) w.t += dt; this.waves = this.waves.filter((w) => w.t < 3.6);
    const turn = (f, want, rate) => { let d = want - f.a; d = Math.atan2(Math.sin(d), Math.cos(d)); f.a += d * Math.min(1, dt * rate); };
    for (const f of this.school ?? []) {
      let want = f.a + Math.sin(this.t * 0.4 + f.ph) * 0.35; let sp = 0.24; const p = lights.length ? lights.reduce((a, b) => (Math.hypot(a.x * 4 * A - f.x, 4 - a.y * 4 - f.y) < Math.hypot(b.x * 4 * A - f.x, 4 - b.y * 4 - f.y) ? a : b)) : null;
      if (p) { const cx = p.x * 4 * A; const cy = 4 - p.y * 4; const R = p.r * 4 * f.ring; const dx = f.x - cx; const dy = f.y - cy; const L = Math.hypot(dx, dy); const tang = Math.atan2(dy, dx) + (Math.PI / 2) * f.dir; const pull = Math.max(-1, Math.min(1, (L - R) / R)) * 1.35; want = tang + pull * f.dir; sp = 0.24 + Math.min(0.75, Math.abs(L - R) * 0.42); }
      else if (f.x < 0.2 || f.x > 4 * A - 0.2 || f.y < 0.2 || f.y > 3.8) want = Math.atan2(2 - f.y, 2 * A - f.x);
      if (this.scare && performance.now() - this.scare.t < 600) { const d = Math.hypot(f.x - this.scare.x, f.y - this.scare.y); if (d < 0.8) { want = Math.atan2(f.y - this.scare.y, f.x - this.scare.x); sp = 1.5; } }
      { const [X, Y] = this.px(f.x, f.y); const hid = (this.keep ?? []).some((r) => X > r[0] && X < r[2] && Y > r[1] && Y < r[3]); f.deep = (f.deep ?? 0) + ((hid ? 1 : 0) - (f.deep ?? 0)) * Math.min(1, dt * 3.2); } // 有字的地方,魚潛深一點
      turn(f, want, 1.6); f.v += (sp - f.v) * dt * 2; f.x += Math.cos(f.a) * f.v * dt; f.y += Math.sin(f.a) * f.v * dt; f.ph += dt * (2.4 + f.v * 9);
    }
    for (const [id, g] of this.guests) {
      const p = this.pots.find((q) => q.id === g.pot) ?? this.pots.find((q) => q.on) ?? this.pots[0]; const cx = (p?.x ?? 0.5) * 4 * A; const cy = 4 - (p?.y ?? 0.5) * 4; const R = (p?.r ?? 0.2) * 4; let tx; let ty; let sp = 0.5;
      if (g.end === 'home') { tx = cx; ty = cy; sp = 1.5; if (Math.hypot(g.x - cx, g.y - cy) < R * 0.5) { this.ripple(g.x, g.y, 1.2); this.guests.delete(id); continue; } if (Math.hypot(g.x - cx, g.y - cy) < R) g.al -= dt * 2.4; if (g.al <= 0) { this.ripple(g.x, g.y, 1.2); this.guests.delete(id); continue; } } else if (g.end === 'lost') { tx = -2; ty = g.y - 0.6; sp = 0.9; g.al -= dt * 0.45; if (g.al <= 0 || g.x < -0.8) { this.guests.delete(id); continue; } } else {
        g.al = Math.min(1, g.al + dt * 1.2); const [sx, sy] = this.from ?? [0.24 * A, 0.95]; const lane = g.lane * (sy > 2 ? -0.5 : 0.42); const ang = Math.PI * (1.02 - 0.15 * g.lane); const ex = cx + Math.cos(ang) * R * 1.45; const ey = cy + Math.sin(ang) * R * 1.45; const k = Math.min(1, g.k); tx = sx + (ex - sx) * k; ty = sy + lane + (ey - sy - lane) * k + Math.sin(k * 5 + this.t * 0.22 + g.lane) * 0.12; const d = Math.hypot(tx - g.x, ty - g.y); sp = Math.min(1.6, d * 1.1 + 0.03); if (d < 0.14) { tx = cx; ty = cy; }
      }
      turn(g, Math.atan2(ty - g.y, tx - g.x), 2.6); g.v += (sp - g.v) * dt * 3; g.x += Math.cos(g.a) * g.v * dt; g.y += Math.sin(g.a) * g.v * dt; g.ph += dt * (2.6 + g.v * 8);
    }
  }
  draw() {
    const gl = this.gl; if (!this.w) return; const P = new Float32Array(12); const C = new Float32Array(12); const flick = (p) => p.lit * (p.on && p.lit < 0.5 ? 0.72 + 0.28 * Math.sin(this.t * 37) : 1);
    this.pots.slice(0, 3).forEach((p, i) => { P.set([p.x * 4 * this.asp, 4 - p.y * 4, p.r * 4 * 0.84, flick(p) * p.seen], i * 4); C.set([...TINT[p.kind], DEEP[p.kind]], i * 4); });
    const W = new Float32Array(32); this.waves.forEach((w, i) => W.set([w.x, w.y, w.t, w.k], i * 4));
    const tri = (o, w, h) => { gl.useProgram(o.p); gl.uniform4fv(o.u.uP, P); gl.uniform4fv(o.u.uC, C); gl.uniform2f(o.u.uR, w, h); gl.uniform1f(o.u.uT, this.t); if (o.u.uW) gl.uniform4fv(o.u.uW, W); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, this.lw, this.lh); tri(this.pW, this.lw, this.lh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.c.width, this.c.height); gl.useProgram(this.pB.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.fbT); gl.uniform1i(this.pB.u.uX, 0); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.loaded) { gl.bindBuffer(gl.ARRAY_BUFFER, this.strip); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); for (const f of this.school) this.fish(f, 0.92 * (1 - 0.9 * (f.deep ?? 0))); for (const p of this.pots) this.pot(p, flick(p)); for (const g of this.guests.values()) this.fish({ ...g, s: 0.92, k: g.f }, Math.max(0, g.al)); }
    gl.blendFunc(gl.ONE, gl.ONE); tri(this.pL, this.c.width, this.c.height); this.onFrame?.(this);
  }
  sprite(o, x, y, w, h, a, sw) { const gl = this.gl; gl.uniform4f(o.u.uQ, x, y, w, h); gl.uniform3f(o.u.uA, Math.cos(a), Math.sin(a), 0); gl.uniform1f(o.u.uAsp, this.asp); gl.uniform3f(o.u.uSw, ...sw); }
  fish(f, al) {
    const gl = this.gl; const o = this.pF; const t = this.tex[`f${f.k}`]; gl.useProgram(o.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.uniform1i(o.u.uX, 0); const c = [0, 0, 0]; let s = 0;
    for (const p of this.pots) { const L = Math.hypot(p.x * 4 * this.asp - f.x, 4 - p.y * 4 - f.y) / (p.r * 4); const i = p.lit / (0.4 + L * L * 0.55); s += i; TINT[p.kind].forEach((v, j) => { c[j] += v * i; }); }
    gl.uniform4f(o.u.uL, c[0], c[1], c[2], 1); gl.uniform2f(o.u.uZ, al, s); const w = f.s; const h = w / t.asp; const sw = [0.085, f.ph * 2.2, h / w]; const n = this.pots.reduce((m, p) => (p.lit > (m?.lit ?? 0.2) ? p : m), null);
    if (n) { const dx = f.x - n.x * 4 * this.asp; const dy = f.y - 4 + n.y * 4; const L = Math.hypot(dx, dy) || 1; gl.uniform4f(o.u.uL, 0, 0, 0, 0); gl.uniform2f(o.u.uZ, al * 0.62 * n.lit, s); this.sprite(o, f.x + (dx / L) * 0.13, f.y + (dy / L) * 0.13, w * 1.05, h * 1.12, f.a, sw); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 38); gl.uniform4f(o.u.uL, c[0], c[1], c[2], 1); gl.uniform2f(o.u.uZ, al, s); }
    this.sprite(o, f.x, f.y, w, h, f.a, sw); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 38);
  }
  pot(p, on) {
    const gl = this.gl; const o = this.pP; gl.useProgram(o.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[p.kind].t); gl.uniform1i(o.u.uX, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tex.off.t); gl.uniform1i(o.u.uY, 1); gl.uniform1f(o.u.uT, this.t); gl.uniform2f(o.u.uZ, p.seen, on); const d = p.r * 8 / 0.84; this.sprite(o, p.x * 4 * this.asp, 4 - p.y * 4, d, d, 0, [0, 0, 1]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 38);
  }
  // 跑不順就自己降水面解析度,舊手機也能看
  pace(ms) { if (ms > 400) return; this.ms = (this.ms ?? 16) * 0.95 + ms * 0.05; this.n = (this.n ?? 0) + 1; if (this.n > 50 && this.ms > 27 && (this.q ?? 1) > 0.35) { this.q = (this.q ?? 1) * 0.7; this.n = 0; this.size(); } }
  once() { if (!this.gl) return; for (let i = 0; i < 90; i += 1) this.step(1 / 12); this.draw(); }
  run() { if (!this.gl || this.going || calm) return; this.going = true; let t0 = performance.now(); const f = (t) => { if (!this.seen || document.hidden) { this.going = false; return; } const ms = t - t0; const dt = Math.min(0.05, ms / 1000); t0 = t; this.pace(ms); this.step(dt); this.draw(); requestAnimationFrame(f); }; requestAnimationFrame(f); }
}
