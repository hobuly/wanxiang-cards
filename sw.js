/* Offline app shell, lazy image caching and resumable full download. */
'use strict';
const BUILD = '077e4064f565d9';
const SHELL = 'wanxiang-shell-' + BUILD;
const MEDIA = 'wanxiang-media-v1';
const ROOT = self.registration.scope;
let listPromise, downloading = false, cancelled = false;
const list = () => listPromise || (listPromise = fetch(new URL('offline-assets.json', ROOT), {cache:'no-store'}).then(r => {if(!r.ok)throw Error('资源目录加载失败');return r.json()}));
const absolute = p => new URL(p, ROOT).href;
const key = item => {const u=new URL(item.path,ROOT);u.searchParams.set('__rev',item.hash);return u.href};
const fetchItem = async (item,reload=false) => {
  let r;
  for(let attempt=0;attempt<3;attempt++){
    try{r=await fetch(absolute(item.path),{cache:item.shell?'no-cache':reload||attempt?'reload':'default'});if(r.status>=500)throw Error('资源暂时无法下载');break}
    catch(error){if(attempt===2)throw error;await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)))}
  }
  if(!r.ok || r.type==='opaque')throw Error('资源下载失败');
  return r;
};
const verifyResponse = async (item,r) => {
  const digest=await crypto.subtle.digest('SHA-256',await r.clone().arrayBuffer());
  const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if(hex!==item.hash)throw Error('资源版本已变化，请刷新后继续');
  return r;
};
const verified = async item => verifyResponse(item,await fetchItem(item));
const inflight=new Map();
// Stream the network body to the browser immediately; verify/store a clone in
// the background. Concurrent DOM/base/texture requests share one transfer.
function beginMedia(item,reload=false){
  if(inflight.has(item.path))return inflight.get(item.path);
  const entry={response:fetchItem(item,reload)};
  entry.stored=entry.response.then(async response=>{
    await verifyResponse(item,response);
    const cache=await caches.open(MEDIA);await cache.put(key(item),response.clone());
  }).catch(()=>{}).finally(()=>inflight.delete(item.path));
  inflight.set(item.path,entry);return entry;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const catalog=await list(),cache=await caches.open(SHELL);
  const previous=[];
  for(const name of await caches.keys())if(name.startsWith('wanxiang-shell-')&&name!==SHELL){
    const old=await caches.open(name),r=await old.match(absolute('offline-assets.json'));
    if(r){const c=await r.json();previous.push({cache:old,items:new Map(c.items.map(i=>[i.path,i.hash]))})}
  }
  await cache.put(absolute('offline-assets.json'),new Response(JSON.stringify(catalog),{headers:{'Content-Type':'application/json'}}));
  const items=catalog.items.filter(i=>i.shell);
  // A failed installation leaves the previous working version active.
  let cursor=0;
  const worker=async()=>{while(cursor<items.length){
    const item=items[cursor++];let response;
    for(const old of previous)if(old.items.get(item.path)===item.hash){response=await old.cache.match(absolute(item.path));if(response)break}
    await cache.put(absolute(item.path),response||await verified(item));
  }};
  await Promise.all([worker(),worker(),worker(),worker()]);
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
  let finishBackground;
  // Register lifetime work while dispatching, before any asynchronous lookup.
  event.waitUntil(new Promise(resolve=>{finishBackground=resolve}));
  event.respondWith((async()=>{
    try{
    const shell=await caches.open(SHELL);
    if(event.request.mode==='navigate'){
      const r=await shell.match(absolute('index.html'));return r||fetch(event.request);
    }
    const reload=url.searchParams.has('__retry');url.search='';url.hash='';
    const item=(await index()).get(url.href);
    if(item?.shell)return await shell.match(absolute(item.path))||fetch(event.request);
    if(url.href===absolute('offline-assets.json'))return await shell.match(url.href)||fetch(event.request);
    if(!item)return fetch(event.request);
    const cache=await caches.open(MEDIA),cached=await cache.match(key(item));if(cached)return cached;
    try{
      const entry=beginMedia(item,reload),response=await entry.response;
      const done=finishBackground;finishBackground=null;
      entry.stored.finally(done);
      return response.clone();
    }catch(_){return new Response('',{status:503,statusText:'Resource not downloaded'})}
    }finally{finishBackground?.()}
  })());
});
async function status(){
  const c=await catalog(),cache=await caches.open(MEDIA),keys=new Set((await cache.keys()).map(r=>r.url));
  let done=0,bytes=0;
  for(const item of c.items){if(item.shell||keys.has(key(item))){done++;bytes+=item.bytes}}
  return {type:'STATUS',build:BUILD,done,total:c.items.length,bytes,totalBytes:c.totalBytes,complete:done===c.items.length,downloading};
}
async function send(port,message){try{port.postMessage(message)}catch(_){}}
const updateProbes=new Map();
async function activateWhenSafe(){
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const relevant=clients.filter(c=>c.url.startsWith(ROOT));
  const request=String(Date.now())+'-'+Math.random();
  const ready=await Promise.all(relevant.map(client=>new Promise(resolve=>{
    const key=request+':'+client.id;
    const timer=setTimeout(()=>{updateProbes.delete(key);resolve(false)},2500);
    updateProbes.set(key,value=>{clearTimeout(timer);updateProbes.delete(key);resolve(value)});
    client.postMessage({type:'UPDATE_PROBE',request});
  })));
  if(ready.every(Boolean))await self.skipWaiting();
  else for(const client of relevant)client.postMessage({type:'UPDATE_BLOCKED'});
}
self.addEventListener('message',event=>{
  const port=event.ports[0],type=event.data?.type;
  if(type==='ACTIVATE'){self.skipWaiting();return}
  if(type==='UPDATE_READY'){updateProbes.get(event.data.request+':'+event.source?.id)?.(event.data.safe===true);return}
  if(type==='ACTIVATE_SAFE'){event.waitUntil(activateWhenSafe());return}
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
        const cached=await cache.match(key(item));
        if(!cached){const response=await verified(item);await cache.put(key(item),response)}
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
