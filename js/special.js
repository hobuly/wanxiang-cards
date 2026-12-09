/* G3.1 collector materials: shared pearl frame + original portrait + optical layers.
 * Finish IDs, names and weights are stable for existing saves. Rigid card geometry;
 * view-dependent reflection and bounded parallax share the Motion clock. After
 * the initial inspection, rendering settles until a pointer changes its angle.
 */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;

  /* 固定 seed 随机：只在初始化时用，渲染期绝不调用 */
  function seeded(seed) {
    let s = seed >>> 0;
    return function () {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const clamp01 = x => x < 0 ? 0 : (x > 1 ? 1 : x);
  const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
  /* 揭晓包络：0→0.16s 淡入，1.4→1.8s 回落 */
  const envelope = t => smooth(t / 0.16) * (1 - smooth((t - 1.4) / 0.4));

  /* ---------- 轮廓路径：每边固定 24 段采样，d 每次重建 ---------- */
  function wavePath(t, amp, W, H, R) {
    if (amp <= 0.001) {
      return 'M ' + R + ' 0 L ' + (W - R) + ' 0 Q ' + W + ' 0 ' + W + ' ' + R
        + ' L ' + W + ' ' + (H - R) + ' Q ' + W + ' ' + H + ' ' + (W - R) + ' ' + H
        + ' L ' + R + ' ' + H + ' Q 0 ' + H + ' 0 ' + (H - R)
        + ' L 0 ' + R + ' Q 0 0 ' + R + ' 0 Z';
    }
    let d = 'M ' + R + ' 0';
    const N = 24;
    function edge(side, point) {
      for (let i = 1; i <= N; i++) {
        const u = i / N;
        /* 端点位移与斜率归零，避免圆角接缝跳动 */
        const offset = amp * Math.pow(Math.sin(Math.PI * u), 2)
          * Math.sin(TAU * (u - t / 1.8) + side * 0.9);
        const p = point(u, offset);
        d += ' L ' + p[0].toFixed(3) + ' ' + p[1].toFixed(3);
      }
    }
    edge(0, (u, o) => [R + (W - 2 * R) * u, o]);
    d += ' Q ' + W + ' 0 ' + W + ' ' + R;
    edge(1, (u, o) => [W + o, R + (H - 2 * R) * u]);
    d += ' Q ' + W + ' ' + H + ' ' + (W - R) + ' ' + H;
    edge(2, (u, o) => [W - R - (W - 2 * R) * u, H + o]);
    d += ' Q 0 ' + H + ' 0 ' + (H - R);
    edge(3, (u, o) => [o, H - R - (H - 2 * R) * u]);
    d += ' Q 0 0 ' + R + ' 0 Z';
    return d;
  }

  /* Two visible materials; reversible grouping retains every old raw save key. */
  const FINISHES={
    gold:{id:'gold',name:'黄金',short:'黄金',w:1,motion:'metal',parts:{}}
  };
  const FINISH_IDS=['gold'];
  const LEGACY_MAP={gold:'gold'};
  function resolve(id){return Object.prototype.hasOwnProperty.call(LEGACY_MAP,id)?LEGACY_MAP[id]:'';}
  function counts(raw){
    const result={};if(!raw||typeof raw!=='object')return result;
    for(const [old,n] of Object.entries(raw)){const id=resolve(old),v=Number(n);if(id&&Number.isFinite(v)&&v>0)result[id]=(result[id]||0)+Math.floor(v);}
    return result;
  }
  for(const [old,id] of Object.entries(LEGACY_MAP))if(!FINISHES[old])FINISHES[old]=Object.assign({},FINISHES[id],{w:0,legacy:true});
  const FINISH_SUM=FINISH_IDS.reduce((sum,id)=>sum+FINISHES[id].w,0);
  function inspectPose(t){
    const rest={x:.14,y:-.10};
    if(t>=2.8)return rest;
    const stops=[[0,.14,-.10],[.75,-.36,.06],[1.05,-.36,.06],[2.0,.48,-.20],[2.25,.48,-.20],[2.8,.14,-.10]];
    for(let i=1;i<stops.length;i++)if(t<stops[i][0]){const a=stops[i-1],b=stops[i],p=smooth((t-a[0])/(b[0]-a[0]));return {x:a[1]+(b[1]-a[1])*p,y:a[2]+(b[2]-a[2])*p};}
    return rest;
  }

  function stockLayer(id,uid) {
    uid=uid||'cs-'+id;
    const shapes=[], rnd=seeded(8127);
    if(id==='gold')for(let i=0;i<28;i++)shapes.push('<path d="M'+(-12+i*4)+' 320Q'+(65+i*2)+' '+(190+i*2)+' '+(8+i*3)+' 140"/>');
    if(id==='laser')for(let i=0;i<65;i++)shapes.push('<path d="M'+(-100+i*7)+' 320Q'+(60+i*7)+' 160 '+(-100+i*7)+' 0"/>');
    if(id==='pearl')for(let i=0;i<20;i++)shapes.push('<path d="M0 '+(220+i*4)+'C90 '+(110+i*5)+' 180 '+(350-i*4)+' 300 '+(130+i*5)+'"/>');
    if(id==='relief')for(let i=0;i<26;i++)shapes.push('<path d="M'+(i*3)+' 318C'+(100+i)+' 270 '+(20+i*3)+' 220 '+(60+i*3)+' 190" stroke-width="'+(i%2?.9:.4)+'"/>');
    if(id==='prism')for(let i=0;i<35;i++){let x=rnd()*300,y=rnd()*320;shapes.push('<path d="M'+x+' '+y+'l16 6-12 20Z" fill="url(#'+uid+'-foil)" fill-opacity=".4"/>');}
    if(id==='seal')for(let i=0;i<15;i++)shapes.push('<circle cx="280" cy="90" r="'+(22+i*2)+'"/>');
    if(id==='gloss')for(let i=0;i<18;i++)shapes.push('<path d="M0 '+(170+i*7)+'L300 '+(50+i*7)+'" stroke-width="1.5"/>');
    if(id==='lentic')for(let i=0;i<85;i++)shapes.push('<path d="M'+(i*4)+' 0V325"/>');
    return '<g data-stock><defs><path data-outline d="'+wavePath(0,0,300,400,7)+'"/>'
      +'<linearGradient id="'+uid+'-foil" data-reflection gradientUnits="userSpaceOnUse" x1="-100" y1="0" x2="300" y2="400"><stop stop-color="#55dcd7"/><stop offset=".35" stop-color="#b497ef"/><stop offset=".5" stop-color="#ffda9b"/><stop offset=".7" stop-color="#f79ebd"/><stop offset="1" stop-color="#63c7fa"/></linearGradient>'
      +'<radialGradient id="'+uid+'-spot" data-hotspot gradientUnits="userSpaceOnUse" cx="150" cy="160" r="160"><stop stop-color="white"/><stop offset="1" stop-color="black"/></radialGradient>'
      +'<mask id="'+uid+'-catch"><rect width="300" height="400" fill="url(#'+uid+'-spot)"/></mask>'
      +'<mask id="'+uid+'-margin"><path d="M0 0H300V400H0Z" fill="white"/><ellipse cx="154" cy="151" rx="111" ry="148" fill="black"/><path d="M40 330H270V400H40Z" fill="black"/></mask></defs>'
      +'<g mask="url(#'+uid+'-margin)"><g data-pattern mask="url(#'+uid+'-catch)" fill="none" stroke="url(#'+uid+'-foil)" stroke-width=".6">'+shapes.join('')+'</g></g></g>';
  }

  function rollFinish() {
    let x = Math.random() * FINISH_SUM;
    for (const id of FINISH_IDS) { if (x < FINISHES[id].w) return id; x -= FINISHES[id].w; }
    return 'gold';
  }

  /* ---------- 材质层纹样：每种材质一套内联 SVG，纹样位置固定 ---------- */
  /* 纹样**只在初始化时生成一次**，之后只有「显现强度」随时间变。
     这是实体箔膜的物理逻辑：图案固定，反光随观察条件改变。 */

  let surfaceSerial=0;
  function buildFinishLayer(fin,seed){
    const id=fin.id,uid='foil'+(++surfaceSerial),rnd=seeded(seed||912),parts=[];
    const grad='url(#'+uid+'-spectrum)',gold='url(#'+uid+'-gold)';
    if(id==='gold'){
      for(let i=0;i<18;i++)parts.push('<path d="M-15 '+(180+i*10)+'Q'+(160+i*3)+' '+(360-i*5)+' '+(320-i*2)+' '+(180+i*5)+'" fill="none" stroke="'+gold+'" stroke-width="'+(i%3?1:2.5)+'"/>');
      parts.push('<circle cx="47" cy="92" r="29" fill="none" stroke="'+gold+'" stroke-width="3"/><path d="M47 70L54 86L72 92L54 98L47 116L40 98L22 92L40 86Z" fill="'+gold+'"/>');
    }else if(id==='prism'){
      for(let i=0;i<24;i++){const x=rnd()*300,y=rnd()*340;parts.push('<path d="M'+x+' '+y+'l'+(17+rnd()*30)+' -24 19 39-30 17Z" fill="'+grad+'" fill-opacity=".44" stroke="#fff" stroke-opacity=".8" stroke-width=".7"/>');}
    }else if(id==='laser'){
      for(let i=0;i<26;i++)parts.push('<ellipse cx="250" cy="105" rx="'+(20+i*6)+'" ry="'+(12+i*8)+'" fill="none" stroke="'+grad+'" stroke-width="'+(i%4?1.5:4)+'"/>');
    }else if(id==='relief'){
      for(let i=0;i<14;i++){const y=75+i*18;parts.push('<path d="M8 '+y+'C76 '+(y-54)+' 38 '+(y+28)+' 11 '+(y+47)+'M292 '+y+'C224 '+(y-54)+' 262 '+(y+28)+' 289 '+(y+47)+'" fill="none" stroke="#7470ba" stroke-opacity=".5" stroke-width="3.8"/><path d="M6 '+(y-2)+'C74 '+(y-56)+' 36 '+(y+26)+' 9 '+(y+45)+'M290 '+(y-2)+'C222 '+(y-56)+' 260 '+(y+26)+' 287 '+(y+45)+'" fill="none" stroke="#fffaf3" stroke-width="2.7"/>');}
    }else if(id==='seal'){
      for(const [x,y] of [[42,95],[258,280]]){for(let i=0;i<7;i++)parts.push('<circle cx="'+x+'" cy="'+y+'" r="'+(12+i*5)+'" fill="none" stroke="'+grad+'" stroke-width="1.2"/>');parts.push('<path d="M'+x+' '+(y-34)+'l21 34-21 34-21-34Z" fill="none" stroke="'+gold+'" stroke-width="3"/>');}
    }else if(id==='gloss'){
      parts.push('<path d="M-30 195Q80 345 330 85L330 111Q80 366-30 208Z" fill="'+grad+'" opacity=".7"/><path d="M-30 200Q80 352 330 99" fill="none" stroke="#fff" stroke-width="4"/><path d="M-30 60Q70 205 330 -20L330 6Q70 225-30 73Z" fill="#ffffff" opacity=".45"/>');
    }else if(id==='pearl'){
      for(let i=0;i<10;i++)parts.push('<path d="M-20 '+(135+i*23)+'Q145 '+(280-i*7)+' 323 '+(65+i*28)+'" fill="none" stroke="'+grad+'" stroke-width="'+(7+i%3*2)+'" opacity=".47"/>');
    }else if(id==='lentic'){
      parts.push('<g class="foil-view-a"><path d="M35 42L85 110L35 180L-14 110ZM268 220L318 288L268 358L218 288Z" fill="'+grad+'" opacity=".7"/></g><g class="foil-view-b"><circle cx="34" cy="105" r="43" fill="none" stroke="'+gold+'" stroke-width="13"/><circle cx="268" cy="288" r="43" fill="none" stroke="'+grad+'" stroke-width="13"/></g>');
      for(let i=0;i<76;i++)parts.push('<path d="M'+(i*4)+' 0V400" stroke="'+grad+'" stroke-width=".7" opacity=".6"/>');
    }
    const dust=[];
    for(let i=0;i<55;i++){const x=(rnd()*300).toFixed(2),y=(rnd()*337).toFixed(2),s=(.6+rnd()*1.5).toFixed(2),phase=(rnd()*6.28).toFixed(3);dust.push('<path class="foil-grain" data-phase="'+phase+'" d="M'+x+' '+y+'m-'+s+' 0l'+s+' -'+s+' '+s+' '+s+' -'+s+' '+s+'Z" fill="'+(id==='gold'?gold:grad)+'" opacity=".7"/>');}
    return '<svg class="foil-surface" viewBox="0 0 300 400" preserveAspectRatio="none" aria-hidden="true"><defs>'
      +'<linearGradient id="'+uid+'-spectrum" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#64f4ef"/><stop offset=".22" stop-color="#9f99ff"/><stop offset=".43" stop-color="#ff86d6"/><stop offset=".65" stop-color="#fff2a5"/><stop offset=".82" stop-color="#94e8ff"/><stop offset="1" stop-color="#c0a4ff"/></linearGradient>'
      +'<linearGradient id="'+uid+'-gold"><stop stop-color="#c17c1c"/><stop offset=".28" stop-color="#fff1a1"/><stop offset=".5" stop-color="#f6c452"/><stop offset=".72" stop-color="#fffbe6"/><stop offset="1" stop-color="#bc7017"/></linearGradient>'
      +'</defs><g class="foil-geometry">'+parts.join('')+'</g><g class="foil-dust">'+dust.join('')+'</g></svg>';
  }

  function render(inst,ms) {
    if(inst.el._entranceActive)return;
    const t=(ms-inst.revealMs)/1000;
    if(t<0){inst.el.style.visibility='hidden';return;}
    inst.el.style.visibility='visible';
    const reduced=inst.reduced,active=!reduced&&inst.el._viewActive;
    const pose=reduced?{x:.14,y:-.10}:inspectPose(Math.max(0,t));
    const manual=!!inst.el._inspectManual;
    const x=manual?inst.el._viewX||0:active?inst.el._viewX||0:pose.x,y=manual?inst.el._viewY||0:active?inst.el._viewY||0:pose.y;
    const key=x.toFixed(3)+':'+y.toFixed(3);
    if(t>3&&inst.opticalKey===key)return;
    inst.opticalKey=key;
    const el=inst.el;
    // Reflections respond to signed surface normals, including manual reduced-motion input.
    const normal=Math.atan(x*1.35),galleryCatch=.48+.36*Math.sin(normal*1.7-.15);
    el.style.setProperty('--gallery-light-x',(42+Math.sin(normal)*48).toFixed(2)+'%');
    el.style.setProperty('--gallery-dark-x',(78-Math.sin(normal)*42).toFixed(2)+'%');
    el.style.setProperty('--gallery-catch',galleryCatch.toFixed(3));
    el.style.setProperty('--view-x',x.toFixed(3));el.style.setProperty('--view-y',y.toFixed(3));
    el.style.setProperty('--light-x',(50+x*45).toFixed(2)+'%');el.style.setProperty('--light-y',(35+y*45).toFixed(2)+'%');
    el.style.setProperty('--light-angle',(125+x*35-y*15).toFixed(2)+'deg');
    el.style.setProperty('--catch',(reduced?.32:.34+Math.abs(x)*.58+Math.abs(y)*.12).toFixed(3));
    el.style.setProperty('--foil-a',(0.5+x*.5).toFixed(3));el.style.setProperty('--foil-b',(0.5-x*.5).toFixed(3));
    el.style.setProperty('--art-x',(reduced?0:x*1.4).toFixed(2)+'px');el.style.setProperty('--art-y',(reduced?0:y*.9).toFixed(2)+'px');
    el.style.setProperty('--front-x',(reduced?0:x*-.8).toFixed(2)+'px');
    if(inst.nativeCoat){
      global.MaterialCoat.render(inst.nativeCoat,x,y,reduced);
      const shell=el.closest('.card3d');
      if(shell&&!active&&!manual&&!reduced){shell.classList.add('tilting');shell.style.setProperty('--ry',(x*8).toFixed(2)+'deg');shell.style.setProperty('--rx',(-y*8).toFixed(2)+'deg');}
      return;
    }
    if(inst.stock){
      const refl=inst.stock.querySelector('[data-reflection]'),spot=inst.stock.querySelector('[data-hotspot]');
      if(refl){refl.setAttribute('x1',(-100+x*150).toFixed(2));refl.setAttribute('x2',(300+x*150).toFixed(2));}
      if(spot){spot.setAttribute('cx',(150+x*145).toFixed(2));spot.setAttribute('cy',(150-y*140).toFixed(2));}
    }
    if(inst.finishLayer){inst.finishLayer.style.opacity=String(reduced?.55:.62+Math.abs(x)*.32);inst.finishLayer.querySelectorAll('[data-phase]').forEach(p=>{const v=.2+.8*Math.pow(Math.max(0,Math.cos(Number(p.dataset.phase)+x*4+y*2)),6);p.setAttribute('opacity',v.toFixed(3));});}
  }

  const instances = [];
  const keepAlive = () => {
    if (global.Motion && !instances.some(i=>!i.reduced && global.Motion.now()-i.revealMs<3000)) global.Motion.unpump(keepAlive);
  };

  function mount(host, revealMs, finish, seed, opts) {
    const o = opts || {};
    const W = o.W || 300, H = o.H || 400, R = o.R || 7;
    const fin = FINISHES[finish] || FINISHES.gold;
    const inst = {
      el: host, revealMs: revealMs, finish: fin.id, W: W, H: H, R: R,
      outline: host.querySelector('[data-outline]') || null,
      art: host.querySelector('[data-art]') || null,
      finishLayer: host.querySelector('[data-finish-layer]') || null,
      parts: host.querySelector('[data-parts]') || null,
      plate: host.querySelector('[data-plate]') || null,
      stock: host.querySelector('[data-stock]') || null,
      partList: [],
      seed: seed,
      reduced: !!o.reduced,
    };
    if(host.classList.contains('material-card'))inst.nativeCoat=global.MaterialCoat.prepare(host,fin,seed);
    else if (inst.finishLayer) inst.finishLayer.innerHTML = buildFinishLayer(fin, seed);
    instances.push(inst);
    render(inst, revealMs + (inst.reduced ? 400 : 0));
    if (global.Motion && !inst.reduced) global.Motion.pump(keepAlive);
    return inst;
  }

  function unmount(host) {
    for(let i=instances.length-1;i>=0;i--)if(instances[i].el===host){if(instances[i].nativeCoat)global.MaterialCoat.dispose(instances[i].nativeCoat);instances.splice(i,1);}
    if(!instances.length&&global.Motion)global.Motion.unpump(keepAlive);
  }
  function unmountAll() {
    instances.forEach(i=>{if(i.nativeCoat)global.MaterialCoat.dispose(i.nativeCoat)});
    instances.length = 0;
    if (global.Motion) global.Motion.unpump(keepAlive);
  }
  function tick(ms) {
    for (let i = instances.length - 1; i >= 0; i--) {
      if (!instances[i].el.isConnected) { if(instances[i].nativeCoat)global.MaterialCoat.dispose(instances[i].nativeCoat);instances.splice(i, 1); continue; }
      render(instances[i], ms);
    }
  }

  global.SpecialFinish = {
    unmount, resolve, counts, LEGACY_MAP, inspectPose,
    FINISHES: FINISHES, FINISH_IDS: FINISH_IDS, FINISH_SUM: FINISH_SUM,
    rollFinish: rollFinish, buildFinishLayer: buildFinishLayer,
    mount: mount, tick: tick, unmountAll: unmountAll,
    wavePath: wavePath, seeded: seeded, envelope: envelope, instances: instances,
    stockLayer: stockLayer,
  };
})(window);
