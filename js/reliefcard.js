/* Approved whole-card artwork + registered relief normals.
 * Reference pose is unmodified artwork; light/pose changes add differential shading.
 * This is a relightable 2.5D card, not a claim of recovered 3D geometry. */
(function(global){
 'use strict';
 const root='assets/materials/approved-relief/';
 const recipes={};
 const live=new Set();let gpu=null,failed=false;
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
  const acquire=url=>{
   let e=textures.get(url);if(e){e.refs++;return e;}
   e={refs:1,texture:null};e.ready=new Promise((resolve,reject)=>{
    const im=new Image();im.onload=()=>{try{
     const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
     // Mipmaps stop etched hair/cloth lines aliasing when a full card is phone-sized.
     const upload=document.createElement('canvas');upload.width=1024;upload.height=1024;
     const painter=upload.getContext('2d');painter.imageSmoothingEnabled=true;painter.imageSmoothingQuality='high';painter.drawImage(im,0,0,1024,1024);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,upload);gl.generateMipmap(gl.TEXTURE_2D);
     upload.width=1;upload.height=1;e.texture=t;e.image=im;resolve(e);
    }catch(error){reject(error);}};im.onerror=()=>reject(Error('Failed approved relief texture'));im.src=url;
   });textures.set(url,e);return e;
  };
  const release=url=>{const e=textures.get(url);if(!e||--e.refs>0)return;textures.delete(url);e.ready.then(()=>gl.deleteTexture(e.texture),()=>{});};
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();failed=true;for(const o of live){o.canvas.hidden=true;o.host.dataset.reliefState='static';}});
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
  const portrait=host.querySelector('.card-portrait'),base=document.createElement('img');base.className='relief-base';base.alt='';base.setAttribute('aria-hidden','true');base.src=new URL(root+r.base,document.baseURI).href;
  const canvas=document.createElement('canvas');canvas.className='relief-relight';canvas.setAttribute('aria-hidden','true');canvas.hidden=true;
  portrait.append(base,canvas);host.classList.add('approved-relief');host.dataset.reliefState='loading';
  const obj={approved:true,host,p:portrait,base,canvas,ctx:canvas.getContext('2d'),finish,ready:false,disposed:false,x:.14,y:-.10,light:0};live.add(obj);
  if(failed){host.dataset.reliefState='static';return obj;}
  try{if(!gpu)gpu=init();}catch(e){failed=true;host.dataset.reliefState='static';return obj;}
  obj.urls=[r.base,r.normal].map(n=>new URL(root+n,document.baseURI).href);obj.entries=obj.urls.map(gpu.acquire);
  obj.readyPromise=Promise.all([...obj.entries.map(e=>e.ready),base.decode?.().catch(()=>{})]).then(()=>{if(obj.disposed)return;obj.ready=true;render(obj,obj.x,obj.y);host.dataset.reliefState='ready';}).catch(()=>{if(!obj.disposed)host.dataset.reliefState='static';});
  obj.width=portrait.clientWidth;obj.height=portrait.clientHeight;
  if(global.ResizeObserver){obj.observer=new ResizeObserver(entries=>{const box=entries[0].contentRect;obj.width=box.width;obj.height=box.height;obj.drawKey='';render(obj,obj.x,obj.y);});obj.observer.observe(portrait);}
  return obj;
 }
 function render(obj,x,y){
  if(!obj||obj.disposed)return;obj.x=x;obj.y=y;
  // Exact artwork at calibration, with no GPU resampling changing its fine grain.
  obj.canvas.hidden=Math.abs(x-.14)<.0001&&Math.abs(y+.10)<.0001&&Math.abs(obj.light)<.0001;
  if(!obj.ready||failed)return;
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
 function dispose(o){if(!o||o.disposed)return;o.disposed=true;live.delete(o);if(o.observer)o.observer.disconnect();if(o.urls)o.urls.forEach(gpu.release);o.canvas.width=1;o.canvas.height=1;}
 global.ReliefCard={prepare,render,dispose,setLight,can:host=>!!recipe(host),stats:()=>({instances:live.size,textures:gpu?gpu.textures.size:0,webgl:!!gpu&&!failed})};
})(window);
