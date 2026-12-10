(() => {
 'use strict';
 let registration,registrationError='',updateReady=false,requestInFlight=false;
 let applying=false,queued=false,reloadQueued=false,dismissed=false,lastCheck=0;
 let controlledAtStart=!!navigator.serviceWorker?.controller;
 const $=s=>document.querySelector(s),fmt=n=>(n/1048576).toFixed(n>104857600?0:1)+' MB';
 const button=document.createElement('button');button.type='button';button.className='btn ghost small';button.id='offlineSettingsBtn';button.textContent='离线下载';
 const banner=document.createElement('aside');banner.id='webUpdateBanner';banner.hidden=true;banner.setAttribute('aria-label','版本更新');
 banner.style.cssText='position:fixed;left:12px;right:12px;bottom:calc(86px + env(safe-area-inset-bottom));z-index:10000;background:#fff;color:#443058;border:1px solid #d9cbf2;border-radius:16px;padding:14px;box-shadow:0 8px 32px #23103926;max-width:440px;margin:auto;font-size:14px';
 banner.innerHTML='<p id="webUpdateText" style="margin:0 0 10px" role="status">更新已就绪，收藏和进度会保留。</p><div class="btn-row"><button type="button" class="btn primary small" id="webUpdateApply">立即更新</button><button type="button" class="btn ghost small" id="webUpdateLater">稍后</button></div>';
 document.body.append(banner);
 const busy=()=>window.__appNav?.isBusy?.()??(!!window.Core?.save.pending||!!document.querySelector('#resultView.revealing'));
 function updateText(text){$('#webUpdateText').textContent=text;if($('#offlineStatus'))setStatus(text)}
 function applyUpdate(){
   if(!registration?.waiting){checkUpdate(true);return}
   dismissed=false;banner.hidden=false;queued=true;
   if(busy()){updateText('这一包结束后会自动更新，进度会保留。');return}
   if(applying)return;applying=true;updateText('正在切换到新版本…');
   registration.waiting.postMessage({type:'ACTIVATE_SAFE'});
 }
 $('#webUpdateApply').addEventListener('click',applyUpdate);
 $('#webUpdateLater').addEventListener('click',()=>{dismissed=true;queued=false;banner.hidden=true});
 function notifyUpdate(){
   if(!registration?.waiting)return;
   updateReady=true;button.textContent='离线下载 · 有更新';
   if($('#offlineUpdate'))$('#offlineUpdate').hidden=false;
   if(!dismissed)banner.hidden=false;
 }
 async function checkUpdate(force=false){
   if(!registration||!navigator.onLine||(!force&&Date.now()-lastCheck<60000))return;
   lastCheck=Date.now();try{await registration.update();notifyUpdate();if(force&&!updateReady)setStatus(registration.installing?'新版正在后台准备…':'已是最新版本。')}catch(_){if(force)setStatus('暂时无法检查更新，联网后会重试。')}
 }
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
   $('#dialogContent').innerHTML='<div class="stack"><p>平时打开网址即可玩。下载全部资源后，断网也能打开和抽卡。</p><p id="offlineStatus" role="status">正在读取…</p><progress id="offlineProgress" style="width:100%" value="0" max="1"></progress><div class="btn-row"><button type="button" class="btn primary" id="offlineStart">下载全部资源</button><button type="button" class="btn ghost" id="offlinePause">暂停</button></div><p class="mini-note">建议在 Wi-Fi 下下载。暂停或关闭后，可继续下载。存档保存在当前浏览器；清理网站数据前请先导出存档。</p><p class="mini-note">联网时会自动检查更新，只下载变更内容。可通过浏览器菜单“添加到主屏幕”方便再次打开。</p><div class="btn-row"><button type="button" class="btn ghost" id="offlineCheck">检查更新</button><button type="button" class="btn primary" id="offlineUpdate" hidden>更新到新版本</button></div></div>';
   $('#offlineUpdate').hidden=!updateReady;
   $('#offlineUpdate').addEventListener('click',applyUpdate);
   $('#offlineCheck').addEventListener('click',()=>checkUpdate(true));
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
   if(controlledAtStart){if(busy()){reloadQueued=true;updateText('新版已就绪，当前开包结束后切换。');return}location.reload();return}
   controlledAtStart=true;refresh();
 });
 navigator.serviceWorker.addEventListener('message',event=>{
   if(event.data?.type==='UPDATE_PROBE')event.source?.postMessage({type:'UPDATE_READY',request:event.data.request,safe:!busy()});
   if(event.data?.type==='UPDATE_BLOCKED'){applying=false;updateText('请先结束其他页面的开包，完成后会继续更新。')}
 });
 navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(reg=>{
   registration=reg;
   notifyUpdate();reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',()=>setTimeout(notifyUpdate,0)));
   navigator.serviceWorker.ready.then(()=>refresh());
   checkUpdate();
 }).catch(()=>{registrationError='离线准备失败，请联网后重试。';setStatus(registrationError)});
 window.addEventListener('online',()=>{if($('#offlineStatus'))refresh();checkUpdate(true)});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdate()});
 setInterval(()=>{if(!document.hidden)checkUpdate()},5*60*1000);
 setInterval(()=>{if(reloadQueued&&!busy()){location.reload();return}if(queued&&!busy()&&!applying)applyUpdate()},1500);
})();
