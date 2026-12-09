/* Shared WebGL renderer: CC0 normal/roughness maps, metal Fresnel + GGX,
 * analytic fixed softbox environment. No baked moving highlight texture. */
(function(global){
 'use strict';
 let renderer=null,unavailable=false;
 const assets='assets/materials/pbr/';
 const vertex='attribute vec2 position;varying vec2 uv;void main(){uv=vec2(position.x*.5+.5,.5-position.y*.5);gl_Position=vec4(position,0.,1.);}';
 const fragment=`precision highp float;
 varying vec2 uv;
 uniform sampler2D art,foilNormal,foilRough,grainNormal,grainRough;
 uniform vec4 artRect;
 uniform vec2 sourceTexel,pose;
 uniform float gold;
 const float PI=3.14159265;
 float luminance(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
 vec4 portrait(vec2 p){vec2 q=(p-artRect.xy)/artRect.zw;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)return vec4(0.);return texture2D(art,q);}
 vec3 rotated(vec3 n){float a=pose.x*.43,b=pose.y*.4;float ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b);n=vec3(ca*n.x+sa*n.z,n.y,-sa*n.x+ca*n.z);return vec3(n.x,cb*n.y-sb*n.z,sb*n.y+cb*n.z);}
 float softbox(vec3 ray,vec3 centre,float w,float h,float rough){
  vec3 z=normalize(centre),x=normalize(cross(vec3(0.,1.,0.),z)),y=cross(z,x);
  float depth=dot(ray,z);vec2 p=vec2(dot(ray,x),dot(ray,y))/max(.08,depth);
  float blur=.018+rough*rough*.85;
  return (1.-smoothstep(w-blur,w+blur,abs(p.x)))*(1.-smoothstep(h-blur,h+blur,abs(p.y)))*smoothstep(0.,.15,depth);
 }
 vec3 environment(vec3 r,float rough){
  vec3 room=vec3(.055)+vec3(.28)*pow(.5+.5*sin(r.x*5.4+r.y*1.9-.4),2.);
  room+=vec3(.1)*max(0.,r.y);
  room+=vec3(.95,.93,.88)*softbox(r,vec3(-.65,.35,1.),.3,.95,rough);
  room+=vec3(1.05,1.08,1.14)*softbox(r,vec3(.9,-.1,.8),.13,.8,rough);
  room+=vec3(.45,.5,.6)*softbox(r,vec3(.05,1.,.7),.8,.16,rough);
  return room;
 }
 vec3 ggx(vec3 n,vec3 v,vec3 l,vec3 f0,float rough){
  vec3 h=normalize(v+l);float nl=max(dot(n,l),0.),nv=max(dot(n,v),.001),nh=max(dot(n,h),0.),vh=max(dot(v,h),0.);
  float a=rough*rough,a2=a*a,d=nh*nh*(a2-1.)+1.;
  float D=a2/(PI*d*d+.0001),k=(rough+1.)*(rough+1.)/8.;
  float G=nv/(nv*(1.-k)+k)*nl/(nl*(1.-k)+k);
  vec3 F=f0+(1.-f0)*pow(1.-vh,5.);
  return D*G*F/(4.*nv*max(nl,.001)) *nl;
 }
 vec3 tone(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
 void main(){
  vec4 printed=portrait(uv);float alpha=printed.a,lum=luminance(printed.rgb);
  vec2 gUV=fract(uv*vec2(1.1,1.47)),fUV=fract(uv*vec2(1.15,1.54));
  float leaf=(1.-smoothstep(.12,.65,length((uv-vec2(-.08,.91))*vec2(1.8,1.1))))
   +(1.-smoothstep(.03,.45,length((uv-vec2(1.04,-.03))*vec2(1.9,1.))));
  leaf=clamp(leaf,0.,1.)*mix(.48,.94,gold)*(1.-alpha*.94);
  vec3 ng=texture2D(grainNormal,gUV).rgb*2.-1.,nf=texture2D(foilNormal,fUV).rgb*2.-1.;
  ng.xy*=3.1;vec3 surface=mix(ng,nf,leaf);surface.xy*=mix(.85,1.0,leaf)*(1.-alpha*.72);surface.y=-surface.y;
  vec2 delta=sourceTexel*artRect.zw*1.5;
  float dx=luminance(portrait(uv+vec2(delta.x,0.)).rgb)-luminance(portrait(uv-vec2(delta.x,0.)).rgb);
  float dy=luminance(portrait(uv+vec2(0.,delta.y)).rgb)-luminance(portrait(uv-vec2(0.,delta.y)).rgb);
  surface.xy+=clamp(vec2(-dx,dy),-.17,.17)*alpha*.6;
  surface.xy+=vec2((uv.x-.5)*.46,(.5-uv.y)*.08);
  vec3 n=normalize(rotated(normalize(vec3(surface.xy,1.)))),v=normalize(vec3((.5-uv.x)*.18,(uv.y-.5)*.18,1.));
  float rough=mix(texture2D(grainRough,gUV).r,texture2D(foilRough,fUV).r,leaf);
  rough=clamp(mix(.16,.46,rough)-leaf*.055+alpha*.015,.12,.49);
  vec3 f0=mix(vec3(.93,.95,.98),vec3(1.,.66,.17),gold);
  float ink=mix(.76,.12+.97*pow(lum,.86),alpha);
  vec3 F=f0+(1.-f0)*pow(1.-max(dot(n,v),0.),5.);
  vec3 color=environment(reflect(-v,n),rough)*F*ink;
  color+=ggx(n,v,normalize(vec3(-.7,.6,1.)),f0,rough)*.48*ink;
  color+=f0*.065*ink;
  gl_FragColor=vec4(pow(tone(color*1.32),vec3(1./2.2)),1.);
 }`;
 function makeRenderer(){
  const c=document.createElement('canvas'),gl=c.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
  if(!gl)throw Error('WebGL unavailable');
  const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
  const vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment),program=gl.createProgram();
  gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
  gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
  const uniforms={};for(const name of ['art','foilNormal','foilRough','grainNormal','grainRough','artRect','sourceTexel','pose','gold'])uniforms[name]=gl.getUniformLocation(program,name);
  const textures=new Map();
  const acquire=url=>{
   let entry=textures.get(url);if(entry){entry.refs++;return entry;}
   entry={refs:1,texture:null};entry.ready=new Promise((resolve,reject)=>{
    const im=new Image();im.onload=()=>{try{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);entry.texture=t;entry.width=im.naturalWidth;entry.height=im.naturalHeight;resolve(entry);}catch(e){reject(e);}};
    im.onerror=()=>reject(Error('Texture load failed: '+url));im.src=url;
   });textures.set(url,entry);return entry;
  };
  const release=url=>{const e=textures.get(url);if(!e||--e.refs>0)return;textures.delete(url);e.ready.then(()=>{if(e.refs<=0)gl.deleteTexture(e.texture);},()=>{});};
  c.addEventListener('webglcontextlost',e=>{e.preventDefault();unavailable=true;document.querySelectorAll('.pbr-ready').forEach(e=>{e.classList.remove('pbr-ready');e.dataset.pbr='fallback';});});
  return {c,gl,uniforms,acquire,release,textures};
 }
 function prepare(obj){
  if(!obj.metal||unavailable)return;
  try{if(!renderer)renderer=makeRenderer();}catch(e){unavailable=true;obj.host.dataset.pbr='fallback';return;}
  const material=obj.finish==='gold'?'Metal048C':'Metal009';
  const urls=[new URL(obj.img.getAttribute('src'),document.baseURI).href,...['Foil002_1K-JPG_NormalGL.jpg','Foil002_1K-JPG_Roughness.jpg',material+'_1K-JPG_NormalGL.jpg',material+'_1K-JPG_Roughness.jpg'].map(n=>new URL(assets+n,document.baseURI).href)];
  const entries=urls.map(renderer.acquire),canvas=document.createElement('canvas');canvas.className='coat-pbr';canvas.setAttribute('aria-hidden','true');obj.layer.appendChild(canvas);
  const p={obj,urls,entries,canvas,ctx:canvas.getContext('2d',{alpha:false}),ready:false,disposed:false,x:.14,y:-.10};obj.pbr=p;obj.host.dataset.pbr='loading';
  Promise.all(entries.map(e=>e.ready)).then(()=>{if(p.disposed)return;p.ready=true;render(obj,p.x,p.y);obj.host.classList.add('pbr-ready');obj.host.dataset.pbr='ready';}).catch(()=>{if(!p.disposed)obj.host.dataset.pbr='fallback';});
 }
 function render(obj,x,y){
  const p=obj.pbr;if(!p||p.disposed)return;p.x=x;p.y=y;if(!p.ready||unavailable)return;
  const {c,gl,uniforms:u}=renderer,w=obj.p.clientWidth,h=obj.p.clientHeight;if(!w||!h)return;
  const scale=Math.min(global.devicePixelRatio||1,1.6),width=Math.min(600,Math.round(w*scale)),height=Math.round(width*h/w);
  if(c.width!==width||c.height!==height){c.width=width;c.height=height;gl.viewport(0,0,width,height);}
  if(p.canvas.width!==width||p.canvas.height!==height){p.canvas.width=width;p.canvas.height=height;}
  const im=p.entries[0],bw=obj.img.offsetWidth,bh=obj.img.offsetHeight,fit=Math.min(bw/im.width,bh/im.height),iw=im.width*fit,ih=im.height*fit;
  gl.uniform4f(u.artRect,(obj.img.offsetLeft+(bw-iw)/2)/w,(obj.img.offsetTop+(bh-ih)/2)/h,iw/w,ih/h);
  gl.uniform2f(u.sourceTexel,1/im.width,1/im.height);gl.uniform2f(u.pose,x,y);gl.uniform1f(u.gold,obj.finish==='gold'?1:0);
  p.entries.forEach((e,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,e.texture);gl.uniform1i(u[['art','foilNormal','foilRough','grainNormal','grainRough'][i]],i);});
  gl.drawArrays(gl.TRIANGLES,0,6);p.ctx.drawImage(c,0,0);
 }
 function dispose(obj){const p=obj.pbr;if(!p||p.disposed)return;p.disposed=true;p.urls.forEach(renderer.release);p.canvas.width=1;p.canvas.height=1;}
 global.MetalPBR={prepare,render,dispose,stats:()=>({available:!!renderer&&!unavailable,textures:renderer?renderer.textures.size:0})};
})(window);
