/* One light source, one burst, one normal-map lighting pass. Uses the reveal clock. */
(()=>{
'use strict';
const M=window.Motion,active=new Set();
const clamp=v=>Math.max(0,Math.min(1,v));
const ease=t=>1-Math.pow(1-clamp(t),3);
function play(stage,card,host,onGold){
 const wrap=card.closest('.result-card-wrap'),rect=card.getBoundingClientRect(),w=rect.width,h=rect.height;
 const layer=document.createElement('div');layer.className='gold-celebration';layer.setAttribute('aria-hidden','true');layer.dataset.cue='charge';
 layer.innerHTML='<canvas class="gold-light-field"></canvas><svg class="gold-edge" viewBox="0 0 300 400" preserveAspectRatio="none"><rect x="1" y="1" width="298" height="398" rx="10" pathLength="1"/></svg>';
 wrap.append(layer);stage.classList.add('gold-ceremony');
 const cv=layer.querySelector('canvas'),ctx=cv.getContext('2d'),edge=layer.querySelector('rect');
 const cw=Math.min(innerWidth,1400),ch=Math.min(innerHeight,1200),dpr=Math.min(devicePixelRatio||1,1.5);
 cv.width=cw;cv.height=ch;cv.style.width=cw+'px';cv.style.height=ch+'px';
 host._entranceActive=true;
 let seed=17931;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const dust=Array.from({length:112},(_,i)=>{const side=i%2?-1:1,depth=i%3;return {x:side*(w*.5+random()*w*.12),y:(random()-.5)*h,vx:side*(45+random()*95)*(depth*.4+.5),vy:-65-random()*100,size:[.7,1.2,2][depth],life:.7+random()*.7,alpha:[.32,.6,.8][depth]};});
 let t=0,burst=false,done=false,lightFrames=0;
 window.FX.clear();window.FX.sfx('goldCharge');
 const caption=stage.querySelector('#revealCaption'),tilt=card.querySelector('.card3d-tilt');
 if(caption)caption.style.opacity='0';
 const inst=host._goldInstance?.nativeCoat;
 function restore(){host._entranceActive=false;host._inspectManual=false;host._viewActive=false;delete host._viewX;delete host._viewY;window.ReliefCard?.setLight(host,0);if(inst)window.ReliefCard.render(inst,.14,-.1);tilt.style.removeProperty('transform');}
 function field(time){
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cw,ch);ctx.save();ctx.translate(cw/2,ch/2);ctx.globalCompositeOperation='lighter';
  const u=Math.max(0,(time-1150)/1000),pressure=ease(time/1150),flare=burst?(u<.09?u/.09:Math.exp(-(u-.09)*5)):0;
  const glow=burst?.12+flare*.75:.04+pressure*.07;
  const radial=ctx.createRadialGradient(-w*.2,-h*.16,w*.2,0,0,w*1.13);radial.addColorStop(0,'rgba(255,221,159,'+glow+')');radial.addColorStop(.58,'rgba(199,148,67,'+glow*.36+')');radial.addColorStop(1,'rgba(199,148,67,0)');ctx.fillStyle=radial;ctx.fillRect(-cw/2,-ch/2,cw,ch);
  if(burst&&u<.62){
   const power=clamp(1-u/.62)*.72;
   for(const [x,y,a] of [[-w*.5,-h*.38,-2.18],[w*.5,-h*.15,-.75],[-w*.5,h*.28,2.28],[w*.5,h*.33,.64]]){
    ctx.save();ctx.translate(x,y);ctx.rotate(a);const length=Math.max(cw,ch)*.82;
    const beam=ctx.createLinearGradient(0,0,length,0);beam.addColorStop(0,'rgba(255,238,194,'+power+')');beam.addColorStop(.22,'rgba(239,192,108,'+power*.6+')');beam.addColorStop(1,'rgba(239,192,108,0)');ctx.fillStyle=beam;ctx.beginPath();ctx.moveTo(0,-3);ctx.lineTo(length,-15);ctx.lineTo(length,13);ctx.lineTo(0,3);ctx.fill();ctx.restore();
   }
  }
  for(let i=0;i<dust.length;i++){
   const p=dust[i];let x=p.x,y=p.y,alpha,size=p.size;
   if(!burst){if(i>=40)continue;y-=time/1000*14;alpha=.08+pressure*.2;}
   else{if(u>p.life)continue;const f=clamp(u/p.life);x+=p.vx*u;y+=p.vy*u+48*u*u;alpha=p.alpha*Math.sin(Math.PI*f)*clamp((1.45-u)*2);}
   ctx.globalAlpha=alpha;ctx.fillStyle=i%3?'#e2bc72':'#ffe6b0';ctx.beginPath();ctx.arc(x,y,size,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;ctx.restore();
 }
 return new Promise(resolve=>{
  const obj={stop:()=>finish()};active.add(obj);
  function finish(){if(done)return;done=true;M.unpump(job);restore();layer.remove();stage.dataset.goldLightFrames=String(lightFrames);active.delete(obj);if(caption)caption.style.removeProperty('opacity');resolve();}
  function job(dt){
   if(!stage.isConnected){finish();return;}t+=dt;
   const charge=clamp((t-200)/900);edge.style.strokeDashoffset=String(1-charge);edge.style.opacity=String(t<1150?.1+charge*.8:Math.max(0,1-(t-1150)/800));
   if(t>=1150&&!burst){burst=true;layer.dataset.cue='burst';onGold();window.FX.sfx('goldStrike');}
   if(burst){
    const u=t-1150,phase=u<270?'transmuting':u<900?'gold-relight':'gold-settle';if(stage.dataset.phase!==phase)stage.dataset.phase=phase;
    const pose=u<900?-1.3*(1-ease(u/900)):Math.sin(clamp((u-900)/800)*Math.PI)*.7;
    tilt.style.transform='perspective(900px) rotateY('+pose+'deg) scale('+(1+.02*(1-ease(u/1200)))+')';
    if(u>=240&&u<=1000){const progress=ease((u-240)/760);host._inspectManual=true;host._viewX=.14;host._viewY=-.1;window.ReliefCard?.setLight(host,-.65+progress*1.3);lightFrames++;}
    else if(u>1000&&u<1400)window.ReliefCard?.setLight(host,.65*(1-ease((u-1000)/400)));
    if(u>1450&&caption){caption.innerHTML='<span>'+(stage.dataset.goldTier||'UR')+' · GOLD</span><b class="craft-found">黄金</b>';caption.style.opacity=String(clamp((u-1450)/250));}
   }
   field(t);if(t>=3200)finish();
  }
  M.pump(job);
 });
}
window.GoldEntrance={play,clear:()=>{for(const obj of [...active])obj.stop();},count:()=>active.size};
})();
