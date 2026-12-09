/* WebGL 特效层：稀有度爆发、撕包光柱、全屏闪光。
 * 分辨率无关、60fps，画布混合模式为 screen：黑色等于透明。
 * 美术方向：不是「一个星芒换六种颜色」，而是六套不同的能量形态——
 *   C  尘埃环      N  微光       R  蓝色冲击波
 *   SR 棱镜碎片    SSR 金色圣光  UR 虹彩极光
 */
(() => {
'use strict';
/* pillar：爆发时的纵向光柱；charge：翻牌前的期待期时长（毫秒），只有 SSR/UR 有 */
const TIER_PARAMS = [
  { rays: 0,  rings: 1, chroma: 0.00, core: 0.30, shards: 0.0, aurora: 0.0, halo: 0.12, scale: 0.16, dur: 700,  pillar: 0,    charge: 0 },
  { rays: 6,  rings: 1, chroma: 0.00, core: 0.40, shards: 0.0, aurora: 0.0, halo: 0.20, scale: 0.20, dur: 800,  pillar: 0,    charge: 0 },
  { rays: 10, rings: 2, chroma: 0.10, core: 0.60, shards: 0.15, aurora: 0.0, halo: 0.32, scale: 0.26, dur: 950,  pillar: 0,    charge: 0 },
  { rays: 14, rings: 2, chroma: 0.30, core: 0.75, shards: 0.55, aurora: 0.0, halo: 0.42, scale: 0.32, dur: 1100, pillar: 0.25, charge: 0 },
  { rays: 22, rings: 3, chroma: 0.35, core: 0.95, shards: 0.45, aurora: 0.15, halo: 0.60, scale: 0.40, dur: 1300, pillar: 0.6,  charge: 560 },
  { rays: 30, rings: 4, chroma: 0.95, core: 1.15, shards: 0.80, aurora: 1.00, halo: 0.80, scale: 0.50, dur: 1700, pillar: 1.0,  charge: 950 },
];
const PALETTE = [
  ['#8f9bb3', '#c3ccdd', '#e6ebf5'],
  ['#7f8ba6', '#aab6cf', '#dfe6f2'],
  ['#1b5cff', '#4aa3ff', '#bfe4ff'],
  ['#6b2bff', '#c04bff', '#ff8ae0'],
  ['#ff7a00', '#ffc21a', '#fff3b0'],
  /* UR：虹色主调 —— 品红只是其中一环，靛与青把整体从「红色」拉到「虹」 */
  ['#a24bff', '#4a7dff', '#22d3c8'],
];

const VERT = 'attribute vec2 p;varying vec2 vUv;void main(){vUv=p*0.5+0.5;gl_Position=vec4(p,0.,1.);}';
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPos;
uniform vec2 uCPos;
uniform vec2 uBeamPos;
uniform float uBurst, uRays, uRings, uChroma, uCore, uShards, uAurora, uHalo, uScale, uFlash, uBeam, uPillar;
uniform float uCharge, uChargeScale;
uniform vec3 uA, uB, uColC, uCA, uCB;

float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x), f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p*=2.03; a*=.5; } return s; }
vec3 ramp(float k){ k=clamp(k,0.,1.); return mix(mix(uA,uB,smoothstep(0.,.5,k)), uColC, smoothstep(.5,1.,k)); }
vec3 irid(float k){ return .5+.5*cos(6.2831853*(k+vec3(0.,.33,.67))); }

void main(){
  vec2 asp=vec2(uRes.x/uRes.y,1.);
  vec2 p=(vUv-uPos)*asp;
  float r=length(p), a=atan(p.y,p.x);
  vec3 col=vec3(0.);

  if(uBurst>=0.){
    float t=uBurst;
    float e=1.-pow(1.-t,3.);
    float fade=1.-smoothstep(.42,1.,t);
    float R=(.10+.80*e)*uScale;

    // 冲击环：粗细随时间收窄，高档位带色散
    for(int i=0;i<4;i++){
      float fi=float(i);
      if(fi>=uRings) break;
      float rr=R*(1.-fi*.24);
      float w=mix(.005,.020,t)*(1.-fi*.15);
      float d=abs(r-rr);
      float ring=1.-smoothstep(0.,w,d);
      float glow=exp(-d/(w*3.5))*.30;
      vec3 rc=ramp(fi/max(1.,uRings-1.)+.12);
      if(uChroma>0.){
        float o=w*1.3*uChroma;
        ring+=(1.-smoothstep(0.,w,abs(r-rr-o)))*.3*uChroma;
        rc=mix(rc, irid(fi*.21+t*.5), uChroma*.24);
      }
      col+=rc*(ring+glow)*fade*(1.-fi*.2)*1.15;
    }

    // 光芒：数量随档位增加，角度缓慢旋转，长度按半径衰减
    if(uRays>0.){
      float ang=a+uTime*.18+sin(uTime*.7)*.05;
      float w1=abs(fract(ang/6.2831853*uRays)-.5)*2.;
      float sharp=mix(.03,.30,t);
      float ray=pow(max(0.,1.-w1), 1./max(.02,sharp)*.28);
      ray*=(1.-smoothstep(R*.10,R*2.0,r))*smoothstep(0.,R*.14,r);
      vec3 rc=ramp(.5+.5*sin(a*2.+uTime*1.3));
      rc=mix(rc, irid(a/6.2831853*2.+t), uChroma*.8);
      col+=rc*ray*fade*.72;
    }

    // 碎片：角向楔形，旋转并向外飞散
    if(uShards>0.){
      float k=14.;
      float sa=a+uTime*.35;
      float cell=floor(sa/6.2831853*k);
      float f=fract(sa/6.2831853*k)-.5;
      float h=hash(vec2(cell,7.));
      float start=.12+h*.35;
      float len=R*(.35+h*.9)*e;
      float sr=1.-smoothstep(0.,.02,abs(f)*(.6+h));
      float srange=smoothstep(start,start+len*.25,r)*(1.-smoothstep(start+len*.55,start+len,r));
      float alive=step(h,.25+uShards*.75);
      col+=ramp(h)*sr*srange*alive*fade*uShards*1.1;
    }

    // 核心辉光 + 光晕
    float core=exp(-r*r/(.006*uCore*(1.-t*.55)));
    col+=mix(uB,vec3(1.),.45)*core*fade*1.05*uCore;
    col+=uA*uHalo*exp(-r*r/(.09*uScale))*fade*.34;

    // 光柱：SR 以上才有，从卡片中心向上下延伸，随时间收窄
    if(uPillar>0.){
      float pw=.012+.03*uScale;
      float pil=exp(-p.x*p.x/(pw*pw))*(1.-smoothstep(.04,.9,abs(p.y)));
      col+=mix(uB,vec3(1.),.4)*pil*fade*uPillar*(1.-t*.5);
    }

    // 极光：UR 专属，噪声带在环外流动
    if(uAurora>0.){
      vec2 q=p*1.6+vec2(uTime*.06,uTime*-.04);
      float n1=fbm(q+vec2(0.,r*1.5));
      float band=smoothstep(.35,.9,n1)*smoothstep(R*.2,R*.95,r)*(1.-smoothstep(R*1.1,R*2.4,r));
      col+=irid(n1*1.6+uTime*.12+r*.6)*band*fade*uAurora*.95;
    }
  }

  // 期待期：一圈向内收束的光环 + 径向拉丝 + 逐渐变亮的核（翻牌前把注意力钉在这张卡上）
  if(uCharge>0.){
    vec2 pc=(vUv-uCPos)*asp;
    float rc=length(pc), ac=atan(pc.y,pc.x);
    float c=uCharge, e=c*c*(3.-2.*c);
    float rr=mix(.60,.07,e)*uChargeScale;
    float w=mix(.004,.016,c);
    float d=abs(rc-rr);
    float ring=(1.-smoothstep(0.,w,d))+exp(-d/(w*3.))*.4;
    float ang=ac-uTime*1.2;
    float st=pow(max(0.,1.-abs(fract(ang/6.2831853*18.)-.5)*2.),4.);
    float streak=st*smoothstep(rr*.15,rr*1.5,rc)*(1.-smoothstep(rr*1.5,rr*3.2,rc));
    float core=exp(-rc*rc/(.003+.03*e));
    float halo=exp(-rc*rc/(.10+.20*e));
    col+=mix(mix(uCA,uCB,.5),vec3(1.),.45)*(ring*(.25+.75*e)+streak*.6*e+core*e*1.3)*(.3+.7*e);
    col+=mix(uCA,uCB,.5)*halo*e*.5;
  }

  // 撕包光柱：从卡包封口向上喷出的光
  if(uBeam>0.){
    vec2 pb=(vUv-uBeamPos)*asp;
    float x=pb.x, y=pb.y;
    float colw=mix(.05,.16,uBeam);
    float beam=exp(-x*x/(colw*colw))*smoothstep(-.02,.05,y)*(1.-smoothstep(.15,.95,y));
    float flick=.85+.15*sin(uTime*24.+y*18.);
    col+=mix(uB,vec3(1.),.5)*beam*uBeam*1.6*flick;
    col+=uA*exp(-x*x/(colw*colw*6.))*(1.-smoothstep(0.,.9,abs(y-.25)))*uBeam*.5;
  }

  // 全屏闪光
  if(uFlash>0.){
    float v=1.-smoothstep(.1,1.3,r);
    col+=mix(uColC,vec3(1.),.6)*uFlash*(.35+.65*v);
  }

  gl_FragColor=vec4(col,1.);
}`;

let gl = null, prog = null, cv = null, U = {}, raf = 0, t0 = performance.now(), manual = false;
const bursts = [];
let beam = 0, beamTarget = 0, beamPos = [0.5, 0.5], flash = 0, flashDecay = 6;
const NAMES = ['uRes', 'uTime', 'uPos', 'uCPos', 'uBeamPos', 'uBurst', 'uRays', 'uRings', 'uChroma', 'uCore', 'uShards', 'uAurora', 'uHalo', 'uScale', 'uFlash', 'uBeam', 'uPillar', 'uCharge', 'uChargeScale', 'uA', 'uB', 'uColC', 'uCA', 'uCB'];
let chargeEv = null;   // 期待期事件：与爆发分开存，两者可以同时画

function compile(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function init(canvas) {
  cv = canvas;
  try {
    gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) return false;
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of NAMES) U[n] = gl.getUniformLocation(prog, n);
    resize();
    addEventListener('resize', resize);
    return true;
  } catch (e) {
    console.warn('WebGL 特效不可用：', e && e.message);
    gl = null;
    return false;
  }
}

function resize() {
  if (!cv || manual) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  if (gl) gl.viewport(0, 0, cv.width, cv.height);
}

function hex2rgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

function step(now) {
  if (!gl) return false;
  const t = (now - t0) / 1000;
  gl.uniform2f(U.uRes, cv.width, cv.height);
  gl.uniform1f(U.uTime, t);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);

  const b = bursts[bursts.length - 1];
  let drew = false;
  if (b) {
    /* 起始时间由渲染帧的时钟决定：手动时钟（截图取证）下 performance.now() 与它不同步，
       用真实时间会让期待期被算成「已经结束」 */
    if (b.start == null) b.start = now;
    const p = Math.min(1, (now - b.start) / b.dur);
    const pr = TIER_PARAMS[b.tier];
    const pal = PALETTE[b.tier];
    gl.uniform2f(U.uPos, b.cx, 1 - b.cy);
    gl.uniform1f(U.uBurst, p);
    gl.uniform1f(U.uRays, pr.rays);
    gl.uniform1f(U.uRings, pr.rings);
    gl.uniform1f(U.uChroma, pr.chroma);
    gl.uniform1f(U.uCore, pr.core);
    gl.uniform1f(U.uShards, pr.shards);
    gl.uniform1f(U.uAurora, pr.aurora);
    gl.uniform1f(U.uHalo, pr.halo);
    gl.uniform1f(U.uScale, pr.scale * b.scale);
    gl.uniform1f(U.uPillar, pr.pillar);
    gl.uniform3fv(U.uA, hex2rgb(pal[0]));
    gl.uniform3fv(U.uB, hex2rgb(pal[1]));
    gl.uniform3fv(U.uColC, hex2rgb(pal[2]));
    drew = true;
    if (p >= 1) bursts.pop();
  } else {
    gl.uniform1f(U.uBurst, -1);
    gl.uniform1f(U.uPillar, 0);
  }

  /* 期待期与爆发用各自的位置和配色，互不覆盖：上一张的爆发不会被下一张的期待光切掉 */
  if (chargeEv) {
    if (chargeEv.start == null) chargeEv.start = now;
    const p = (now - chargeEv.start) / chargeEv.dur;
    if (p >= 1) { chargeEv = null; gl.uniform1f(U.uCharge, 0); }
    else {
      const pal = PALETTE[chargeEv.tier];
      gl.uniform2f(U.uCPos, chargeEv.cx, 1 - chargeEv.cy);
      gl.uniform1f(U.uCharge, Math.max(0, p));
      gl.uniform1f(U.uChargeScale, chargeEv.scale);
      gl.uniform3fv(U.uCA, hex2rgb(pal[0]));
      gl.uniform3fv(U.uCB, hex2rgb(pal[1]));
      drew = true;
    }
  } else gl.uniform1f(U.uCharge, 0);

  const beamOn = beam > 0.01 || beamTarget > 0;
  if (beamOn) {
    beam += (beamTarget - beam) * 0.16;
    gl.uniform2f(U.uBeamPos, beamPos[0], 1 - beamPos[1]);
    gl.uniform1f(U.uBeam, beam);
    drew = true;
  } else gl.uniform1f(U.uBeam, 0);
  if (!drew && flash <= 0.01) return false;
  gl.uniform1f(U.uFlash, flash);
  flash = Math.max(0, flash - flashDecay / 60);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return true;
}

function frame(now) {
  if (manual) { raf = 0; return; }
  raf = step(now) ? requestAnimationFrame(frame) : 0;
}

function ensure() {
  if (!raf && gl && !manual) raf = requestAnimationFrame(frame);
}

function setManual(v) {
  manual = !!v;
  if (manual && raf) { cancelAnimationFrame(raf); raf = 0; }
}

window.GLFX = {
  init,
  step,
  setManual,
  available: () => !!gl,
  /** 在屏幕坐标 (x,y) 处引爆一档稀有度特效，返回持续毫秒数 */
  burst(tier, x, y, scale = 1) {
    if (!gl) return 0;
    const pr = TIER_PARAMS[tier] || TIER_PARAMS[0];
    bursts.push({ tier, cx: x / innerWidth, cy: y / innerHeight, start: null, dur: pr.dur, scale });
    if (bursts.length > 3) bursts.shift();
    chargeEv = null;                 // 期待期结束，交给爆发
    ensure();
    return pr.dur;
  },
  /** 期待期：向 (x,y) 收束的光，持续 dur 毫秒 */
  charge(tier, x, y, dur, scale = 1) {
    if (!gl) return;
    chargeEv = { tier, cx: x / innerWidth, cy: y / innerHeight, start: null, dur, scale };
    ensure();
  },
  /** 离开结果页时清场 */
  clear() { bursts.length = 0; chargeEv = null; flash = 0; beam = 0; beamTarget = 0; },
  flash(v = 0.8, decay = 6) { flash = Math.max(flash, v); flashDecay = decay; ensure(); },
  beam(v, x, y) {
    if (x != null) beamPos = [x / innerWidth, y / innerHeight];
    beamTarget = v;
    if (v > 0) beam = Math.max(beam, 0.2);
    ensure();
  },
  params: TIER_PARAMS,
  palette: PALETTE,
};
})();
