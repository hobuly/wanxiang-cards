/* 3D 卡包：手写 WebGL 箔袋渲染器（不依赖任何库）。
   - 袋体：枕形鼓胀 + 上下压纹封口 + 解析高度场法线（可叠加 离线烘焙的细节法线/AO）
   - 光照：GGX 高光 + 摄影棚环境反射 + 全息衍射箔 + 指针驱动的灯（手一动，高光在箔面上扫）
   - 撕包：两遍绘制。撕条按变曲率剥离 + 扭转 + 抖动，撕口游走，撕口内光随开口长大
   - 摄像机：推拉 / 环绕 / 震动；project() 把袋内坐标投到屏幕，卡片从袋口飞出时用同一套投影
   - 全部贴图由 canvas 现画或内联 data URL，file:// 下可用 */
(() => {
'use strict';

const HH = 1.6304;      // 150 / 92
const V0 = 0.118;       // 撕口线（uv.y）
const NU = 56, NV = 88;
const CAM_D = 7.2;      // 摄像机到袋体平面的距离（袋体半宽 = 1）

const VS = `
attribute vec3 aP;
uniform mat3 uM;
uniform float uTear,uPass,uFly,uAspect,uKappa,uScale,uD,uK,uTwist,uTime;
uniform vec3 uPos;
uniform vec4 uShape;
varying vec2 vUV; varying float vSide,vTheta,vTearD; varying vec3 vWorld;
const float HH=1.6304; const float V0=.118;
float pillow(vec2 uv){
  float x=abs(uv.x*2.-1.);
  float fu=pow(max(1.-x*x*x,0.),.7);
  float gv=smoothstep(.085,.22,uv.y)*smoothstep(.915,.78,uv.y);
  return uShape.x*fu*gv+.004;
}
void main(){
  vec2 uv=aP.xy;
  vec3 p=vec3(uv.x*2.-1.,(1.-2.*uv.y)*HH,aP.z*pillow(uv));
  float th=0.,td=0.;
  if(uPass>.5){
    float px=uTear*2.-1.,yl=(1.-2.*V0)*HH,d=max(0.,px-p.x),h=p.y-yl;
    // 变曲率：越靠近撕口卷得越紧，越远越松
    float k=max(uKappa,.001)*(1.+1.5*exp(-d*3.2));
    th=k*d;
    if(d>0.){
      p.xy=vec2(px,yl)+vec2(-sin(th)/k,(1.-cos(th))/k)+h*vec2(sin(th),cos(th));
      p.z+=d*.22+.045*sin(d*7.+uTear*9.)*smoothstep(0.,.4,d);
      td=d;
    }
    // 扭转：撕条沿长度方向绕自身轴拧一点
    p.z+=(uv.x*2.-1.-px)*uTwist*smoothstep(0.,.5,d)*.3;
    // 抖动
    p.z+=.02*sin(uTime*19.+uv.x*9.)*smoothstep(.1,.9,d)*uFly;
    p.xy+=uFly*vec2(1.5,2.4); p.z+=uFly*.9;
  }
  vTheta=th; vUV=uv; vSide=aP.z; vTearD=td;
  vec3 q=uM*(p*uScale)+uPos;
  vWorld=q;
  float w=uD-q.z;
  gl_Position=vec4(q.x*uK/uAspect*uD,q.y*uK*uD,-q.z*.3,w);
}`;

const FS = `
precision highp float;
uniform sampler2D uTex,uTexB,uTexE,uEnv,uMap;
uniform mat3 uM;
uniform float uTear,uPass,uTime,uAlpha,uMapOn,uHolo,uGlowAmt,uEnter;
uniform vec4 uShape,uPat,uMat,uMisc;
uniform vec3 uGlow,uCam,uLight,uKey,uFill;
varying vec2 vUV; varying float vSide,vTheta,vTearD; varying vec3 vWorld;
const float HH=1.6304; const float V0=.118;
float tri(float x){return abs(fract(x)-.5)*2.;}
float pillow(vec2 uv){
  float x=abs(uv.x*2.-1.);
  float fu=pow(max(1.-x*x*x,0.),.7);
  float gv=smoothstep(.085,.22,uv.y)*smoothstep(.915,.78,uv.y);
  return uShape.x*fu*gv+.004;
}
/* 25 种压纹：q 是设计坐标 / 100（袋面 104×150），返回 0..1 的高度，编号与 PackArt.PATTERNS 对齐 */
float pat(vec2 q,float id){
  if(id<.5)return 0.;
  if(id<1.5)return sin(q.y*88.);                                     // 1 细横纹
  if(id<2.5){                                                        // 2 菱格
    float a=abs(fract((q.x+q.y)*6.)-.5),b=abs(fract((q.x-q.y)*6.)-.5);
    return 1.-smoothstep(0.,.1,min(a,b));
  }
  if(id<3.5){                                                        // 3 六边形
    vec2 s=vec2(1.,1.7320508),p=q*6.;
    vec2 a=mod(p,s)-s*.5,b=mod(p-s*.5,s)-s*.5;
    vec2 g=abs(dot(a,a)<dot(b,b)?a:b);
    return 1.-smoothstep(.38,.47,max(dot(g,s*.5),g.x));
  }
  if(id<4.5){                                                        // 4 放射太阳纹
    vec2 d=q-vec2(.46,.58);float r=length(d);
    return sin(atan(d.y,d.x)*18.)*smoothstep(.2,.36,r)*(1.-smoothstep(.75,.98,r));
  }
  if(id<5.5)return sin(q.y*56.+sin(q.x*19.)*1.3);                     // 5 波纹
  if(id<6.5){                                                        // 6 星点
    vec2 g=fract(q*7.)-.5;
    return 1.-smoothstep(.56,.68,pow(abs(g.x),.6)+pow(abs(g.y),.6));
  }
  if(id<7.5)return sin(q.x*75.);                                      // 7 竖棱
  if(id<8.5){                                                        // 8 鱼鳞
    vec2 g=q*8.;g.x+=mod(floor(g.y),2.)*.5;
    return 1.-smoothstep(.42,.52,length(fract(g)-vec2(.5,0.)));
  }
  if(id<9.5)return smoothstep(.34,.5,tri(q.y*7.+tri(q.x*5.)*1.2));    // 9 折线闪电
  if(id<10.5)return sin(length(q-vec2(.46,.58))*50.);                  // 10 同心圆
  if(id<11.5)return sin((q.x+q.y)*44.)*sin((q.x-q.y)*44.);           // 11 斜格
  if(id<12.5){                                                      // 12 网点
    vec2 g=fract(q*9.)-.5;
    float k=.5+.5*sin(q.y*12.566);
    return 1.-smoothstep(.1*k+.07,.1*k+.15,length(g));
  }
  if(id<13.5){                                                      // 13 三角格
    float a=abs(fract(q.x*6.+q.y*3.464)-.5);
    float b=abs(fract(q.x*6.-q.y*3.464)-.5);
    float c=abs(fract(q.y*6.)-.5);
    return 1.-smoothstep(.04,.12,min(min(a,b),c));
  }
  if(id<14.5){                                                      // 14 断续横
    float row=floor(q.y*11.);
    float dx=fract(q.x*7.+row*.37);
    float on=step(.42,dx)*step(dx,.94);
    return on*(1.-smoothstep(.06,.16,abs(fract(q.y*11.)-.5)));
  }
  if(id<15.5){                                                      // 15 同心方
    vec2 d=abs(vec2(q.x-.46,q.y-.58));
    float m=max(d.x,d.y);
    return 1.-smoothstep(.05,.14,abs(fract(m*26.)-.5));
  }
  if(id<16.5){                                                      // 16 交错菱
    vec2 g=fract(vec2(q.x*5.+q.y*2.,q.x*5.-q.y*2.))-.5;
    float k=.5+.5*sin((q.x+q.y)*30.);
    return 1.-smoothstep(.06*k+.05,.06*k+.13,min(abs(g.x),abs(g.y)));
  }
  if(id<17.5){                                                      // 17 锐角纹
    float t=abs(fract(q.y*7.+q.x*2.)-.5);
    return 1.-smoothstep(.06,.2,t);
  }
  if(id<18.5){                                                     // 18 断续竖
    float x=fract(q.x*9.),y=fract(q.y*6.);
    float dash=step(.35,y)*step(y,.9);
    return dash*(1.-smoothstep(.06,.18,abs(x-.5)));
  }
  if(id<19.5)return sin(q.y*46.+sin(q.x*13.)*1.6);                 // 19 双波叠纹
  if(id<20.5){                                                     // 20 棋盘格
    float m=mod(floor(q.x*5.)+floor(q.y*7.),2.);
    return .5+.5*cos(3.14159265*m);
  }
  if(id<21.5){                                                     // 21 人字纹
    float t=abs(fract(q.x*6.+abs(fract(q.y*3.)-.5)*2.)-.5);
    return 1.-smoothstep(.06,.2,t);
  }
  if(id<22.5){                                                     // 22 螺旋弧
    vec2 d=q-vec2(.46,.58);
    return sin(length(d)*60.+atan(d.y,d.x)*3.);
  }
  if(id<23.5){                                                     // 23 十字点阵
    vec2 d=abs(fract(q*vec2(7.,5.))-.5);
    return (1.-smoothstep(.05,.12,min(d.x,d.y)))*(1.-smoothstep(.30,.45,max(d.x,d.y)));
  }
  vec2 g=fract(q*6.)-.5;                                           // 24 环链
  float m=mod(floor(q.x*6.)+floor(q.y*6.),2.);
  return 1.-smoothstep(.36,.48,abs(length(g)-(.24+.1*m)));
}
/* 四芒星徽记（内凹曲线，astroid）符号距离近似。
   极坐标半径与 PackArt.astroid() 同一个公式，所以贴图和压痕永远同形。
   单位：设计坐标 / 100，中心 (46,58) → (0,0) */
float astroidSD(vec2 p,float R,float ratio){
  vec2 q=vec2(p.x/ratio,p.y);
  float r=length(q);
  if(r<1e-5)return -R;
  float a=atan(q.y,q.x);
  float c=abs(cos(a)),s=abs(sin(a));
  float k=pow(pow(c,0.55)+pow(s,0.55),-1.8181818);
  return r-R*k;
}
float height(vec2 uv){
  float h=pillow(uv);
  float sw=uMisc.z;
  float seal=1.-smoothstep(sw-.006,sw+.003,uv.y)*smoothstep(1.-sw+.006,1.-sw-.003,uv.y);
  h+=seal*uShape.w*sin(uv.x*uShape.z);                                // 封口压纹：频率与深度随品质档
  float dS=min(abs(uv.y-sw),abs(uv.y-(1.-sw)));
  h+=(1.-seal)*uShape.y*.0024*sin(uv.x*58.+sin(uv.y*9.)*1.6)*exp(-dS*11.);
  h+=uShape.y*.0035*sin(uv.x*7.+uv.y*5.+sin(uv.y*11.)*2.);           // 褶皱
  if(uPat.x>.5)h+=pat(vec2(uv.x*.92,uv.y*1.5),uPat.x)*uPat.y*(1.-seal);
  if(uPat.z>0.){
    vec2 d=vec2((uv.x-.5)*.92,(uv.y-.38667)*1.5);
    h+=uPat.z*(1.-smoothstep(-.012,.012,astroidSD(d,vSide>0.?uPat.w:uPat.w*.6,uMisc.w>0.?uMisc.w:.62)));
  }
  return h;
}
vec3 shade(vec3 N,vec3 V,vec3 L,vec3 lc,vec3 alb,float metal,float rough,float nv){
  float nl=max(dot(N,L),0.);
  if(nl<=0.)return vec3(0.);
  vec3 H=normalize(L+V);
  float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);
  float a=rough*rough,a2=a*a;
  float d=nh*nh*(a2-1.)+1.;
  float D=a2/(3.1416*d*d+.0001);
  float k=a*.5;
  float Vis=.25/((nv*(1.-k)+k)*(nl*(1.-k)+k));
  vec3 F0=mix(vec3(.04),max(alb,vec3(.45)),metal);
  vec3 F=F0+(1.-F0)*pow(1.-vh,5.);
  return (F*D*Vis+alb*(1.-metal*.55)*.32)*lc*nl;
}
void main(){
  vec2 uv=vUV;
  float zz=.0045*tri(uv.x*34.);
  if(uv.y<zz||uv.y>1.-zz)discard;
  // 圆角：品质档越高，四个角越方
  float cr=uMisc.y*.11;
  vec2 cq=vec2(abs(uv.x-.5)*2.,abs(uv.y-.5)*2.*HH)-(vec2(1.,HH)-cr);
  if(dot(max(cq,0.),max(cq,0.))>cr*cr)discard;
  // 撕口：三角波锯齿（低档几乎笔直，高档很毛）+ 随撕开进度游走
  float jag=V0+uMisc.x*(.008*(tri(uv.x*23.7)-.5)+.005*(tri(uv.x*61.3+.3)-.5));
  jag+=.006*sin(uv.x*9.+uTear*5.)*smoothstep(.02,.2,uTear);
  bool strip=uv.y<jag;
  if(uPass<.5){if(strip&&uv.x<uTear)discard;}else{if(!strip||uv.x>uTear)discard;}
  float e=.0022,h0=height(uv);
  float hx=(height(uv+vec2(e,0.))-h0)/(2.*e);
  float hy=-(height(uv+vec2(0.,e))-h0)/(2.*e*HH);
  vec3 n=vec3(-hx,-hy,1.);
  float ao=1.;
  if(uMapOn>.5){vec4 m=texture2D(uMap,uv);n.xy+=(m.xy*2.-1.)*1.25;ao=m.z;}
  n=normalize(n);
  if(uPass>.5){float c=cos(vTheta),s=sin(vTheta);n.xy=vec2(n.x*c+n.y*s,-n.x*s+n.y*c);}
  if(vSide<0.)n=-n;
  vec3 N=normalize(uM*n);
  vec3 V=normalize(uCam-vWorld);
  bool inner=dot(N,V)<0.;
  if(inner)N=-N;
  float nv=max(dot(N,V),.001);
  vec3 alb=vSide>0.?texture2D(uTex,uv).rgb:texture2D(uTexB,vec2(1.-uv.x,uv.y)).rgb;
  vec4 mk=vSide>0.?texture2D(uTexE,uv):vec4(0.);
  float holoMask=mk.r,metal=mk.g*uMat.z;
  float rough=mix(uMat.x,uMat.y,metal);
  vec3 L1=normalize(uKey),L2=normalize(uFill),L3=normalize(uLight);
  vec3 col=vec3(0.);
  col+=shade(N,V,L1,vec3(1.,.96,.9)*1.25,alb,metal,rough,nv);
  col+=shade(N,V,L2,vec3(.55,.68,1.)*.55,alb,metal,rough,nv);
  col+=shade(N,V,L3,vec3(1.,.98,.95)*1.15,alb,metal,rough,nv);
  col+=alb*(1.-metal*.7)*.26*ao;
  vec3 R=reflect(-V,N);
  vec2 euv=vec2(atan(R.x,R.z)/6.2832+.5,.5-asin(clamp(R.y,-1.,1.))/3.1416);
  vec3 env=texture2D(uEnv,euv,rough*2.2).rgb;
  vec3 F0=mix(vec3(.04),max(alb,vec3(.45)),metal);
  float fres=pow(1.-nv,5.);
  col+=env*(F0+(1.-F0)*fres)*mix(.6,1.25,metal);
  col+=fres*(vec3(.6,.68,1.)*.3+uGlow*.12);
  if(holoMask>.01){
    // 全息箔：底色保持金属白，只有窄带是彩虹，带子随视角与时间扫过
    float pat=sin(uv.x*120.+uv.y*70.)*.5+.5;
    float ph=nv*3.+uv.x*2.2+uv.y*1.5+uTime*.08+pat*.12;
    float band=smoothstep(.62,1.,sin(ph*6.2832)*.5+.5);
    vec3 h=.5+.5*cos(6.2832*(ph+vec3(0.,.33,.67)));
    col=mix(col,col*(.92+h*.7)+h*.12,holoMask*uHolo*band);
    col+=h*.05*holoMask*uHolo;
  }
  // 撕口内光：越靠近撕口越亮，随开口长大
  float mouth=smoothstep(.16,.0,uv.y)*step(uv.x,uTear+.02)*step(.001,uTear);
  col+=uGlow*mouth*uGlowAmt*.5;
  if(inner)col=vec3(.44,.46,.54)*(.25+.4*max(dot(N,L1),0.))+uGlow*.4*uGlowAmt+col*.14;
  float edge=smoothstep(.0055,.0,abs(uv.y-jag))*step(uv.x,uTear+.004);
  col=mix(col,vec3(.96,.95,1.),edge*.85);
  col+=vec3(.45)*smoothstep(.3,.0,vTearD)*uPass*.3;
  float seam=smoothstep(.007,.0,abs(uv.y-uMisc.z))+smoothstep(.007,.0,abs(uv.y-(1.-uMisc.z)));
  col+=vec3(.55,.62,.8)*seam*.3;
  float sw=smoothstep(.13,.0,abs(uv.x*.72+uv.y*.5-fract(uTime*.095)*1.9+.35));
  col+=vec3(.85,.92,1.)*sw*(uMat.w+.24*metal)*step(0.,vSide);
  // 金属环境底光：没有它，金属通道在暗环境里会整块变黑
  col+=alb*metal*.9*ao;
  // 入场扫光：一道亮带从左下扫到右上，入场期间最亮
  if(uEnter>0.){
    float ep=1.-uEnter;
    float eb=smoothstep(.11,.0,abs(uv.x*.72+uv.y*.5-ep*1.9+.35));
    col+=vec3(1.,.97,.92)*eb*uEnter*.6*step(0.,vSide);
  }
  col=col/(1.+col*.18);
  gl_FragColor=vec4(col*uAlpha,uAlpha);
}`;

const S = {
  ok: false, gl: null, canvas: null, fx: null, fctx: null, prog: null, u: {}, count: 0,
  tex: [], src: [], look: null,
  tear: 0, fly: 0, flyStart: 0, alpha: 1, holo: 1, mapOn: 0,
  enter: -1, enterT: 0, enterYaw: 0, enterY: 0, enterScale: 1, enterSweep: 0,
  glow: [.5, .55, .8], glowAmt: 0,
  cam: { x: 0, y: 0, z: 0, zoom: 1, yaw: 0, pitch: 0, roll: 0 },
  face: 0, grip: false, spin: 0, tiltX: 0, tiltY: 0, light: [-.35, .55, .8],
  rect: { cx: 240, cy: 400, w: 200 }, cw: 0, ch: 0, dpr: 1, scaleNow: 1, m: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  manual: false, ms: 0, t: 0, drawnAt: -1e9, on: false, reduced: false, motes: [], moteBurst: 0,
  job: null, idle: true, onLayout: null,
};

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}

function init(canvas, fxCanvas) {
  S.canvas = canvas; S.fx = fxCanvas;
  try {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) return false;
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(prog, 0, 'aP');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const verts = [];
    for (const side of [1, -1]) for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const u0 = i / NU, u1 = (i + 1) / NU, v0 = j / NV, v1 = (j + 1) / NV;
      verts.push(u0, v0, side, u1, v0, side, u1, v1, side, u0, v0, side, u1, v1, side, u0, v1, side);
    }
    S.count = verts.length / 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    S.u = {};
    for (const n of ['uM', 'uTear', 'uPass', 'uFly', 'uAspect', 'uKappa', 'uScale', 'uD', 'uK', 'uTwist', 'uTime',
      'uAlpha', 'uMapOn', 'uHolo', 'uGlowAmt', 'uGlow', 'uCam', 'uLight', 'uKey', 'uFill', 'uPos', 'uEnter',
      'uShape', 'uPat', 'uMat', 'uMisc',
      'uTex', 'uTexB', 'uTexE', 'uEnv', 'uMap']) S.u[n] = gl.getUniformLocation(prog, n);
    if (!S.u.uPos) throw new Error('uPos uniform 缺失');
    for (const n of ['uShape', 'uPat', 'uMat', 'uMisc']) if (!S.u[n]) throw new Error(n + ' uniform 缺失');
    gl.uniform4f(S.u.uShape, .23, .0035, 390, .0017);
    gl.uniform4f(S.u.uPat, 0, 0, 0, .23);
    gl.uniform4f(S.u.uMat, .15, .4, .9, .1);
    gl.uniform4f(S.u.uMisc, 1, .7, .089, .62);
    gl.uniform1f(S.u.uEnter, 0);
    gl.uniform1i(S.u.uTex, 0); gl.uniform1i(S.u.uTexB, 1); gl.uniform1i(S.u.uTexE, 2);
    gl.uniform1i(S.u.uEnv, 3); gl.uniform1i(S.u.uMap, 4);
    gl.uniform3f(S.u.uKey, -.5, .75, .8);
    gl.uniform3f(S.u.uFill, .75, .15, .5);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    S.gl = gl; S.prog = prog;
    for (let i = 0; i < 5; i++) S.tex.push(gl.createTexture());
    const env = document.createElement('canvas');
    env.width = 256; env.height = 128;
    PackArt.paintEnv(env);
    upload(3, env, true);
    const blank = document.createElement('canvas');
    blank.width = blank.height = 4;
    upload(0, blank, true); upload(1, blank, true); upload(2, blank, true); upload(4, blank, true);
    S.ok = true;
    if (fxCanvas) S.fctx = fxCanvas.getContext('2d');
    // 视口变化（地址栏伸缩、旋转）时画布要跟着重画，手动时钟下也不能留下旧尺寸的帧
    addEventListener('resize', () => { if (S.on) { S.drawnAt = -1e9; step(0); } });
    // 布局一变就重画：演示 / 截图时 Motion 的 rAF 是停的，视口变化后画布会留下旧帧
    const sig = () => [S.rect.cx, S.rect.cy, S.rect.w, S.cw, S.ch, innerWidth, innerHeight].join(',');
    let lastSig = '';
    const follow = () => {
      if (S.on && S.ok) {
        if (S.onLayout) S.onLayout();
        sizeCanvas();
        const s = sig();
        if (s !== lastSig) { lastSig = s; S.drawnAt = -1e9; draw(); drawFx(); }
      }
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
    loadBaked();
    return true;
  } catch (err) {
    console.warn('pack3d 初始化失败，回退到 CSS 卡包', err);
    S.ok = false;
    return false;
  }
}

function upload(i, source, mip) {
  const gl = S.gl;
  gl.activeTexture(gl.TEXTURE0 + i);
  gl.bindTexture(gl.TEXTURE_2D, S.tex[i]);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/** 离线烘焙的细节法线（RG）+ AO（B），以及摄影棚 HDRI；由 packmaps.js 内联为 data URL */
function loadBaked() {
  const maps = window.PACK_MAPS;
  if (!maps) return;
  const load = (url, i, after) => {
    const img = new Image();
    img.onload = () => { if (S.ok) { upload(i, img, true); if (after) after(); } };
    img.onerror = () => console.warn('pack3d 贴图加载失败', i);
    img.src = url;
  };
  if (maps.normal) load(maps.normal, 4, () => { S.mapOn = 1; });
  if (maps.env) load(maps.env, 3);
}

function setLook(look) {
  S.look = look;
  if (!S.ok || !look) return;
  S.holo = look.holo;
  for (const [i, fn, size] of [[0, PackArt.paintFront, 1024], [1, PackArt.paintBack, 1024], [2, PackArt.paintMask, 512]]) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    fn(c, look);
    upload(i, c, true);
  }
}

function sizeCanvas() {
  const c = S.canvas;
  const w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight;
  if (w === S.cw && h === S.ch) return;
  S.cw = w; S.ch = h;
  S.dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / Math.max(1, w * h)));
  const pw = Math.max(2, Math.round(w * S.dpr)), ph = Math.max(2, Math.round(h * S.dpr));
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
  const f = S.fx;
  if (f && (f.width !== pw || f.height !== ph)) { f.width = pw; f.height = ph; }
}

/** 把袋内坐标（x∈[-1,1]，y∈[-HH,HH]，z 向外）投到屏幕 CSS 像素 */
function project(lx, ly, lz) {
  const m = S.m, sc = S.scaleNow;
  const px = lx * sc, py = ly * sc, pz = lz * sc;
  const unit = S.rect.w / 2;
  const qx = m[0] * px + m[3] * py + m[6] * pz + (S.rect.cx - S.cw / 2) / unit + S.cam.x;
  const qy = m[1] * px + m[4] * py + m[7] * pz - (S.rect.cy - S.ch / 2) / unit + S.cam.y - S.enterY / unit;
  const qz = m[2] * px + m[5] * py + m[8] * pz + S.cam.z;
  const w = CAM_D - qz, u = S.rect.w / 2;
  return { x: (S.ox || 0) + S.cw / 2 + qx * u * CAM_D / w, y: (S.oy || 0) + S.ch / 2 - qy * u * CAM_D / w, w };
}

/** 撕口在屏幕上的位置：左端、撕开点、撕口中点 */
function mouth() {
  const y = (1 - 2 * V0) * HH, x = -1 + 2 * Math.max(0.02, S.tear);
  const a = project(-1, y, 0.02), b = project(x, y, 0.02), c = project((x - 1) / 2, y, 0.02);
  return { x0: a.x, y0: a.y, x1: b.x, y1: b.y, cx: c.x, cy: c.y, w: S.rect.w };
}

function update(dt) {
  S.ms += dt;
  S.t = S.ms / 1000;
  /* 入场动画：0-420ms 落位（带轻微过冲）→ 420-620ms 扫光 → 之后呼吸
     全部由 Motion 时钟推进（step 在 Motion.pump 里），不用 CSS 动画 */
  if (S.enter >= 0) {
    S.enter += dt;
    const T = S.enter;
    const DROP = 420, SWEEP = 620;
    if (T < DROP) {
      const p = T / DROP;
      /* easeOutBack：落位末端有一点点过冲，像袋子被放下后弹了一下 */
      const c1 = 1.70158, c3 = c1 + 1;
      const e = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
      S.enterScale = .86 + .14 * e;
      S.enterY = (1 - e) * 34;
      S.enterYaw = (1 - e) * -.32;
      S.enterSweep = 0;
    } else if (T < SWEEP) {
      const p = (T - DROP) / (SWEEP - DROP);
      S.enterScale = 1 + Math.sin(p * Math.PI) * .012;
      S.enterY = 0; S.enterYaw = 0;
      /* 扫光从 1 衰减到 0：shader 里 uEnter=1 时最亮 */
      S.enterSweep = 1 - p;
    } else {
      S.enterScale = 1; S.enterY = 0; S.enterYaw = 0;
      /* 呼吸：极轻微的摆动，让包「活着」 */
      const br = Math.sin((T - SWEEP) / 4500 * Math.PI * 2);
      S.enterYaw = br * .021;
      S.enterScale = 1 + br * .003;
      S.enterSweep = 0;
    }
  }
  const target = S.grip ? 1 : 0;
  S.face += (target - S.face) * (S.reduced ? 1 : 1 - Math.exp(-dt / 1000 * 11));
  S.spin *= Math.exp(-dt / 1000 * 3.4);
  if (S.spin < .001) S.spin = 0;
  if (S.flyStart) {
    const p = Math.min(1, Math.pow(Math.max(0, S.ms - S.flyStart) / 460, 1.4));
    S.fly = p;
    if (p >= 1) { S.flyStart = 0; S.fly = 0; }
  }
  // 粒子
  const m = mouth();
  const span = Math.max(4, m.x1 - m.x0);
  if (S.tear > 0 && !S.reduced) {
    const burst = S.flyStart && S.moteBurst !== S.flyStart;
    if (burst) { S.moteBurst = S.flyStart; }
    let spawn = dt / 1000 * (26 + 90 * S.tear) * (S.grip ? 1 : .45) + (burst ? 110 : 0);
    for (; spawn > 0; spawn--) {
      if (spawn < 1 && Math.random() > spawn) break;
      const fast = !!S.flyStart;
      const a = -Math.PI / 2 + (Math.random() - .5) * (fast ? 2.2 : 1);
      const v = (fast ? 240 : 70) + Math.random() * (fast ? 600 : 170);
      S.motes.push({
        x: m.x0 + Math.random() * span, y: m.y0, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        age: 0, life: .5 + Math.random() * .9, size: 1.1 + Math.random() * 3.2,
        star: Math.random() < .22, hue: Math.random(),
      });
    }
  }
  if (S.motes.length > 240) S.motes.splice(0, S.motes.length - 240);
  const dts = dt / 1000;
  for (const p of S.motes) {
    p.age += dts;
    p.vx *= Math.exp(-1.6 * dts);
    p.vy = p.vy * Math.exp(-1.6 * dts) + 60 * dts;
    p.x += p.vx * dts; p.y += p.vy * dts;
  }
  S.motes = S.motes.filter(p => p.age < p.life);
}

function buildMatrix() {
  const loose = 1 - S.face, sway = S.reduced ? 0 : 1;
  const yaw = (.36 * Math.sin(S.t * .8)) * loose * sway + S.cam.yaw + S.tiltX * .3 - 6.2 * S.spin * S.spin;
  const pitch = (.08 * Math.sin(S.t * .55 + 1) - .04) * loose * sway + S.cam.pitch - S.tiltY * .22;
  const roll = -.06 * loose + S.cam.roll - S.tiltX * .05 + S.enterYaw * .4;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
  S.m = [cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz,
    -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz,
    sy * cx, -sx, cy * cx];
  S.scaleNow = S.cam.zoom * (1 - .45 * S.spin * S.spin) * S.enterScale;
}

function draw() {
  const gl = S.gl, u = S.u, c = S.canvas;
  sizeCanvas();
  if (!c.width || !c.height) return;
  buildMatrix();
  gl.viewport(0, 0, c.width, c.height);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(S.prog);
  gl.uniformMatrix3fv(u.uM, false, S.m);
  gl.uniform1f(u.uAspect, c.width / c.height);
  gl.uniform1f(u.uTear, S.tear);
  gl.uniform1f(u.uKappa, .5 + 1.3 * S.tear);
  gl.uniform1f(u.uTwist, .32 * Math.sin(S.tear * Math.PI) + .08);
  gl.uniform1f(u.uScale, S.scaleNow);
  gl.uniform1f(u.uD, CAM_D);
  gl.uniform1f(u.uK, S.rect.w / S.ch);
  const unit = S.rect.w / 2;
  gl.uniform3f(u.uPos, (S.rect.cx - S.cw / 2) / unit + S.cam.x, -(S.rect.cy - S.ch / 2) / unit + S.cam.y - S.enterY / unit, S.cam.z);
  gl.uniform3f(u.uCam, 0, 0, CAM_D);
  gl.uniform1f(u.uTime, S.t);
  gl.uniform1f(u.uEnter, S.enterSweep);
  gl.uniform3f(u.uGlow, S.glow[0], S.glow[1], S.glow[2]);
  gl.uniform1f(u.uGlowAmt, S.glowAmt);
  gl.uniform3f(u.uLight, S.light[0], S.light[1], S.light[2]);
  gl.uniform1f(u.uHolo, S.holo);
  const L = S.look;
  if (L) {
    gl.uniform4f(u.uShape, L.bulge, L.wrinkle, L.crimpFreq, L.crimpDepth);
    gl.uniform4f(u.uPat, L.pattern, L.amp, L.relief, (L.embR || 24) / 100);
    gl.uniform4f(u.uMat, L.mat[0], L.mat[1], L.mat[2], L.mat[3]);
    gl.uniform4f(u.uMisc, L.jag, L.corner, L.sealW, L.embRatio || .62);
  }
  gl.uniform1f(u.uMapOn, S.mapOn);
  gl.uniform1f(u.uPass, 0); gl.uniform1f(u.uFly, 0); gl.uniform1f(u.uAlpha, S.alpha);
  gl.drawArrays(gl.TRIANGLES, 0, S.count);
  if (S.tear > 0 && S.fly < 1) {
    gl.uniform1f(u.uPass, 1); gl.uniform1f(u.uFly, S.fly); gl.uniform1f(u.uAlpha, S.alpha * (1 - S.fly));
    gl.drawArrays(gl.TRIANGLES, 0, S.count);
  }
}

function css(rgb, a) {
  return 'rgba(' + Math.round(rgb[0] * 255) + ',' + Math.round(rgb[1] * 255) + ',' + Math.round(rgb[2] * 255) + ',' + a.toFixed(3) + ')';
}

/** 袋体后面的 2D 层：投影、档位光晕、撕口光束与粒子 */
function drawFx() {
  const ctx = S.fctx, c = S.fx;
  if (!ctx) return;
  const dpr = S.dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, S.cw, S.ch);
  const w = S.rect.w, a = S.alpha;
  if (a <= 0.01) return;
  const centre = project(0, 0, 0);
  const lift = Math.max(0, 1 - Math.abs(S.cam.z) * .6) * (1 - Math.min(1, Math.abs(S.cam.y) * .5));
  // 投影
  const sh = project(0, -HH - .2, 0);
  const sw = w * (.78 + .1 * (1 - lift)), shh = w * .11;
  const sg = ctx.createRadialGradient(sh.x, sh.y, 0, sh.x, sh.y, sw / 2);
  sg.addColorStop(0, 'rgba(0,0,0,' + (.55 * a * lift).toFixed(3) + ')');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(sh.x, sh.y); ctx.scale(1, shh / (sw / 2)); ctx.translate(-sh.x, -sh.y);
  ctx.fillStyle = sg; ctx.fillRect(sh.x - sw, sh.y - sw, sw * 2, sw * 2);
  ctx.restore();
  // 档位光晕
  const gl = S.glowAmt;
  const ag = ctx.createRadialGradient(centre.x, centre.y, w * .1, centre.x, centre.y, w * (1.05 + .5 * gl));
  ag.addColorStop(0, css(S.glow, (.14 + .3 * gl) * a));
  ag.addColorStop(.55, css(S.glow, (.05 + .1 * gl) * a));
  ag.addColorStop(1, css(S.glow, 0));
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = ag;
  ctx.beginPath(); ctx.arc(centre.x, centre.y, w * (1.05 + .5 * gl), 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  // 撕口光束：加色混合，长短宽窄各不相同（像摄影棚里的体积光），外加横向光斑
  if (S.tear > 0) {
    const m = mouth();
    ctx.globalCompositeOperation = 'lighter';
    const shine = Math.min(1, S.tear * 3) * a;
    const rays = 13, span = Math.max(6, m.x1 - m.x0);
    const burst = S.flyStart ? Math.min(1, (S.ms - S.flyStart) / 420) : 0, eb = 1 - Math.pow(1 - burst, 3);
    const hot = [S.glow[0] * .35 + .65, S.glow[1] * .35 + .65, S.glow[2] * .35 + .65];
    for (let i = 0; i < rays; i++) {
      const f = (i + .5) / rays, bx = m.x0 + span * f;
      const hs = Math.sin(i * 12.9898 + 4.1) * 43758.5453, hv = hs - Math.floor(hs);
      const ang = -Math.PI / 2 + (f - .5) * (.5 + eb * 1.5) + Math.sin(S.t * 1.4 + i * 2.1) * .06;
      const len = w * (.5 + .85 * S.tear) * (.7 + .55 * hv) * (1 + .2 * Math.sin(S.t * 3 + i * 1.7)) + eb * innerHeight * .9;
      const dx = Math.cos(ang), dy = Math.sin(ang), near = span / rays * (.22 + .5 * hv), far = near + len * (.028 + eb * .04);
      const g = ctx.createLinearGradient(bx, m.y0, bx + dx * len, m.y0 + dy * len);
      g.addColorStop(0, css(hot, .78 * shine));
      g.addColorStop(.16, css(S.glow, .44 * shine));
      g.addColorStop(1, css(S.glow, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx + dy * near, m.y0 - dx * near);
      ctx.lineTo(bx + dx * len + dy * far, m.y0 + dy * len - dx * far);
      ctx.lineTo(bx + dx * len - dy * far, m.y0 + dy * len + dx * far);
      ctx.lineTo(bx - dy * near, m.y0 + dx * near);
      ctx.closePath(); ctx.fill();
    }
    const gx = (m.x0 + m.x1) / 2, R = span * .8 + 46;
    // 撕口辉光：渐变半径 = 椭圆半径，不会出现被裁出来的硬边
    ctx.save();
    ctx.translate(gx, m.y0); ctx.scale(1, .58);
    const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    gg.addColorStop(0, 'rgba(255,255,255,' + (.92 * shine).toFixed(3) + ')');
    gg.addColorStop(.22, css(S.glow, .6 * shine));
    gg.addColorStop(.6, css(S.glow, .16 * shine));
    gg.addColorStop(1, css(S.glow, 0));
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // 横向光斑
    ctx.save();
    ctx.translate(gx, m.y0); ctx.scale(1, .07);
    const fr = span * 1.05 + 40;
    const fg = ctx.createRadialGradient(0, 0, 0, 0, 0, fr);
    fg.addColorStop(0, 'rgba(255,255,255,' + (.9 * shine).toFixed(3) + ')');
    fg.addColorStop(.35, css(S.glow, .5 * shine));
    fg.addColorStop(1, css(S.glow, 0));
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(0, 0, fr, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }
  // 粒子（加色，像被光打亮的碎箔）
  ctx.globalCompositeOperation = 'lighter';
  for (const p of S.motes) {
    const t = p.age / p.life, al = (t < .15 ? t / .15 : 1 - (t - .15) / .85) * a, r = p.size * (1.2 - .5 * t);
    ctx.globalAlpha = Math.max(0, al);
    ctx.fillStyle = p.star ? '#ffffff' : css(S.glow, 1);
    ctx.beginPath();
    if (p.star) {
      const k = r * 2.4;
      ctx.moveTo(p.x, p.y - k); ctx.quadraticCurveTo(p.x, p.y, p.x + k, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + k); ctx.quadraticCurveTo(p.x, p.y, p.x - k, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - k);
    } else ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function step(dt) {
  if (!S.ok || !S.on) return;
  if (S.onLayout) S.onLayout();      // 每帧按 DOM 实时定位，画布与点击区永远对齐
  update(dt);
  const idle = S.tear <= 0 && !S.grip && !S.flyStart && !S.motes.length && S.enter < 0
    && !S.cam.x && !S.cam.y && !S.cam.z && S.cam.zoom === 1 && !S.cam.yaw && !S.cam.pitch && !S.cam.roll;
  if (idle && !S.manual && S.ms - S.drawnAt < 32) return;      // 待命时 30fps，省电
  S.drawnAt = S.ms;
  draw();
  drawFx();
}

function show(v) {
  S.on = !!v;
  if (!S.ok) return;
  if (S.on && !S.job) {
    S.job = (dt) => step(dt);
    Motion.pump(S.job);
  } else if (!S.on && S.job) {
    Motion.unpump(S.job);
    S.job = null;
    if (S.fctx) { S.fctx.setTransform(1, 0, 0, 1, 0, 0); S.fctx.clearRect(0, 0, S.fx.width, S.fx.height); }
    if (S.gl) { S.gl.viewport(0, 0, S.canvas.width, S.canvas.height); S.gl.clear(S.gl.COLOR_BUFFER_BIT | S.gl.DEPTH_BUFFER_BIT); }
  }
}

/** 诊断用：画一帧并读回像素，返回卡包实际占据的屏幕矩形（CSS 像素） */
function debugBounds() {
  if (!S.ok || !S.on) return null;
  draw();
  const gl = S.gl, w = S.canvas.width, h = S.canvas.height;
  const buf = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (buf[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const k = S.cw / w;
  return {
    x: Math.round((S.ox || 0) + x0 * k), y: Math.round((S.oy || 0) + (h - 1 - y1) * k),
    w: Math.round((x1 - x0 + 1) * k), h: Math.round((y1 - y0 + 1) * k),
  };
}

window.PACK3D = {
  init, setLook, project, mouth, step, show, debugBounds,
  ok: () => S.ok,
  place(r) {
    const cr = S.canvas.getBoundingClientRect();
    S.ox = cr.left; S.oy = cr.top;
    S.rect.cx = r.cx - cr.left; S.rect.cy = r.cy - cr.top;
    S.rect.w = Math.min(r.w, (r.h || r.w * HH) / HH) * 0.94;
  },
  setTear(v) { S.tear = Math.min(1, Math.max(0, v)); },
  setGrip(v) { S.grip = !!v; },
  setGlow(rgb, amt) { if (rgb) S.glow = rgb; if (amt != null) S.glowAmt = amt; },
  setAlpha(v) { S.alpha = v; },
  fly() { S.flyStart = S.ms || 1; },
  spinIn() { S.spin = 1; },
  /** 入场动画：落位过冲 → 扫光 → 呼吸。
      reduced 模式下整体跳过（不落位、不扫光、不呼吸），包直接就位 */
  enterIn() {
    if (S.reduced) { S.enter = -1; S.enterScale = 1; S.enterY = 0; S.enterYaw = 0; S.enterSweep = 0; return; }
    S.enter = 0; S.enterScale = .86; S.enterY = 34; S.enterYaw = -.32; S.enterSweep = 0;
  },
  /** 撕包时必须让位：入场动画立即结束 */
  settleEnter() {
    S.enter = -1; S.enterScale = 1; S.enterY = 0; S.enterYaw = 0; S.enterSweep = 0;
  },
  setTilt(x, y) { S.tiltX = x; S.tiltY = y; },
  setLight(x, y) { S.light = [-.5 + x * 1.3, .55 - y * .9, .8]; },
  setHolo(v) { S.holo = v; },
  cam: S.cam,
  setReduced(v) { S.reduced = !!v; },
  setManual(v) { S.manual = !!v; if (v) { S.drawnAt = -1e9; step(0); } },
  state: S,
};
})();
