/* Approved whole-card artwork + registered relief normals.
 * Reference pose is unmodified artwork; light/pose changes add differential shading.
 * This is a relightable 2.5D card, not a claim of recovered 3D geometry. */
(function(global){
 'use strict';
 const root='assets/materials/approved-relief/';
 const recipes={};
 const live=new Set();let gpu=null,failed=false;
 // A missing gold image must never hide the last complete face.
 function loadImage(image,url,owner){
  return (async()=>{
   for(let attempt=0;attempt<3;attempt++){
    if(owner?.disposed)throw Error('Card disposed');
    try{
     await new Promise((resolve,reject)=>{
      let settled=false;
      const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);image.onload=null;image.onerror=null;owner?.loads?.delete(cancel);error?reject(error):resolve()};
      const cancel=()=>finish(Error('Card disposed'));
      const timer=setTimeout(()=>finish(Error('Card image timeout')),12000);
      owner?.loads?.add(cancel);
      image.onload=()=>image.naturalWidth>0?finish():finish(Error('Empty card image'));
      image.onerror=()=>finish(Error('Card image unavailable'));
      const request=new URL(url,document.baseURI);if(attempt)request.searchParams.set('__retry',String(Date.now()));
      image.src=request.href;
     });
     if(image.decode)await image.decode();
     if(!image.naturalWidth||owner?.disposed)throw Error('Card image unavailable');
     image.style.removeProperty('visibility');
     return image;
    }catch(error){
     if(owner?.disposed||attempt===2)throw error;
     await new Promise(resolve=>setTimeout(resolve,attempt?1000:350));
    }
   }
  })();
 }
 const vs='attribute vec2 position;varying vec2 uv;void main(){uv=vec2(position.x*.5+.5,.5-position.y*.5);gl_Position=vec4(position,0.,1.);}';
 const fs=`precision highp float;
 varying vec2 uv;
 uniform sampler2D colorMap,normalMap;
 uniform vec2 pose;
 uniform float lightAngle,gold;
 vec3 normalAt(vec2 p){
  vec2 d=vec2(1./720.,1./960.);
  vec3 n=texture2D(normalMap,p).rgb*.28;
  n+=(texture2D(normalMap,p+d).rgb+texture2D(normalMap,p-d).rgb+texture2D(normalMap,p+vec2(d.x,-d.y)).rgb+texture2D(normalMap,p+vec2(-d.x,d.y)).rgb)*.18;
  n=n*2.-1.;n.xy*=1.1;return normalize(n);
 }
 vec3 rotateNormal(vec3 n,vec2 angle){
  float a=angle.x*.32,b=angle.y*.28;float ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b);
  n=vec3(ca*n.x+sa*n.z,n.y,-sa*n.x+ca*n.z);
  return vec3(n.x,cb*n.y-sb*n.z,sb*n.y+cb*n.z);
 }
 float specular(vec3 n,vec3 l,vec3 v,float rough){
  vec3 h=normalize(l+v);float nh=max(dot(n,h),0.),nv=max(dot(n,v),.08),nl=max(dot(n,l),0.);
  float a=rough*rough,a2=a*a,d=nh*nh*(a2-1.)+1.;
  float D=a2/(3.14159265*d*d+.0001),k=(rough+1.)*(rough+1.)*.125;
  float G=nv/(nv*(1.-k)+k)*nl/(nl*(1.-k)+k);
  return min(3.2,D*G*nl/(4.*nv*max(.08,nl)));
 }
 vec3 lighting(vec3 n,vec2 angle,float light,float rough){
  n=rotateNormal(n,angle);vec3 v=normalize(vec3((uv.x-.5)*-.12,(uv.y-.5)*.12,1.));
  float phi=light*1.15;vec3 key=normalize(vec3(-.48*cos(phi)+.95*sin(phi),.65,.95*cos(phi)+.4));
  vec3 edge=normalize(vec3(.8*cos(phi)+.6*sin(phi),-.16,.85*cos(phi)-.25*sin(phi)));
  float sp=specular(n,key,v,rough)*.5+specular(n,edge,v,rough*.82)*.24;
  float diffuse=.48+.32*max(dot(n,key),0.)+.16*max(dot(n,edge),0.);
  return vec3(diffuse,sp,max(dot(n,key),0.));
 }
 void main(){
  vec3 base=texture2D(colorMap,uv).rgb,n=normalAt(uv);
  float relief=smoothstep(.035,.26,length(n.xy));
  float rough=mix(.41,.23,relief);if(gold<.5)rough*=.82;
  vec3 ref=lighting(n,vec2(.14,-.10),0.,rough),now=lighting(n,pose,lightAngle,rough);
  vec3 linear=pow(base,vec3(2.2));
  float shade=clamp((now.x-ref.x)*.9,-.22,.25);
  float highlight=clamp((now.y-ref.y)*.45,-.18,.46);
  vec3 metal=mix(vec3(.92,.96,1.),vec3(1.,.72,.32),gold);
  vec3 outColor=linear*(1.+shade+min(0.,highlight)*.9)+metal*max(0.,highlight)*(1.-linear*.65);
  vec3 target=clamp(pow(max(outColor,vec3(0.)),vec3(1./2.2)),0.,1.);
  // Emit only the lighting difference over the untouched DOM artwork.
  // This preserves the approved fine grain at every angle, not just at rest.
  vec3 delta=target-base;
  vec3 coverage=max(delta,0.)/max(vec3(.002),1.-base)+max(-delta,0.)/max(vec3(.002),base);
  float alpha=clamp(max(coverage.r,max(coverage.g,coverage.b)),0.,1.);
  vec3 overlay=alpha<.0001?vec3(0.):(target-base*(1.-alpha))/alpha;
  gl_FragColor=vec4(clamp(overlay,0.,1.),alpha);
 }`;
 function init(){
  const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false,preserveDrawingBuffer:true,antialias:false,powerPreference:'low-power'});
  if(!gl)throw Error('No WebGL');
  const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
  const program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vs));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
  const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  const uniforms={};for(const k of ['colorMap','normalMap','pose','lightAngle','gold'])uniforms[k]=gl.getUniformLocation(program,k);
  const textures=new Map();
  const acquire=(url,loadedImage)=>{
   let e=textures.get(url);if(e){e.refs++;return e;}
   e={url,refs:1,texture:null};e.ready=(async()=>{
    const im=loadedImage||await loadImage(new Image(),url);
    try{
     const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
     // Mipmaps stop etched hair/cloth lines aliasing when a full card is phone-sized.
     const upload=document.createElement('canvas');upload.width=1024;upload.height=1024;
     const painter=upload.getContext('2d');painter.imageSmoothingEnabled=true;painter.imageSmoothingQuality='high';painter.drawImage(im,0,0,1024,1024);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,upload);gl.generateMipmap(gl.TEXTURE_2D);
     upload.width=1;upload.height=1;e.texture=t;e.image=im;return e;
    }catch(error){throw error;}
   })();textures.set(url,e);
   e.ready.catch(()=>{if(textures.get(url)===e)textures.delete(url)});
   return e;
  };
  const release=e=>{if(!e||--e.refs>0)return;if(textures.get(e.url)===e)textures.delete(e.url);e.ready.then(()=>gl.deleteTexture(e.texture),()=>{});};
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();failed=true;for(const o of live){o.ready=false;o.relightUnavailable=true;o.canvas.hidden=true;o.host.dataset.reliefState='static';o.host.dataset.reliefNormal='unavailable';if(o.artReady)o.status.hidden=true;}});
  return {canvas,gl,uniforms,textures,acquire,release};
 }
 function recipe(host,finish){
  if ((finish||host.dataset.finish)!=='gold') return null;
  const approved = Object.values(global.GOLD_CARDS||{}).find(r=>r.source===host.dataset.source);
  if(approved)return {base:'../'+approved.base,normal:'../'+approved.normal};
  const r=recipes[host.dataset.source];return r&&r.gold;
 }
 function prepare(host,finish){
  const r=recipe(host,finish);if(!r)return null;
  const portrait=host.querySelector('.card-portrait'),base=document.createElement('img');base.className='relief-base';base.alt='';base.setAttribute('aria-hidden','true');base.hidden=true;base.decoding='async';base.fetchPriority='high';
  const canvas=document.createElement('canvas');canvas.className='relief-relight';canvas.setAttribute('aria-hidden','true');canvas.hidden=true;
  const status=document.createElement('button');status.type='button';status.className='relief-recovery';status.setAttribute('aria-live','polite');
  portrait.append(base,canvas,status);host.classList.add('approved-relief');host.dataset.reliefArt='loading';host.dataset.reliefState='loading';
  const obj={approved:true,host,p:portrait,base,canvas,status,ctx:canvas.getContext('2d'),finish,ready:false,artReady:false,normalReady:false,normalImage:new Image(),relightUnavailable:false,disposed:false,loads:new Set(),x:.14,y:-.10,light:0};live.add(obj);
  obj.urls=[r.base,r.normal].map(n=>new URL(root+n,document.baseURI).href);
  obj.retry=()=>{
   if(obj.disposed)return Promise.resolve();if(obj.loading||obj.ready||obj.artReady&&obj.relightUnavailable)return obj.readyPromise;
   obj.loading=true;status.hidden=false;status.disabled=true;status.textContent=obj.artReady?'动态光照加载中…':'黄金卡面加载中…';host.dataset.reliefState='loading';
   if(!obj.artReady)host.dataset.reliefArt='loading';
   obj.artPromise=obj.artReady?Promise.resolve():loadImage(base,obj.urls[0],obj).then(()=>{
    if(obj.disposed)return;
    obj.artReady=true;base.hidden=false;host.dataset.reliefArt='ready';
   });
   obj.readyPromise=(async()=>{
    try{
     await obj.artPromise;if(obj.disposed)return;
     if(failed||!obj.ctx){obj.relightUnavailable=true;host.dataset.reliefState='static';host.dataset.reliefNormal='unavailable';status.hidden=true;return;}
     try{if(!gpu)gpu=init();}catch(error){failed=true;obj.relightUnavailable=true;host.dataset.reliefState='static';host.dataset.reliefNormal='unavailable';status.hidden=true;return;}
     status.textContent='动态光照加载中…';host.dataset.reliefNormal='loading';
     // Keep artwork decoded across retries; normal failures must recover independently.
     // Own the image request so closing the card cancels pending normal loads too.
     if(!obj.normalReady){await loadImage(obj.normalImage,obj.urls[1],obj);obj.normalReady=true;}
     if(obj.disposed||failed){if(!obj.disposed){obj.relightUnavailable=true;host.dataset.reliefState='static';host.dataset.reliefNormal='unavailable';status.hidden=true;}return;}
     if(obj.entries)obj.entries.forEach(gpu.release);
     obj.entries=[gpu.acquire(obj.urls[0],base),gpu.acquire(obj.urls[1],obj.normalImage)];
     await Promise.all(obj.entries.map(e=>e.ready));if(obj.disposed)return;
     obj.ready=true;render(obj,obj.x,obj.y);host.dataset.reliefState='ready';host.dataset.reliefNormal='ready';status.hidden=true;
    }catch(error){
     if(obj.disposed)return;
     obj.ready=false;canvas.hidden=true;host.dataset.reliefState='static';
     if(obj.entries){obj.entries.forEach(gpu.release);obj.entries=null;}
     if(!obj.artReady){base.hidden=true;host.dataset.reliefArt='error';status.hidden=false;status.disabled=false;status.textContent='黄金卡面未加载，点此重试';}
     else if(!obj.normalReady&&!obj.relightUnavailable){host.dataset.reliefNormal='error';status.hidden=false;status.disabled=false;status.textContent='动态光照未加载，点此重试';}
     else{obj.relightUnavailable=true;host.dataset.reliefNormal='unavailable';status.hidden=true;}
    }finally{obj.loading=false;}
   })();return obj.readyPromise;
  };
  status.addEventListener('click',event=>{event.stopPropagation();obj.retry()});obj.retry();
  obj.width=portrait.clientWidth;obj.height=portrait.clientHeight;
  if(global.ResizeObserver){obj.observer=new ResizeObserver(entries=>{const box=entries[0].contentRect;obj.width=box.width;obj.height=box.height;obj.drawKey='';render(obj,obj.x,obj.y);});obj.observer.observe(portrait);}
  return obj;
 }
 function render(obj,x,y){
  if(!obj||obj.disposed)return;obj.x=x;obj.y=y;
  // Exact artwork at calibration, with no GPU resampling changing its fine grain.
  if(!obj.ready||failed){obj.canvas.hidden=true;return;}
  obj.canvas.hidden=Math.abs(x-.14)<.0001&&Math.abs(y+.10)<.0001&&Math.abs(obj.light)<.0001;
  const {canvas:c,gl,uniforms:u}=gpu,w=obj.width||obj.p.clientWidth,h=obj.height||obj.p.clientHeight;if(!w||!h)return;
  const scale=Math.min(global.devicePixelRatio||1,1.5),width=Math.min(768,Math.round(w*scale)),height=Math.round(width*h/w);
  const drawKey=[width,height,x.toFixed(3),y.toFixed(3),obj.light.toFixed(3)].join(':');if(obj.drawKey===drawKey)return;obj.drawKey=drawKey;
  if(c.width!==width||c.height!==height){c.width=width;c.height=height;gl.viewport(0,0,width,height);}
  if(obj.canvas.width!==width||obj.canvas.height!==height){obj.canvas.width=width;obj.canvas.height=height;}
  obj.entries.forEach((e,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,e.texture);gl.uniform1i(u[i?'normalMap':'colorMap'],i);});
  gl.uniform2f(u.pose,x,y);gl.uniform1f(u.lightAngle,obj.light);gl.uniform1f(u.gold,obj.finish==='gold'?1:0);
  gl.drawArrays(gl.TRIANGLES,0,6);obj.ctx.clearRect(0,0,width,height);obj.ctx.drawImage(c,0,0);
 }
 function setLight(host,amount){for(const o of live)if(o.host===host){o.light=Math.max(-1,Math.min(1,amount));render(o,o.x,o.y);}}
 function dispose(o){if(!o||o.disposed)return;o.disposed=true;live.delete(o);for(const cancel of o.loads)cancel();if(o.observer)o.observer.disconnect();if(o.entries)o.entries.forEach(gpu.release);o.canvas.width=1;o.canvas.height=1;}
 const resume=()=>{if(document.hidden)return;for(const o of live)if(o.host.isConnected&&!o.ready&&!o.loading&&(!o.artReady||!o.relightUnavailable))o.retry()};
 global.addEventListener('online',resume);global.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);
 global.ReliefCard={prepare,render,dispose,setLight,loadImage,can:host=>!!recipe(host),stats:()=>({instances:live.size,textures:gpu?gpu.textures.size:0,webgl:!!gpu&&!failed})};
})(window);
