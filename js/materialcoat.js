/* Four print stocks. The environment is fixed; reflection responds to card normals. */
(function(global){
 'use strict';
 let serial=0;const ns='http://www.w3.org/2000/svg';
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function prepare(host,finish,seed){
  if(global.ReliefCard){const approved=global.ReliefCard.prepare(host,global.SpecialFinish.resolve(finish.id));if(approved)return approved;}
  if(global.UniversalMetal){const universal=global.UniversalMetal.prepare(host,global.SpecialFinish.resolve(finish.id));if(universal)return universal;}
  const portrait=host.querySelector('.card-portrait'),img=portrait.querySelector('img');
  if(!img)return null;
  const type=global.SpecialFinish.resolve(finish.id),id='stock'+(++serial),isGold=type==='gold',metal=isGold||type==='relief';
  host.dataset.finish=type;
  host.style.setProperty('--metal-atlas','url("'+new URL('assets/materials/metal-leaf-grain-1.3.2.png',document.baseURI).href+'")');
  let state=(seed||1234)>>>0;const rnd=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const rest=(rnd()-.5)*.1;
  const atlas=new URL('assets/materials/metal-leaf-grain-1.3.2.png',document.baseURI).href;
  // Sample the untouched generated atlas; textures never translate with time/angle.
  const metalTexture=kind=>{
   const tile='<svg width="1" height="1" viewBox="0 0 1 1" preserveAspectRatio="none"><image href="'+atlas+'" x="'+(kind==='grain'?-1:0)+'" y="'+(isGold?0:-1)+'" width="2" height="2" preserveAspectRatio="none"/></svg>';
   // Mirror the leaf at a finer scale, avoiding hard seams between atlas repeats.
   return '<pattern id="'+id+'-'+kind+'" width="'+(kind==='leaf'?'180':'300')+'" height="'+(kind==='leaf'?'240':'400')+'" patternUnits="userSpaceOnUse" viewBox="0 0 '+(kind==='leaf'?'2 2':'1 1')+'" preserveAspectRatio="none">'+tile+(kind==='leaf'?'<g transform="translate(2 0) scale(-1 1)">'+tile+'</g><g transform="translate(0 2) scale(1 -1)">'+tile+'</g><g transform="translate(2 2) scale(-1 -1)">'+tile+'</g>':'')+'</pattern>';
  };
  const textureRect=kind=>'<rect width="300" height="400" fill="url(#'+id+'-'+kind+')"/>';

  const defs=document.createElementNS(ns,'svg');defs.classList.add('coat-defs');defs.setAttribute('aria-hidden','true');
  const table=isGold?['.055 .29 .63 .88 1','.025 .14 .41 .72 .96','.006 .026 .09 .28 .72']:['.018 .16 .42 .77 .99','.027 .19 .48 .83 1','.042 .23 .55 .90 1'];
  defs.innerHTML='<defs><filter id="'+id+'-metal" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">'
   +'<feColorMatrix type="saturate" values="0" result="gray"/><feComponentTransfer in="gray" result="ink"><feFuncR type="table" tableValues="'+table[0]+'"/><feFuncG type="table" tableValues="'+table[1]+'"/><feFuncB type="table" tableValues="'+table[2]+'"/></feComponentTransfer>'
   +'<feGaussianBlur in="gray" stdDeviation=".45" result="height"/><feColorMatrix in="height" type="luminanceToAlpha" result="heightAlpha"/>'
   +'<feSpecularLighting in="heightAlpha" surfaceScale="'+(isGold?'1.7':'2.5')+'" specularConstant=".68" specularExponent="'+(isGold?'19':'27')+'" lighting-color="'+(isGold?'#fff1be':'#deefff')+'" result="shine"><fePointLight data-metal-light x="100" y="-50" z="190"/></feSpecularLighting>'
   +'<feComposite in="shine" in2="SourceAlpha" operator="in" result="spec"/><feBlend in="ink" in2="spec" mode="screen"/></filter></defs>';
  host.appendChild(defs);host.style.setProperty('--coat-metal-filter','url("#'+id+'-metal")');
  const grain=[],glints=[],nacre=[],flakeGround=[];
  for(let i=0;i<(type==='prism'?380:130);i++){
   const x=rnd()*300,y=rnd()*400,r=.16+rnd()*.35;
   grain.push('<path d="M'+x.toFixed(2)+' '+y.toFixed(2)+'l'+(r*2).toFixed(2)+' -.35" stroke="'+(i%3?'#fff':'#000')+'" stroke-opacity="'+(type==='prism'?'.18':'.10')+'" stroke-width=".45"/>');
  }
  if(type==='prism')for(let i=0;i<300;i++){
   const x=rnd()*300,y=rnd()*400,r=i%9===0?1.1:.35+rnd()*.55,angle=rnd()*6.283;
   glints.push('<path data-glint="'+angle.toFixed(3)+'" data-glint-y="'+(rnd()*2-1).toFixed(3)+'" d="M'+x.toFixed(2)+' '+y.toFixed(2)+'l'+r.toFixed(2)+' -'+(r*.58).toFixed(2)+' '+(r*.7).toFixed(2)+' '+(r*.8).toFixed(2)+' -'+r.toFixed(2)+' '+(r*.65).toFixed(2)+'Z" fill="'+(i%4?'#e8e4ed':'#e5d9b9')+'" opacity=".08"/>');
  }
  if(type==='prism')for(let i=0;i<150;i++){
   const x=rnd()*58,y=rnd()*58,r=.16+rnd()*.37;
   flakeGround.push('<path d="M'+x.toFixed(2)+' '+y.toFixed(2)+'l'+(r*1.7).toFixed(2)+' -.25 '+(r*.45).toFixed(2)+' .5" fill="none" stroke="'+(i%4?'#b3abbf':'#fff1d7')+'" stroke-width=".45" opacity="'+(.12+rnd()*.28).toFixed(2)+'"/>');
  }
  if(type==='pearl')for(let i=0;i<34;i++){
   const y=i*15-100,shift=Math.sin(i*.51)*14;
   nacre.push('<path data-nacre="'+(i*.37).toFixed(3)+'" d="M-35 '+y+'C'+(40+shift).toFixed(1)+' '+(y-42)+' '+(98-shift).toFixed(1)+' '+(y+24)+' 165 '+(y+4)+'S265 '+(y-38)+' 342 '+(y+3)+'" fill="none" stroke="'+(i%4?'#ffffff':'#bcabb4')+'" stroke-width="'+(i%4?'.8':'.45')+'" opacity=".2"/>');
  }
  const layer=document.createElement('div');layer.className='coat-layers';layer.setAttribute('aria-hidden','true');
  const colourMatrix=(white)=>'0 0 0 0 '+(white?'1':'0')+' 0 0 0 0 '+(white?'1':'0')+' 0 0 0 0 '+(white?'1':'0')+' 0 0 0 1 0';
  layer.innerHTML='<svg class="coat-surface" viewBox="0 0 300 400" preserveAspectRatio="none"><defs>'
   +'<filter id="'+id+'-black"><feColorMatrix type="matrix" values="'+colourMatrix(false)+'"/></filter><filter id="'+id+'-white"><feColorMatrix type="matrix" values="'+colourMatrix(true)+'"/></filter>'
   +'<mask id="'+id+'-free" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="400"><rect width="300" height="400" fill="white"/><image data-exclusion href="'+img.getAttribute('src')+'" width="300" height="320" preserveAspectRatio="xMidYMid meet" filter="url(#'+id+'-black)"/></mask>'
   +'<mask id="'+id+'-art" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="400"><image data-art-mask href="'+img.getAttribute('src')+'" width="300" height="320" preserveAspectRatio="xMidYMid meet" filter="url(#'+id+'-white)"/></mask>'
   +'<radialGradient id="'+id+'-soft"><stop stop-color="#fff" stop-opacity=".78"/><stop offset=".5" stop-color="#fff" stop-opacity=".30"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
   +'<radialGradient id="'+id+'-shade"><stop stop-color="'+(isGold?'#4f3108':'#122336')+'" stop-opacity=".65"/><stop offset="1" stop-color="#16263a" stop-opacity="0"/></radialGradient>'
   +'<linearGradient id="'+id+'-window"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".26" stop-color="#fff" stop-opacity=".03"/><stop offset=".44" stop-color="#fff" stop-opacity=".72"/><stop offset=".57" stop-color="#fff" stop-opacity=".88"/><stop offset=".74" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'
   +'<filter id="'+id+'-soften"><feGaussianBlur stdDeviation="'+(isGold?'10':type==='relief'?'3':'18')+'"/></filter>'
   +(metal?metalTexture('leaf')+metalTexture('grain')
    +'<radialGradient id="'+id+'-leafFade"><stop stop-color="white"/><stop offset=".55" stop-color="#ccc"/><stop offset="1" stop-color="black"/></radialGradient>'
    +'<mask id="'+id+'-leafArea"><rect width="300" height="400" fill="black"/><ellipse cx="-8" cy="320" rx="143" ry="176" fill="url(#'+id+'-leafFade)"/><ellipse cx="292" cy="23" rx="93" ry="122" fill="url(#'+id+'-leafFade)"/></mask>':'')
   +'<pattern id="'+id+'-velvet" width="58" height="58" patternUnits="userSpaceOnUse">'+flakeGround.join('')+'</pattern>'
   +'</defs><g mask="url(#'+id+'-free)"><rect class="coat-stock" width="300" height="400"/>'
   +(metal?'<g class="coat-metal-ground">'+textureRect('grain')+'</g><g class="coat-leaf-ground" mask="url(#'+id+'-leafArea)">'+textureRect('leaf')+'</g>':'')
   +(type==='pearl'?'<g class="coat-nacre">'+nacre.join('')+'</g>':'')
   +'<g class="coat-micro">'+grain.join('')+'</g>'
   +(type==='prism'?'<rect width="300" height="400" fill="url(#'+id+'-velvet)"/><g class="coat-glints">'+glints.join('')+'</g>':'')+'</g>'
   +(metal?'<g class="coat-metal-art" mask="url(#'+id+'-art)">'+textureRect('grain')+'</g>':'')
   +'<g class="coat-environment" data-environment filter="url(#'+id+'-soften)">'
   +'<ellipse cx="19" cy="122" rx="96" ry="270" fill="url(#'+id+'-shade)"/>'
   +'<path d="M89 -80Q132 110 89 258T114 490L215 490Q169 278 202 130T186 -80Z" fill="url(#'+id+'-window)"/>'
   +'<ellipse cx="330" cy="300" rx="131" ry="227" fill="url(#'+id+'-soft)"/>'
   +'<ellipse cx="118" cy="-22" rx="218" ry="101" fill="url(#'+id+'-soft)"/>'
   +'</g>'
   +(type==='prism'?'<g class="coat-art-glints" mask="url(#'+id+'-art)">'+glints.slice(0,80).join('')+'</g>':'')
   +(type==='pearl'?'<g class="coat-nacre-art" mask="url(#'+id+'-art)">'+nacre.slice(0,8).join('')+'</g>':'')
   +'</svg><i class="coat-rim"></i>';
  portrait.appendChild(layer);
  const obj={host,p:portrait,img,layer,finish:type,metal,rest,light:defs.querySelector('[data-metal-light]'),environment:layer.querySelector('[data-environment]'),exclusion:layer.querySelector('[data-exclusion]'),artMask:layer.querySelector('[data-art-mask]'),glints:Array.from(layer.querySelectorAll('[data-glint]')),nacre:Array.from(layer.querySelectorAll('[data-nacre]'))};
  const sync=()=>{const w=portrait.clientWidth||300,h=portrait.clientHeight||400;for(const [key,value] of Object.entries({x:img.offsetLeft/w*300,y:img.offsetTop/h*400,width:img.offsetWidth/w*300,height:img.offsetHeight/h*400})){obj.exclusion.setAttribute(key,value.toFixed(3));obj.artMask.setAttribute(key,value.toFixed(3));}if(obj.pbr&&global.MetalPBR)global.MetalPBR.render(obj,obj.pbr.x,obj.pbr.y);};
  sync();if(global.ResizeObserver){obj.observer=new ResizeObserver(sync);obj.observer.observe(portrait)}
  if(global.MetalPBR)global.MetalPBR.prepare(obj);
  return obj;
 }
 function render(obj,x,y,reduced){
  if(!obj)return;
  if(obj.universal){global.UniversalMetal.render(obj,x,y);return;}
  if(obj.approved){global.ReliefCard.render(obj,x,y);return;}
  if(global.MetalPBR)global.MetalPBR.render(obj,x,y);
  const nx=clamp(x+obj.rest,-1,1),ny=clamp(y,-1,1),normal=Math.atan(nx*1.35),roll=normal*12+ny*4;
  const shift=38*Math.sin(normal)*Math.abs(Math.sin(normal))+.5*ny;
  obj.environment.setAttribute('transform','translate('+shift.toFixed(3)+' '+(ny*13).toFixed(3)+') rotate('+roll.toFixed(3)+' 150 200) scale('+(1+Math.abs(ny)*.07).toFixed(3)+' 1)');
  const catchLight=clamp(.31+.29*Math.cos(normal*2.2-.6)+Math.abs(ny)*.1,.2,.85);
  obj.host.style.setProperty('--surface-catch',catchLight.toFixed(3));
  obj.host.style.setProperty('--surface-balance',(48+nx*11+ny*4).toFixed(2)+'%');
  obj.host.style.setProperty('--surface-warm',(20+nx*11).toFixed(2)+'deg');
  const w=obj.p.clientWidth||300,h=obj.p.clientHeight||400;
  obj.light.setAttribute('x',(w*(.28+Math.sin(normal)*.72)).toFixed(2));obj.light.setAttribute('y',(h*(-.18+ny*.65)).toFixed(2));obj.light.setAttribute('z',(w*(.68+Math.cos(normal)*.12)).toFixed(2));
  if(obj.finish==='prism')for(const p of obj.glints){
   const dot=Math.cos(Number(p.dataset.glint)-normal*3.2+Number(p.dataset.glintY)*ny*2);
   p.setAttribute('opacity',(.05+.95*Math.pow(Math.max(0,dot),22)).toFixed(3));
  }
  if(obj.finish==='pearl')for(const p of obj.nacre){
   const v=Math.sin(Number(p.dataset.nacre)+normal*.85+ny*.4);
   p.setAttribute('opacity',(.19+v*.1).toFixed(3));
  }
 }
 function dispose(obj){if(obj&&obj.universal){global.UniversalMetal.dispose(obj);return;}if(obj&&obj.approved){global.ReliefCard.dispose(obj);return;}if(obj&&global.MetalPBR)global.MetalPBR.dispose(obj);if(obj&&obj.observer)obj.observer.disconnect()}
 global.MaterialCoat={prepare,render,dispose};
})(window);
