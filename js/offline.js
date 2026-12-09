(() => {
 'use strict';
 let registration,registrationError='',updateReady=false,requestInFlight=false;
 let controlledAtStart=!!navigator.serviceWorker?.controller;
 const $=s=>document.querySelector(s),fmt=n=>(n/1048576).toFixed(n>104857600?0:1)+' MB';
 const button=document.createElement('button');button.type='button';button.className='btn ghost small';button.id='offlineSettingsBtn';button.textContent='离线下载';
 // Reuse the established settings dialog without changing the home screen.
 const observer=new MutationObserver(()=>{
   const row=$('#dialogContent #releaseNotesBtn')?.parentElement;
   if(row&&!$('#offlineSettingsBtn'))row.append(button);
 });observer.observe($('#dialogContent'),{childList:true,subtree:true});
 function message(type,onMessage){
   if(!navigator.serviceWorker?.controller)return false;
   const channel=new MessageChannel();channel.port1.onmessage=e=>onMessage(e.data);
   navigator.serviceWorker.controller.postMessage({type},[channel.port2]);return true;
 }
 function paint(s){
   const text=$('#offlineStatus'),progress=$('#offlineProgress');if(!text)return;
   text.textContent=s.complete?'全部资源已下载，可以断网游玩。':(s.downloading?'下载中：':'已缓存：')+fmt(s.bytes)+' / '+fmt(s.totalBytes)+'（'+s.done+'/'+s.total+'）';
   progress.max=s.totalBytes||1;progress.value=s.bytes;
   $('#offlineStart').disabled=!!s.complete||requestInFlight;
 }
 async function refresh(){
   if(!message('STATUS',s=>s.type==='STATUS'?paint(s):setStatus(s.message)))setStatus(registrationError||'正在准备离线功能，请稍后再试。');
 }
 function setStatus(s){if($('#offlineStatus'))$('#offlineStatus').textContent=s}
 function open(){
   $('#dialogTitle').textContent='离线下载';
   $('#dialogContent').innerHTML='<div class="stack"><p>平时打开网址即可玩。下载全部资源后，断网也能打开和抽卡。</p><p id="offlineStatus" role="status">正在读取…</p><progress id="offlineProgress" style="width:100%" value="0" max="1"></progress><div class="btn-row"><button type="button" class="btn primary" id="offlineStart">下载全部资源</button><button type="button" class="btn ghost" id="offlinePause">暂停</button></div><p class="mini-note">建议在 Wi-Fi 下下载。暂停或关闭后，可继续下载。存档保存在当前浏览器；清理网站数据前请先导出存档。</p><p class="mini-note">可通过浏览器菜单“添加到主屏幕”方便再次打开。</p><button type="button" class="btn ghost" id="offlineUpdate" hidden>更新到新版本</button></div>';
   $('#offlineUpdate').hidden=!updateReady;
   $('#offlineUpdate').addEventListener('click',()=>{if(window.Core?.save.pending){setStatus('请先完成当前开包，再更新。');return}registration?.waiting?.postMessage({type:'ACTIVATE'})});
   $('#offlinePause').addEventListener('click',()=>{message('CANCEL',()=>{});setStatus('正在暂停，已下载内容会保留。')});
   $('#offlineStart').addEventListener('click',async()=>{
     try{await navigator.storage?.persist?.()}catch(_){}
     requestInFlight=true;$('#offlineStart').disabled=true;
     if(!message('DOWNLOAD',s=>{
       if(s.type==='PROGRESS')paint({...s,downloading:true});
       if(['DONE','PAUSED','ERROR'].includes(s.type)){
         requestInFlight=false;
         if(s.type==='ERROR'){setStatus(s.message);if($('#offlineStart'))$('#offlineStart').disabled=false}
         else{paint(s);if(s.type==='PAUSED')setStatus('已暂停，已下载内容会保留。')}
       }
     })){requestInFlight=false;setStatus('离线功能尚未就绪，请稍后重试。');$('#offlineStart').disabled=false}
   });refresh();
 }
 button.addEventListener('click',open);
 if(!('serviceWorker' in navigator)||!window.isSecureContext){registrationError='离线功能需要通过 HTTPS 网址打开。';return}
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
   if(controlledAtStart){location.reload();return}
   controlledAtStart=true;refresh();
 });
 navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(reg=>{
   registration=reg;
   const notify=()=>{if(!reg.waiting)return;updateReady=true;button.textContent='离线下载 · 有更新';if($('#offlineUpdate'))$('#offlineUpdate').hidden=false};
   notify();reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',notify));
   navigator.serviceWorker.ready.then(()=>refresh());
 }).catch(()=>{registrationError='离线准备失败，请联网后重试。';setStatus(registrationError)});
 window.addEventListener('online',()=>{if($('#offlineStatus'))refresh()});
})();
