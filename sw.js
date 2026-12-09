/* Offline app shell, lazy image caching and resumable full download. */
'use strict';
const BUILD = '8f7bedccdc441f';
const SHELL = 'wanxiang-shell-' + BUILD;
const MEDIA = 'wanxiang-media-v1';
const ROOT = self.registration.scope;
let listPromise, downloading = false, cancelled = false;
const list = () => listPromise || (listPromise = fetch(new URL('offline-assets.json', ROOT), {cache:'no-store'}).then(r => {if(!r.ok)throw Error('资源目录加载失败');return r.json()}));
const absolute = p => new URL(p, ROOT).href;
const key = item => {const u=new URL(item.path,ROOT);u.searchParams.set('__rev',item.hash);return u.href};
const verified = async item => {
  let r;
  for(let attempt=0;attempt<3;attempt++){
    try{r=await fetch(absolute(item.path),{cache:'no-store'});if(r.status>=500)throw Error('资源暂时无法下载');break}
    catch(error){if(attempt===2)throw error;await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)))}
  }
  if(!r.ok || r.type==='opaque')throw Error('资源下载失败');
  const digest=await crypto.subtle.digest('SHA-256',await r.clone().arrayBuffer());
  const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if(hex!==item.hash)throw Error('资源版本已变化，请刷新后继续');
  return r;
};
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const catalog=await list(),cache=await caches.open(SHELL);
  await cache.put(absolute('offline-assets.json'),new Response(JSON.stringify(catalog),{headers:{'Content-Type':'application/json'}}));
  const items=catalog.items.filter(i=>i.shell);
  // A failed installation leaves the previous working version active.
  for(const item of items)await cache.put(absolute(item.path),await verified(item));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  for(const name of await caches.keys())if(name.startsWith('wanxiang-shell-')&&name!==SHELL)await caches.delete(name);
  // Keep downloaded media across updates; revisions prevent stale artwork.
})()));
async function catalog(){
  const shell=await caches.open(SHELL),r=await shell.match(absolute('offline-assets.json'));
  return r ? r.json() : list();
}
let indexPromise;
const index=()=>indexPromise||(indexPromise=catalog().then(c=>new Map(c.items.map(i=>[absolute(i.path),i]))));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);if(url.origin!==self.location.origin||!url.href.startsWith(ROOT))return;
  event.respondWith((async()=>{
    const shell=await caches.open(SHELL);
    if(event.request.mode==='navigate'){
      const r=await shell.match(absolute('index.html'));return r||fetch(event.request);
    }
    url.search='';url.hash='';
    const item=(await index()).get(url.href);
    if(item?.shell)return await shell.match(absolute(item.path))||fetch(event.request);
    if(url.href===absolute('offline-assets.json'))return await shell.match(url.href)||fetch(event.request);
    if(!item)return fetch(event.request);
    const cache=await caches.open(MEDIA),cached=await cache.match(key(item));if(cached)return cached;
    try{
      const response=await verified(item);
      try{await cache.put(key(item),response.clone())}catch(_){} // Storage full must not break online play.
      return response;
    }catch(_){return new Response('',{status:503,statusText:'Resource not downloaded'})}
  })());
});
async function status(){
  const c=await catalog(),cache=await caches.open(MEDIA),keys=new Set((await cache.keys()).map(r=>r.url));
  let done=0,bytes=0;
  for(const item of c.items){if(item.shell||keys.has(key(item))){done++;bytes+=item.bytes}}
  return {type:'STATUS',build:BUILD,done,total:c.items.length,bytes,totalBytes:c.totalBytes,complete:done===c.items.length,downloading};
}
async function send(port,message){try{port.postMessage(message)}catch(_){}}
self.addEventListener('message',event=>{
  const port=event.ports[0],type=event.data?.type;
  if(type==='ACTIVATE'){self.skipWaiting();return}
  if(type==='CANCEL'){cancelled=true;return}
  if(type==='STATUS'){event.waitUntil(status().then(s=>send(port,s)).catch(()=>send(port,{type:'ERROR',message:'无法读取离线状态'})));return}
  if(type!=='DOWNLOAD'||!port)return;
  event.waitUntil((async()=>{
    if(downloading){await send(port,{type:'ERROR',message:'资源正在下载，请稍后查看进度'});return}
    downloading=true;cancelled=false;
    try{
      const c=await catalog(),cache=await caches.open(MEDIA),keys=new Set((await cache.keys()).map(r=>r.url));
      const queue=c.items.filter(i=>!i.shell&&!keys.has(key(i)));let current=0;
      let s=await status(),done=s.done,bytes=s.bytes;
      await send(port,{...s,type:'PROGRESS'});
      const worker=async()=>{while(!cancelled&&current<queue.length){
        const item=queue[current++];
        const response=await verified(item);await cache.put(key(item),response);
        done++;bytes+=item.bytes;
        await send(port,{type:'PROGRESS',done,total:c.items.length,bytes,totalBytes:c.totalBytes});
      }};
      const settled=await Promise.allSettled([worker(),worker(),worker()]);
      const failure=settled.find(r=>r.status==='rejected');if(failure)throw failure.reason;
      await send(port,{...await status(),type:cancelled?'PAUSED':'DONE'});
    }catch(error){await send(port,{type:'ERROR',message:error.name==='QuotaExceededError'?'设备空间不足，已下载内容会保留':navigator.onLine===false?'网络已断开，联网后可继续下载':error instanceof TypeError?'网络连接中断，稍后可继续下载':error.message||'下载暂停，稍后可继续'});
    }finally{downloading=false}
  })());
});
