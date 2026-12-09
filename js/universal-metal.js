/* Runtime relief from the card's actual image. No per-character generated portrait.
 * Alpha distance bevel + locally normalized multiscale engraving + AO.
 * Geometry is shared by gold/silver; lighting responds to card/light, not a timer. */
(function(global){
 'use strict';
 const version='relief-135b',cache=new Map(),live=new Set();let gpu=null,worker=null,serial=0;
 const jobs=new Map();let stopped=false;
 function geometryWorker(){
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  function blur(src,w,h,r){
   r=Math.max(1,Math.round(r));const tmp=new Float32Array(w*h),out=new Float32Array(w*h),scale=1/(2*r+1);
   for(let y=0;y<h;y++){let sum=0;const row=y*w;for(let k=-r;k<=r;k++)sum+=src[row+clamp(k,0,w-1)];for(let x=0;x<w;x++){tmp[row+x]=sum*scale;sum+=src[row+clamp(x+r+1,0,w-1)]-src[row+clamp(x-r,0,w-1)];}}
   for(let x=0;x<w;x++){let sum=0;for(let k=-r;k<=r;k++)sum+=tmp[clamp(k,0,h-1)*w+x];for(let y=0;y<h;y++){out[y*w+x]=sum*scale;sum+=tmp[clamp(y+r+1,0,h-1)*w+x]-tmp[clamp(y-r,0,h-1)*w+x];}}
   return out;
  }
  function distance(mask,w,h,inside){
   const d=new Float32Array(w*h);for(let i=0;i<d.length;i++)d[i]=(mask[i]>.5)===inside?1e4:0;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;let a=d[i];if(x)a=Math.min(a,d[i-1]+1);if(y){a=Math.min(a,d[i-w]+1);if(x)a=Math.min(a,d[i-w-1]+1.414);if(x+1<w)a=Math.min(a,d[i-w+1]+1.414);}d[i]=a;}
   for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const i=y*w+x;let a=d[i];if(x+1<w)a=Math.min(a,d[i+1]+1);if(y+1<h){a=Math.min(a,d[i+w]+1);if(x)a=Math.min(a,d[i+w-1]+1.414);if(x+1<w)a=Math.min(a,d[i+w+1]+1.414);}d[i]=a;}
   return d;
  }
  self.onmessage=e=>{try{
   const {id,w,h,opaque}=e.data,p=new Uint8ClampedArray(e.data.pixels),n=w*h,alpha=new Float32Array(n),lum=new Float32Array(n),start=performance.now();
   for(let i=0;i<n;i++){alpha[i]=p[i*4+3]/255;const a=alpha[i];lum[i]=(.2126*p[i*4]+.7152*p[i*4+1]+.0722*p[i*4+2])/255*a+.55*(1-a);}
   // Mild prefilter prevents compression artifacts becoming embossed speckles.
   const fine=blur(lum,w,h,1),mid=blur(fine,w,h,Math.max(2,h/205)),broad=blur(mid,w,h,Math.max(7,h/64));
   const band=new Float32Array(n),sq=new Float32Array(n);for(let i=0;i<n;i++){band[i]=fine[i]-mid[i];sq[i]=band[i]*band[i];}
   const energy=blur(sq,w,h,Math.max(8,h/32)),inner=distance(alpha,w,h,true),outer=distance(alpha,w,h,false),height=new Float32Array(n),shade=new Float32Array(n);
   for(let i=0;i<n;i++){
    const a=alpha[i],d=inner[i],chamfer=1-Math.exp(-d/Math.max(2,h/110));
    // Sliding sums may round a zero local variance just below zero.
    const folds=clamp((mid[i]-broad[i])/.15,-1,1),etch=clamp(band[i]/(.035+Math.sqrt(Math.max(0,energy[i]))*2),-1,1);
    const relief=opaque?.28:1;
    height[i]=a*relief*(.009*chamfer+.022*(broad[i]-.45)+.0045*folds+.0006*etch);
    // Keep fine printed lines legible without confusing black ink with deep holes.
    shade[i]=clamp(.18+.94*fine[i]+etch*.035,.20,1.08);
   }
   const smooth=blur(height,w,h,1),normal=new Uint8ClampedArray(n*4),surface=new Uint8ClampedArray(n*4);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,a=alpha[i],dx=(smooth[y*w+Math.min(w-1,x+1)]-smooth[y*w+Math.max(0,x-1)])*w*.5,dy=(smooth[Math.min(h-1,y+1)*w+x]-smooth[Math.max(0,y-1)*w+x])*h*.5;
    const inv=1/Math.hypot(dx,dy,1),ao=opaque?1:(a>.5?1-.13*Math.exp(-inner[i]/2):1-.19*Math.exp(-outer[i]/3));
    normal[i*4]=Math.round((-dx*inv*.5+.5)*255);normal[i*4+1]=Math.round((dy*inv*.5+.5)*255);normal[i*4+2]=Math.round((inv*.5+.5)*255);normal[i*4+3]=255;
    surface[i*4]=Math.round(shade[i]*ao*220);surface[i*4+1]=Math.round(a*255);surface[i*4+2]=Math.round(clamp(.34+Math.abs(band[i])*.8+(a<.99?.07:0),.24,.55)*255);surface[i*4+3]=255;
   }
   for(let i=0;i<n;i++)if(normal[i*4+2]<128)throw Error('Invalid relief normal at '+i);
   self.postMessage({id,w,h,opaque,normal:normal.buffer,surface:surface.buffer,ms:performance.now()-start},[normal.buffer,surface.buffer]);
  }catch(error){self.postMessage({id:e.data.id,error:String(error)});}};
 }
 function getWorker(){if(!worker){const url=URL.createObjectURL(new Blob(['('+geometryWorker.toString()+')()'],{type:'text/javascript'}));worker=new Worker(url);URL.revokeObjectURL(url);worker.onmessage=e=>{const job=jobs.get(e.data.id);if(!job)return;jobs.delete(e.data.id);e.data.error?job.reject(Error(e.data.error)):job.resolve(e.data);};worker.onerror=e=>{for(const j of jobs.values())j.reject(Error(e.message));jobs.clear();};}return worker;}
 function acquire(url){
  const key=version+'|'+url;let e=cache.get(key);if(e){e.refs++;e.last=performance.now();return e;}
  e={key,url,refs:1,last:performance.now(),texture:null};
  e.ready=new Promise((resolve,reject)=>{
   const im=new Image();im.onload=()=>{try{
    const probe=document.createElement('canvas'),pw=96,ph=Math.max(1,Math.round(96*im.naturalHeight/im.naturalWidth));probe.width=pw;probe.height=ph;const pc=probe.getContext('2d',{willReadFrequently:true});pc.drawImage(im,0,0,pw,ph);const px=pc.getImageData(0,0,pw,ph).data;
    let left=pw,top=ph,right=-1,bottom=-1,clear=0;for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){const a=px[(y*pw+x)*4+3];if(a<16)clear++;if(a>8){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}}
    const opaque=clear/(pw*ph)<.015||right<0,w=432,h=576,c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingQuality='high';
    const sx=opaque?0:Math.max(0,(left-1)/pw*im.naturalWidth),sy=opaque?0:Math.max(0,(top-1)/ph*im.naturalHeight),sw=opaque?im.naturalWidth:Math.min(im.naturalWidth-sx,(right-left+3)/pw*im.naturalWidth),sh=opaque?im.naturalHeight:Math.min(im.naturalHeight-sy,(bottom-top+3)/ph*im.naturalHeight);
    const aw=w*.90,ah=h*.845,fit=Math.min(aw/sw,ah/sh),dw=sw*fit,dh=sh*fit,tx=(w-dw)/2,ty=h*.025+(ah-dh)/2;
    ctx.drawImage(im,sx,sy,sw,sh,tx,ty,dw,dh);const pixels=ctx.getImageData(0,0,w,h).data,id=++serial;
    const task=new Promise((resolve,reject)=>jobs.set(id,{resolve,reject}));getWorker().postMessage({id,w,h,opaque,pixels:pixels.buffer},[pixels.buffer]);
    task.then(result=>{e.geometry=result;e.opaque=opaque;e.placement={sx,sy,sw,sh,tx,ty,dw,dh,w,h};e.sourceSize={width:im.naturalWidth,height:im.naturalHeight};resolve(e);},reject);
   }catch(error){reject(error);}};im.onerror=()=>reject(Error('Failed source image: '+url));im.src=url;
  });cache.set(key,e);return e;
 }
 const vs='attribute vec2 position;varying vec2 uv;void main(){uv=vec2(position.x*.5+.5,.5-position.y*.5);gl_Position=vec4(position,0.,1.);}';
 const fs=`precision highp float;varying vec2 uv;uniform sampler2D normalMap,surfaceMap,metalAtlas;uniform vec2 pose;uniform float lightAngle,gold;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 vec3 rotateN(vec3 n){float a=pose.x*.42,b=pose.y*.35;float ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b);n=vec3(ca*n.x+sa*n.z,n.y,-sa*n.x+ca*n.z);return vec3(n.x,cb*n.y-sb*n.z,sb*n.y+cb*n.z);}
 float spec(vec3 n,vec3 l,vec3 v,float rough){vec3 h=normalize(l+v);float nh=max(dot(n,h),0.),nl=max(dot(n,l),0.),nv=max(dot(n,v),.08),a=rough*rough,a2=a*a,d=nh*nh*(a2-1.)+1.,k=(rough+1.)*(rough+1.)*.125;return min(2.5,a2/(3.14159*d*d+.0001)*(nv/(nv*(1.-k)+k))*(nl/(nl*(1.-k)+k))*nl/(4.*nv*max(.08,nl)));}
 void main(){
  vec3 data=texture2D(surfaceMap,uv).rgb,raw=texture2D(normalMap,uv).rgb*2.-1.;
  vec2 stockUV=vec2(.5+fract(uv.x*3.)*.5,(1.-gold)*.5+fract(uv.y*4.)*.5);
  vec3 stock=texture2D(metalAtlas,stockUV).rgb;
  vec2 stepUV=vec2(1./1254.,0.);float tx=dot(texture2D(metalAtlas,stockUV+stepUV).rgb-texture2D(metalAtlas,stockUV-stepUV).rgb,vec3(.333));
  float ty=dot(texture2D(metalAtlas,stockUV+stepUV.yx).rgb-texture2D(metalAtlas,stockUV-stepUV.yx).rgb,vec3(.333));
  float grain=hash(floor(uv*vec2(950.,1266.)))-.5;raw.xy+=vec2(tx,-ty)*mix(.18,.06,data.g)+grain*.008;
  vec3 n=normalize(rotateN(raw)),v=normalize(vec3((.5-uv.x)*.12,(uv.y-.5)*.12,1.));float phi=lightAngle*1.1;
  vec3 l=normalize(vec3(-.6*cos(phi)+.95*sin(phi),.68,1.05*cos(phi)+.35)),rim=normalize(vec3(.85,-.2,.85));
  float rough=mix(.22,.28,gold)+(data.b-.35)*.4;
  float nl=max(dot(n,l),0.),nl2=max(dot(n,rim),0.);
  vec3 reflected=reflect(-v,n);float window=.5+.5*sin(reflected.x*5.5+reflected.y*1.3-lightAngle*.6);
  float lighting=.17+.47*nl+.11*nl2+.3*window*window;
  float highlight=spec(n,l,v,rough)*.44+spec(n,rim,v,rough*.9)*.2;
  vec3 f0=mix(vec3(.83,.88,.94),vec3(1.,.62,.14),gold);
  float ink=mix(.92,data.r,data.g);
  vec3 ground=pow(stock,vec3(2.2));
  vec3 metal=mix(f0,ground,mix(.46,.10,data.g));
  vec3 color=metal*(lighting*ink+grain*.016)+mix(vec3(1.),vec3(1.,.91,.68),gold)*highlight;
  // Quiet fine border in the same material, leaving exact original art intact.
  float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));color+=f0*(1.-smoothstep(.003,.007,edge))*.12;
  gl_FragColor=vec4(pow(clamp(color,0.,1.),vec3(1./2.2)),1.);
 }`;
 function init(){
  const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'low-power'});if(!gl)throw Error('WebGL unavailable');
  const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
  const program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vs));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
  const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);const a=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  const u={};for(const name of ['normalMap','surfaceMap','metalAtlas','pose','lightAngle','gold'])u[name]=gl.getUniformLocation(program,name);
  let atlas=null;
  const atlasReady=new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>{atlas=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,atlas);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);resolve();};im.onerror=reject;im.src=new URL('assets/materials/metal-leaf-grain-1.3.2.png',document.baseURI).href;});
  canvas.addEventListener('webglcontextlost',ev=>{ev.preventDefault();stopped=true;for(const o of live){o.canvas.hidden=true;o.host.classList.remove('universal-ready');o.host.dataset.universalState='fallback';}});
  return {canvas,gl,u,atlasReady,get atlas(){return atlas;}};
 }
 function upload(entry){if(entry.textures)return;const {gl}=gpu;entry.textures=[];for(const name of ['normal','surface']){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,entry.geometry.w,entry.geometry.h,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(entry.geometry[name]));entry.textures.push(t);}}
 function trim(){const idle=Array.from(cache.values()).filter(e=>!e.refs).sort((a,b)=>a.last-b.last);while(cache.size>12&&idle.length){const e=idle.shift();if(e.textures)for(const t of e.textures)gpu.gl.deleteTexture(t);cache.delete(e.key);}}
 function prepare(host,finish){
  // Experimental inference has not met the approved art bar; never replace default cards.
  if(!new URLSearchParams(location.search).has('universal')||stopped||!['gold','relief'].includes(finish))return null;
  const portrait=host.querySelector('.card-portrait'),img=portrait&&portrait.querySelector('img');if(!img)return null;
  try{if(!gpu)gpu=init();}catch(e){return null;}
  const url=new URL(host.dataset.source||img.getAttribute('src'),document.baseURI).href,entry=acquire(url),canvas=document.createElement('canvas');canvas.className='universal-metal-canvas';canvas.setAttribute('aria-hidden','true');canvas.hidden=true;portrait.appendChild(canvas);
  const obj={universal:true,host,p:portrait,img,canvas,ctx:canvas.getContext('2d',{alpha:false}),entry,finish,x:.14,y:-.10,light:0,disposed:false,ready:false};live.add(obj);host.classList.add('universal-metal');host.dataset.universalState='loading';
  Promise.all([entry.ready,gpu.atlasReady]).then(()=>{if(obj.disposed)return;upload(entry);obj.ready=true;host.dataset.artRoute=entry.opaque?'complete-image-engraving':'alpha-relief';host.dataset.universalState='ready';host.classList.add('universal-ready');render(obj,obj.x,obj.y);canvas.hidden=false;}).catch(()=>{if(!obj.disposed)host.dataset.universalState='fallback';});
  if(global.ResizeObserver){obj.observer=new ResizeObserver(()=>render(obj,obj.x,obj.y));obj.observer.observe(portrait);}return obj;
 }
 function render(o,x,y){if(!o||o.disposed)return;o.x=x;o.y=y;if(!o.ready||stopped)return;const {canvas,gl,u}=gpu,w=o.p.clientWidth,h=o.p.clientHeight;if(!w||!h)return;
  const width=Math.min(864,Math.round(w*Math.min(global.devicePixelRatio||1,1.6))),height=Math.round(width*h/w);if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;gl.viewport(0,0,width,height);}if(o.canvas.width!==width||o.canvas.height!==height){o.canvas.width=width;o.canvas.height=height;}
  o.entry.textures.forEach((t,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(u[i?'surfaceMap':'normalMap'],i);});gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,gpu.atlas);gl.uniform1i(u.metalAtlas,2);gl.uniform2f(u.pose,x,y);gl.uniform1f(u.lightAngle,o.light);gl.uniform1f(u.gold,o.finish==='gold'?1:0);gl.drawArrays(gl.TRIANGLES,0,6);o.ctx.drawImage(canvas,0,0);
 }
 function setLight(host,v){for(const o of live)if(o.host===host){o.light=Math.max(-1,Math.min(1,v));render(o,o.x,o.y);}}
 function dispose(o){if(!o||o.disposed)return;o.disposed=true;live.delete(o);o.entry.refs--;o.entry.last=performance.now();if(o.observer)o.observer.disconnect();o.canvas.width=1;o.canvas.height=1;trim();}
 global.UniversalMetal={prepare,render,setLight,dispose,version,debug:()=>{const e=Array.from(cache.values()).find(e=>e.refs&&e.geometry);if(!e)return null;const out={};for(const name of ['normal','surface']){const c=document.createElement('canvas');c.width=e.geometry.w;c.height=e.geometry.h;c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(e.geometry[name]),c.width,c.height),0,0);out[name]=c.toDataURL();}return out;},stats:()=>({active:live.size,geometryCache:cache.size,workerJobs:jobs.size,entries:Array.from(cache.values()).map(e=>({url:e.url,refs:e.refs,opaque:e.opaque,ms:e.geometry&&e.geometry.ms}))})};
})(window);
