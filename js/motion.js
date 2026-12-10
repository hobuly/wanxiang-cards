/* 动效引擎：一条时间线 + 弹簧 + 3D 变换合成。
 * 全部走同一个 requestAnimationFrame，60fps，所有动画可被时间线统一编排。
 * 变换属性：x y z scale scaleX scaleY rx ry rz skewX
 * 其它属性：opacity blur brightness saturate clipT clipR clipB clipL（clip-path inset 百分比）
 * 任意 CSS 变量：'--name'，任意带单位的 CSS 属性：{width:'120px'}
 */
(() => {
'use strict';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

const EASE = {
  linear: t => t,
  inQuad: t => t * t,
  outQuad: t => 1 - (1 - t) * (1 - t),
  inOutQuad: t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: t => t * t * t,
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuart: t => 1 - Math.pow(1 - t, 4),
  inOutQuart: t => (t < .5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
  outExpo: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: t => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  inOutExpo: t => (t <= 0 ? 0 : t >= 1 ? 1 : t < .5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
  outBack: t => { const s = 1.70158; return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); },
  outBackSoft: t => { const s = 1.05; return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); },
  inBack: t => { const s = 1.70158; return (s + 1) * t * t * t - s * t * t; },
  outElastic: t => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - .75) * (2 * Math.PI) / 3) + 1),
};

const TRANSFORM = new Set(['x', 'y', 'z', 'scale', 'scaleX', 'scaleY', 'rx', 'ry', 'rz', 'skewX']);
const FILTER = new Set(['blur', 'brightness', 'saturate']);
const CLIP = ['clipT', 'clipR', 'clipB', 'clipL'];

const base = () => ({
  x: 0, y: 0, z: 0, scale: 1, scaleX: 1, scaleY: 1, rx: 0, ry: 0, rz: 0, skewX: 0,
  opacity: 1, blur: 0, brightness: 1, saturate: 1,
  clipT: 0, clipR: 0, clipB: 0, clipL: 0,
});

function stateOf(el) {
  if (!el.__m) {
    el.__m = base();
    el.__mv = {};
    const cs = getComputedStyle(el);
    if (cs.opacity !== '' && cs.opacity !== '1') el.__m.opacity = parseFloat(cs.opacity);
  }
  return el.__m;
}

function apply(el) {
  const s = el.__m;
  let tf = '';
  if (s.x || s.y || s.z) tf += 'translate3d(' + s.x.toFixed(2) + 'px,' + s.y.toFixed(2) + 'px,' + s.z.toFixed(2) + 'px) ';
  if (s.rx) tf += 'rotateX(' + s.rx.toFixed(2) + 'deg) ';
  if (s.ry) tf += 'rotateY(' + s.ry.toFixed(2) + 'deg) ';
  if (s.rz) tf += 'rotateZ(' + s.rz.toFixed(2) + 'deg) ';
  if (s.skewX) tf += 'skewX(' + s.skewX.toFixed(2) + 'deg) ';
  if (s.scale !== 1 || s.scaleX !== 1 || s.scaleY !== 1) {
    tf += 'scale(' + (s.scale * s.scaleX).toFixed(4) + ',' + (s.scale * s.scaleY).toFixed(4) + ') ';
  }
  el.style.transform = tf || 'none';
  el.style.opacity = s.opacity.toFixed(3);
  if (s.blur || s.brightness !== 1 || s.saturate !== 1) {
    el.style.filter = (s.blur ? 'blur(' + s.blur.toFixed(2) + 'px) ' : '')
      + (s.brightness !== 1 ? 'brightness(' + s.brightness.toFixed(3) + ') ' : '')
      + (s.saturate !== 1 ? 'saturate(' + s.saturate.toFixed(3) + ') ' : '');
  } else el.style.filter = '';
  if (s.clipT || s.clipR || s.clipB || s.clipL) {
    el.style.clipPath = 'inset(' + s.clipT.toFixed(2) + '% ' + s.clipR.toFixed(2) + '% ' + s.clipB.toFixed(2) + '% ' + s.clipL.toFixed(2) + '%)';
  } else el.style.clipPath = '';
}

function readProp(el, prop) {
  if (prop in el.__m) return el.__m[prop];
  if (prop.startsWith('--')) return parseFloat(getComputedStyle(el).getPropertyValue(prop)) || 0;
  return parseFloat(getComputedStyle(el)[prop]) || 0;
}

function writeRaw(el, prop, v) {
  if (prop.startsWith('--')) el.style.setProperty(prop, v.toFixed(3));
  else el.style[prop] = typeof v === 'number' ? v.toFixed(2) + 'px' : v;
}

const running = new Set();
let raf = 0, lastT = 0, manual = false, rate = 1;
function tick(now) {
  if (manual) { raf = 0; return; }
  const dt = Math.min(48, now - lastT || 16) * rate;
  lastT = now;
  clock = (clock || now) + dt;
  for (const job of Array.from(running)) job(dt, clock);
  /* 特殊卡材质层跟着同一个时钟走：真实播放与手动截图推进用同一条路径，
     保证「拍到的帧」与「玩家看到的帧」是同一套计算 */
  if (window.SpecialFinish && window.SpecialFinish.tick) window.SpecialFinish.tick(clock);
  raf = running.size ? requestAnimationFrame(tick) : 0;
}
function pump(job) {
  running.add(job);
  if (!raf && !manual) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
}
function unpump(job) { running.delete(job); }
/** 手动时钟：演示/截图用，演出完全由 advance() 推进 */
function setManual(v) {
  manual = !!v;
  if (manual && raf) { cancelAnimationFrame(raf); raf = 0; }
  else if (!manual && running.size) pump(running.values().next().value);
}
let fakeT = 0, clock = 0;
async function advance(ms, step = 16) {
  // 一次推进里 fake 会跑到真实时间前面，所以下一次必须接着上一次，不能回到 performance.now()
  let left = ms, fake = Math.max(fakeT, performance.now());
  while (left > 0) {
    const d = Math.min(step, left);
    fake += d;
    clock = fake;
    for (const job of Array.from(running)) job(d, fake);
    if (window.GLFX && window.GLFX.step) window.GLFX.step(fake);
    if (window.FX && window.FX.step) window.FX.step(fake);
    if (window.SpecialFinish && window.SpecialFinish.tick) window.SpecialFinish.tick(fake);
    left -= d;
    await new Promise(r => setTimeout(r, 0));
  }
  fakeT = fake;
  return fake;
}
/** 等待：走同一个 rAF 时钟，避免 setTimeout 与动画漂移 */
function wait(ms) {
  if (ms <= 0) return Promise.resolve();
  return new Promise(res => {
    let t = 0;
    const job = dt => { t += dt; if (t >= ms) { running.delete(job); res(); } };
    pump(job);
  });
}

/* ---------- 时间线 ---------- */
class Timeline {
  constructor() {
    this.items = [];
    this.cursor = 0;
    this.time = 0;
    this.total = 0;
    this.job = null;
    this.done = null;
    this.touched = new Set();
  }
  /** 在游标处（或 opts.at）给元素加一段补间 */
  to(el, props, o = {}) {
    const els = el instanceof Element ? [el] : Array.from(el || []);
    const stagger = o.stagger || 0;
    els.forEach((node, i) => {
      const at = (o.at != null ? o.at : this.cursor) + i * stagger;
      const dur = o.dur != null ? o.dur : 400;
      for (const prop in props) {
        this.items.push({
          el: node, prop, to: props[prop], from: null, at, dur,
          ease: typeof o.ease === 'function' ? o.ease : EASE[o.ease || 'outCubic'],
          started: false, done: false,
        });
        if (at + dur > this.total) this.total = at + dur;
      }
    });
    return this;
  }
  set(el, props, o = {}) { return this.to(el, props, Object.assign({ dur: 0 }, o)); }
  /** 游标后移 */
  wait(ms) { this.cursor += ms; return this; }
  at(ms) { this.cursor = ms; return this; }
  call(fn, at) {
    this.items.push({ fn, at: at != null ? at : this.cursor, dur: 0, fired: false });
    if (this.cursor > this.total) this.total = this.cursor;
    return this;
  }
  play() {
    if (this.job) return this.done;
    this.done = new Promise(res => { this._resolve = res; });
    this.job = (dt) => {
      this.time += dt;
      const t = this.time;
      this.touched.clear();
      for (const it of this.items) {
        if (it.fn) { if (!it.fired && t >= it.at) { it.fired = true; it.fn(); } continue; }
        if (it.done) continue;
        if (t < it.at) continue;
        if (!it.started) {
          it.started = true;
          stateOf(it.el);
          it.from = it.from != null ? it.from : readProp(it.el, it.prop);
        }
        const p = it.dur <= 0 ? 1 : clamp((t - it.at) / it.dur, 0, 1);
        const v = lerp(it.from, it.to, it.ease(p));
        if (TRANSFORM.has(it.prop) || FILTER.has(it.prop) || CLIP.includes(it.prop) || it.prop === 'opacity') {
          it.el.__m[it.prop] = v;
        } else writeRaw(it.el, it.prop, v);
        this.touched.add(it.el);
        if (p >= 1) it.done = true;
      }
      for (const el of this.touched) apply(el);
      if (t >= this.total && this.items.every(i => i.fn ? i.fired : i.done)) this.finish();
    };
    pump(this.job);
    return this.done;
  }
  finish() {
    running.delete(this.job);
    this.job = null;
    if (this._resolve) this._resolve();
  }
  cancel() {
    if (this.job) { running.delete(this.job); this.job = null; }
    if (this._resolve) this._resolve();
  }
}

/* ---------- 弹簧 ---------- */
function spring(el, props, o = {}) {
  const els = el instanceof Element ? [el] : Array.from(el || []);
  const k = o.stiffness != null ? o.stiffness : 190;
  const c = o.damping != null ? o.damping : 20;
  const m = o.mass != null ? o.mass : 1;
  return Promise.all(els.map((node, idx) => new Promise(res => {
    const delay = (o.delay || 0) + idx * (o.stagger || 0);
    const keys = Object.keys(props);
    let t = -delay;
    let settled = false;
    const job = (dt) => {
      t += dt;
      if (t < 0) return;
      const s = stateOf(node);
      const v = node.__mv;
      let moving = false;
      const h = Math.min(8, dt) / 1000 * 2;
      for (const key of keys) {
        const target = props[key];
        const cur = s[key];
        const vel = v[key] || 0;
        const acc = (-k * (cur - target) - c * vel) / m;
        const nv = vel + acc * h;
        const nc = cur + nv * h;
        v[key] = nv;
        s[key] = nc;
        if (Math.abs(nv) > 0.02 || Math.abs(nc - target) > 0.02) moving = true;
      }
      apply(node);
      if (!moving) { settled = true; running.delete(job); res(); }
    };
    if (o.from) { const s = stateOf(node), v = node.__mv; for (const key in o.from) { s[key] = o.from[key]; v[key] = 0; } apply(node); }
    pump(job);
    setTimeout(() => { if (!settled) { running.delete(job); const s = stateOf(node); for (const key of keys) { s[key] = props[key]; delete node.__mv[key]; } apply(node); res(); } }, delay + 2400);
  })));
}

/* ---------- 小工具 ---------- */
function split(el) {
  const text = el.textContent;
  el.textContent = '';
  const out = [];
  for (const ch of text) {
    const s = document.createElement('span');
    s.className = 'kchar';
    s.textContent = ch === ' ' ? '\u00a0' : ch;
    el.appendChild(s);
    out.push(s);
  }
  return out;
}

function countUp(el, from, to, dur, fmt) {
  const t0 = performance.now();
  return new Promise(res => {
    const loop = () => {
      const p = clamp((performance.now() - t0) / dur, 0, 1);
      const v = Math.round(lerp(from, to, EASE.outExpo(p)));
      el.textContent = fmt ? fmt(v) : v;
      if (p < 1) requestAnimationFrame(loop); else res();
    };
    loop();
  });
}

function shake(el, amp, dur) {
  const tl = new Timeline();
  const steps = 9;
  for (let i = 0; i < steps; i++) {
    const k = 1 - i / steps;
    tl.to(el, { x: (Math.random() - .5) * 2 * amp * k, y: (Math.random() - .5) * 2 * amp * k }, { at: i * dur / steps, dur: dur / steps, ease: 'linear' });
  }
  tl.to(el, { x: 0, y: 0 }, { at: dur, dur: 60 });
  return tl.play();
}

/** 指针驱动的 3D 倾斜：移动时跟随，离开时弹簧回正 */
function tilt(el, o = {}) {
  const max = o.max != null ? o.max : 14;
  const inner = o.inner || el;
  let tx = 0, ty = 0;
  el.addEventListener('pointermove', e => {
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - .5;
    const py = (e.clientY - r.top) / r.height - .5;
    const s = stateOf(inner);
    s.ry = px * max * 2;
    s.rx = -py * max * 2;
    inner.style.setProperty('--mx', (px * 100 + 50).toFixed(1) + '%');
    inner.style.setProperty('--my', (py * 100 + 50).toFixed(1) + '%');
    apply(inner);
  });
  el.addEventListener('pointerleave', () => {
    const s = stateOf(inner);
    spring(inner, { rx: 0, ry: 0 }, { stiffness: 160, damping: 18, from: { rx: s.rx, ry: s.ry } });
  });
  return { stop() { tx = ty = 0; } };
}

window.Motion = { Timeline, spring, split, countUp, shake, tilt, wait, advance, setManual,
  setRate: value => { rate = clamp(Number(value) || 1, 1, 4); }, getRate: () => rate,
  EASE, stateOf, apply, lerp, clamp, pump, unpump, jobCount: () => running.size, now: () => clock, seek: (ms) => { clock = ms; if (window.SpecialFinish && window.SpecialFinish.tick) window.SpecialFinish.tick(ms); return ms; } };
})();
