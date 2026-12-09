/* 表现层：粒子、音效合成、与 WebGL 特效层的桥接。
 * 粒子用 Canvas 2D 加法混合（lighter），分四种形态：火花（带拖尾）、碎片（旋转四边形）、光点、冲击环。
 */
(() => {
'use strict';
const C = window.Core;
const G = window.GLFX;

/* ---------- 音效（WebAudio 合成，无外部素材） ---------- */
let AC = null, master = null, soundOn = true, unlocked = false;
['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => { unlocked = true; }, { passive: true }));
function audio() {
  if (!soundOn || !unlocked) return null;
  if (!AC) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    AC = new Ctx();
    master = AC.createGain();
    master.gain.value = 0.5;
    master.connect(AC.destination);
  }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(type, f0, f1, t, dur, vol, attack = 0.01) {
  const ac = audio();
  if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}
function noise(t, dur, vol, f0 = 2000, f1 = 800, q = 1) {
  const ac = audio();
  if (!ac) return;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = q;
  bp.frequency.setValueAtTime(f0, t);
  bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp).connect(g).connect(master);
  src.start(t);
}
const SCALE = [293.66, 369.99, 440, 554.37, 587.33, 739.99, 880, 1108.73];
function sfx(kind, tier = 0) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  switch (kind) {
    case 'goldCharge':
      tone('sine',92,128,t,1.15,.12,.8);tone('sine',1480,1480,t+.5,.35,.035);break;
    case 'goldStrike':
      noise(t,.24,.12,2800,480,.7);tone('sine',120,46,t,.5,.2);
      tone('triangle',1240,1190,t+.015,.72,.06);tone('sine',2370,2320,t+.025,.5,.025);break;
    case 'nav': tone('sine', 660, 880, t, 0.09, 0.10); break;
    case 'claim': tone('triangle', 587, 587, t, 0.1, 0.15); tone('triangle', 880, 880, t + 0.09, 0.18, 0.15); break;
    case 'tear': noise(t, 0.5, 0.26, 3400, 700, 0.8); tone('sawtooth', 180, 90, t, 0.25, 0.06); break;
    case 'rip': noise(t, 0.07, 0.04 + 0.12 * tier, 5200, 2600, 1.1); break;
    case 'whoosh': noise(t, 0.42, 0.16, 400, 2600, 0.6); break;
    case 'flip': noise(t, 0.14, 0.14, 2200, 1200, 0.9); break;
    case 'tick': tone('sine', 520, 400, t, 0.07, 0.05); break;
    /* 期待期：这里第二个参数是秒数 */
    case 'charge': {
      const d = Math.max(0.3, tier);
      noise(t, d, 0.15, 420, 5200, 0.9);
      tone('sine', 170, 760, t, d, 0.11, d * 0.85);
      tone('triangle', 85, 380, t, d, 0.08, d * 0.85);
      break;
    }
    case 'deal': noise(t, 0.09, 0.09, 3000, 1800, 1.2); break;
    case 'level': [0, 2, 4, 6].forEach((s, i) => tone('triangle', SCALE[s], SCALE[s], t + i * 0.09, 0.3, 0.15)); break;
    case 'form': [2, 4, 5, 7].forEach((s, i) => tone('sine', SCALE[s], SCALE[s], t + i * 0.07, 0.26, 0.14)); break;
    case 'dup': tone('sine', 220, 160, t, 0.22, 0.16); break;
    case 'impact':
      tone('sine', tier >= 5 ? 120 : 140, 36, t, tier >= 5 ? 0.7 : 0.5, tier >= 5 ? 0.4 : 0.34);
      noise(t, tier >= 5 ? 0.5 : 0.35, tier >= 5 ? 0.26 : 0.2, 900, 200, 0.5);
      break;
    case 'shimmer':
      for (let i = 0; i < 6; i++) tone('sine', 1200 + i * 260, 1400 + i * 300, t + i * 0.045, 0.22, 0.05);
      break;
    case 'reveal': {
      if (tier <= 1) { tone('sine', 392, 392, t, 0.18, 0.05); break; }   // C / N：只有一声轻响
      const notes = [0, 0, 2, 4, 6, 8][tier];
      for (let i = 0; i < notes; i++) tone(tier >= 4 ? 'triangle' : 'sine', SCALE[i], SCALE[i], t + i * 0.055, 0.36, 0.13);
      if (tier >= 4) { noise(t, 0.7, 0.11, 5200, 1400, 0.7); tone('sine', 110, 55, t, 0.6, 0.22); }
      if (tier >= 5) { tone('sawtooth', 880, 1760, t + 0.05, 0.5, 0.05); noise(t + 0.1, 1.0, 0.09, 7000, 2000, 0.5); }
      break;
    }
  }
}
function setSound(on) { soundOn = !!on; if (!soundOn && AC) AC.suspend(); }

/* ---------- 粒子 ---------- */
const cv = document.getElementById('fx');
const ctx = cv.getContext('2d');
let particles = [], emitters = [], raf = 0, last = 0, manual = false, reduced = false;
function setReduced(v) { reduced = !!v; }
/* 定时发射器：余辉、彩带雨这类要持续一小段时间的粒子，走同一个时钟，可被手动推进 */
function schedule(o) { emitters.push(Object.assign({ t: 0, acc: 0 }, o)); }
function size() {
  if (manual) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(innerWidth * dpr);
  cv.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', size);
size();
const TIER_COLORS = [
  ['#a9b6cc', '#c9d3e3', '#eef2f8'],
  ['#9aa6ba', '#d5dbe6', '#ffffff'],
  ['#2f7bff', '#6fb0ff', '#d6ecff'],
  ['#8b4dff', '#ff6fd0', '#ffd0f4'],
  ['#ff9f0a', '#ffd93c', '#fff6d0'],
  ['#a24bff', '#4a7dff', '#22d3c8', '#ff9f0a', '#ffd60a', '#ff5ce0'],
];

function emit(x, y, count, o = {}) {
  const colors = o.colors || TIER_COLORS[0];
  for (let i = 0; i < count; i++) {
    const ang = (o.angle ?? -Math.PI / 2) + (Math.random() - 0.5) * (o.spread ?? Math.PI);
    const sp = (o.speed?.[0] ?? 80) + Math.random() * ((o.speed?.[1] ?? 400) - (o.speed?.[0] ?? 80));
    const r0 = (o.r0 || 0) * (0.55 + Math.random() * 0.75);
    const sx = x + Math.cos(ang) * r0, sy = y + Math.sin(ang) * r0;
    particles.push({
      kind: o.kind || 'spark',
      x: sx, y: sy, px: sx, py: sy,
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
      life: 0,
      max: (o.life?.[0] ?? 0.5) + Math.random() * ((o.life?.[1] ?? 1.2) - (o.life?.[0] ?? 0.5)),
      size: (o.size?.[0] ?? 1.5) + Math.random() * ((o.size?.[1] ?? 4) - (o.size?.[0] ?? 1.5)),
      color: colors[Math.floor(Math.random() * colors.length)],
      gravity: o.gravity ?? 420, drag: o.drag ?? 2,
      rot: Math.random() * 6.283, vrot: (Math.random() - .5) * 14,
      grow: o.grow || 0,
    });
  }
  if (!raf && !manual) { last = performance.now(); raf = requestAnimationFrame(loop); }
}

function step(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)) * (window.Motion ? window.Motion.getRate() : 1);
  last = now;
  if (emitters.length) {
    emitters = emitters.filter(e => {
      e.t += dt; e.acc += dt;
      let guard = 0;
      while (e.acc >= e.every && e.t <= e.dur && guard++ < 8) { e.acc -= e.every; e.fn(); }
      return e.t < e.dur;
    });
  }
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = 'lighter';
  particles = particles.filter(p => {
    p.life += dt;
    if (p.life >= p.max) return false;
    p.px = p.x; p.py = p.y;
    p.vy += p.gravity * dt;
    const k = Math.exp(-p.drag * dt);
    p.vx *= k; p.vy *= k;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.rot += p.vrot * dt;
    const t = p.life / p.max;
    const a = p.kind === 'ring' ? (1 - t) : Math.min(1, (1 - t) * 1.6);
    ctx.globalAlpha = Math.max(0, a);
    if (p.kind === 'ring') {
      p.size += p.grow * dt;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(0.5, 3 * (1 - t));
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.kind === 'shard') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      const w = p.size * 2.4, h = p.size * 0.7;
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0); ctx.lineTo(0, -h / 2); ctx.lineTo(w / 2, 0); ctx.lineTo(0, h / 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (p.kind === 'star') {
      /* 四角星：现实宝可梦特殊卡落定时的锐利星光，不是圆点 */
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      const r = p.size * 2.4, q = r * 0.17;
      ctx.beginPath();
      ctx.moveTo(0, -r); ctx.lineTo(q, -q); ctx.lineTo(r, 0); ctx.lineTo(q, q);
      ctx.lineTo(0, r); ctx.lineTo(-q, q); ctx.lineTo(-r, 0); ctx.lineTo(-q, -q);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (p.kind === 'dot') {
      const dr = Math.max(0.5, p.size * 2.2);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, dr);
      g.addColorStop(0, p.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, dr, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size * (1 - t * 0.6);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    return true;
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  return particles.length > 0 || emitters.length > 0;
}
function loop(now) {
  if (manual) { raf = 0; return; }
  raf = step(now) ? requestAnimationFrame(loop) : 0;
}
function setManual(v) {
  manual = !!v;
  if (manual && raf) { cancelAnimationFrame(raf); raf = 0; }
}

/** 在屏幕坐标处放一档稀有度的粒子。
 *  档位落差是刻意的：C/N 只有一圈尘埃和三四颗微粒，R 单环，SR 起才有碎片，SSR/UR 才有多层冲击环。 */
function burstAt(x, y, tier, dens = 1) {
  const colors = TIER_COLORS[tier] || TIER_COLORS[0];
  const r0 = 30 + tier * 14;
  const n = v => Math.max(1, Math.round(v * dens));
  if (tier <= 1) {
    emit(x, y, n(tier ? 5 : 3), { kind: 'dot', colors, r0: r0 * 0.6, spread: Math.PI * 2, speed: [20, 70], life: [0.5, 0.9], size: [1.4, 2.6], gravity: -10, drag: 1.6 });
    emit(x, y, 1, { kind: 'ring', colors: [colors[0]], speed: [0, 0], life: [0.42, 0.42], size: [8], grow: tier ? 170 : 120, gravity: 0, drag: 0 });
    return;
  }
  const k = tier - 2;                       // 0..3
  emit(x, y, n(10 + k * 9), { colors, r0, spread: Math.PI * 2, speed: [90, 240 + k * 110], life: [0.5, 0.9 + k * 0.3], size: [1.2, 2.2 + k * 0.5], gravity: 120, drag: 2.2 });
  emit(x, y, n(4 + k * 5), { kind: 'dot', colors, r0, spread: Math.PI * 2, speed: [30, 120 + k * 50], life: [0.6, 1.3], size: [2, 3.6 + k * 1.2], gravity: -30, drag: 1.4 });
  if (tier >= 3) emit(x, y, n(4 + (tier - 3) * 7), { kind: 'shard', colors, r0, spread: Math.PI * 2, speed: [140, 320 + tier * 60], life: [0.7, 1.4], size: [3, 5 + tier], gravity: 260, drag: 1.6 });
  if (tier >= 4) {
    emit(x, y, n(22 + (tier - 4) * 16), { colors: ['#fff6d0', '#ffe9a6', '#ffffff'], r0: r0 * 1.4, spread: Math.PI * 2, speed: [180, 520], life: [0.4, 0.9], size: [0.8, 1.8], gravity: 0, drag: 2.8 });
    emit(x, y, 1, { kind: 'ring', colors: [colors[1]], speed: [0, 0], life: [0.7, 0.7], size: [14], grow: 420 + (tier - 4) * 260, gravity: 0, drag: 0 });
  }
  emit(x, y, 1, { kind: 'ring', colors: [colors[0]], speed: [0, 0], life: [0.5 + tier * 0.06, 0.5 + tier * 0.06], size: [10], grow: 220 + tier * 70, gravity: 0, drag: 0 });
}

/** 期待期粒子：从四周向卡片中心收束的拉丝 + 缓慢上浮的光点 */
function chargeAt(x, y, tier, dur) {
  const colors = TIER_COLORS[tier] || TIER_COLORS[0];
  const n = tier >= 5 ? 46 : 30;
  schedule({
    dur, every: dur / n,
    fn: () => {
      const a = Math.random() * 6.283, r0 = 150 + Math.random() * 190;
      emit(x + Math.cos(a) * r0, y + Math.sin(a) * r0, 1, { colors, kind: 'spark', angle: a + Math.PI, spread: 0.14, speed: [240, 400], life: [0.32, 0.48], size: [1.2, 2.4], gravity: 0, drag: 0.5 });
    }
  });
  schedule({
    dur, every: dur / 8,
    fn: () => emit(x + (Math.random() - .5) * 90, y + 40 + Math.random() * 60, 1, { kind: 'dot', colors, speed: [10, 40], angle: -Math.PI / 2, spread: 0.8, life: [0.6, 1.0], size: [2, 4], gravity: -60, drag: 1 })
  });
}

/** 余辉：高档卡落定后，卡片周围持续上浮的光点 */
function afterglow(x, y, tier, dur, width = 300, height = 400) {
  const colors = TIER_COLORS[tier] || TIER_COLORS[0];
  schedule({
    dur, every: 110,
    fn: () => {
      const side = Math.random() < .5 ? -1 : 1;
      emit(x + side * (width / 2 + 7 + Math.random() * 10), y + (Math.random() - .5) * height * .9, 1,
        { kind: 'spark', colors, speed: [8, 24], angle: -Math.PI / 2, spread: .28, life: [.6, 1.1], size: [1, 2], gravity: -24, drag: .9 });
    }
  });
}

/** UR 专属：全屏彩带雨 */
function confetti() {
  const colors = TIER_COLORS[5];
  schedule({
    dur: 1500, every: 45,
    fn: () => {
      emit(Math.random() * innerWidth, -20, 1, { kind: 'shard', colors, speed: [60, 140], angle: Math.PI / 2, spread: 0.5, life: [1.6, 2.6], size: [3, 6], gravity: 210, drag: 0.8 });
      emit(Math.random() * innerWidth, -20, 1, { kind: 'spark', colors: ['#ffffff'], speed: [80, 180], angle: Math.PI / 2, spread: 0.4, life: [1.0, 1.8], size: [0.8, 1.4], gravity: 160, drag: 1.2 });
    }
  });
}

function edgeReveal(tier, x, y, width, height, quiet) {
  sfx('reveal', tier);
  if (quiet) return;
  if (tier >= 4) sfx('shimmer');
  const colors = TIER_COLORS[tier] || TIER_COLORS[3];
  for (const side of [-1,1]) {
    emit(x + side * (width / 2 + 10), y - height * .12, tier === 5 ? 18 : tier === 4 ? 12 : 6,
      {kind:tier===5?'shard':'spark',colors,angle:side<0?-Math.PI*.85:-Math.PI*.15,spread:.55,
       speed:[45,tier===5?180:110],life:[.4,1.1],size:[.8,tier===5?3.2:2],gravity:65,drag:1.8});
  }
}


/* A second, material-specific sparkle at reveal; independent of card rarity. */
function specialReveal(finish,x,y,width,height){
 if(reduced)return;
 const palettes={gold:['#ffe58c','#ffffff','#f8b83e'],prism:['#ff75d6','#75f3ff','#e5b3ff'],laser:['#64fff0','#ff80d4','#ffec91'],relief:['#ffffff','#adcfff','#ddc4ff'],seal:['#ffb9e8','#f7e9a6','#bfa0ff'],gloss:['#ffffff','#a9f8ff','#f9cdf0'],pearl:['#ffd4ed','#c6ecff','#fff0bf'],lentic:['#ffb0e7','#9ddcff','#fff39d']};
 const colors=palettes[finish]||palettes.prism;
 for(const side of [-1,1]){
  const px=x+side*(width*.48+5);
  emit(px,y+height*.15,22,{kind:'star',colors,angle:-Math.PI/2+side*.4,spread:1.1,speed:[45,175],life:[.65,1.35],size:[1.6,4.1],gravity:45,drag:1.3});
  emit(px,y-height*.2,12,{kind:finish==='prism'?'shard':'dot',colors,angle:side<0?Math.PI:0,spread:1.2,speed:[45,150],life:[.55,1.2],size:[1,3.5],gravity:30,drag:1.6});
 }
}

/* Gold-only second burst: warm filaments, falling leaf and edge stars. */
function goldAwakening(x,y,width,height){
 if(reduced)return;
 const colors=['#fff3ad','#ffd34c','#eea719','#ffe8a0'];
 sfx('impact',5);
 for(const side of [-1,1]){
  emit(x+side*width*.52,y+height*.14,44,{kind:'star',colors,angle:-Math.PI/2+side*.5,spread:1.5,speed:[75,310],life:[.9,2.1],size:[1.4,5],gravity:62,drag:1.1});
  emit(x+side*width*.52,y-height*.2,24,{kind:'shard',colors,angle:side<0?Math.PI:0,spread:1.8,speed:[70,235],life:[.8,1.8],size:[1.4,4],gravity:90,drag:.8});
 }
 schedule({dur:2100,every:48,fn:()=>{
  const side=Math.random()<.5?-1:1;
  emit(x+side*width*(.52+Math.random()*.3),y+height*(Math.random()-.45),3,{kind:'spark',colors,angle:-Math.PI/2,spread:.65,speed:[24,90],life:[.65,1.2],size:[1,2.4],gravity:-15,drag:.8});
 }});
}

/** 期待期：WebGL 收束光 + 向内粒子 + 上行音效 */
function charge(tier, x, y, dur, scale) {
  if (G.available()) G.charge(tier, x, y, dur, scale);
  chargeAt(x, y, tier, dur);
  sfx('charge', dur / 1000);
}

/** 稀有度演出：WebGL 爆发 + 粒子 + 音效 + 闪光，返回持续毫秒 */
function showBurst(tier, x, y, scale, dens, flash) {
  /* 减少动态效果：粒子密度降到四成，不闪白、不下彩带雨（闪白是光敏风险，必须关）。
     档位配色不动——降档会让 UR 卡出紫色光芒，颜色对不上卡框。
     dens = 粒子密度系数（连翻时压低，否则十张一起炸会糊成一片）；
     flash = false 时不闪屏、不下彩带雨、不放冲击音（留给聚光那一张）。 */
  const dur = G.available() ? G.burst(tier, x, y, scale) : 0;
  burstAt(x, y, tier, reduced ? 0.4 : (dens == null ? 1 : dens));
  if (tier >= 4 && !reduced && flash !== false) { G.flash(tier >= 5 ? 0.16 : 0.09, tier >= 5 ? 3.6 : 6); sfx('impact', tier); }
  if (tier >= 5 && !reduced && flash !== false) { sfx('shimmer'); confetti(); }
  sfx('reveal', tier);
  return dur || 700;
}

/** 清场：离开结果页时把残留的粒子、发射器、特效层都收掉 */
function clear() {
  particles = []; emitters = [];
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (G.clear) G.clear();
}

/** 撕包光柱 */
function tearBeam(x, y) { G.beam(1, x, y); }
function stopBeam() { G.beam(0); }

async function probe() {
  const ok = G.available();
  return { pack: true, cardBack: true, tear: true, burst: ok, urSplash: ok };
}

window.FX = {
  sfx, setSound, setReduced, emit, burstAt, showBurst, charge, chargeAt, afterglow, confetti, clear, tearBeam, stopBeam, probe, step, setManual,
  count: () => particles.length,
  emitters: () => emitters.length,
  specialReveal, goldAwakening, edgeReveal, TIER_COLORS, available: { pack: true, cardBack: true, tear: true, burst: true, urSplash: true },
};
})();
