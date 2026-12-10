/* 界面：开包演出、结果、图鉴、成就、市场、礼物、设置 */
(() => {
'use strict';
const C = window.Core, FX = window.FX, G = window.GLFX, M = window.Motion, D = C.DATA;
const TIERS = C.TIERS, CHARS = C.CHARS, GAMES = C.GAMES;
const IMG = 'assets/portraits/';
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const sleep = ms => M.wait(ms);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const serial = c => String(CHARS.indexOf(c) + 1).padStart(4, '0');
const owned = id => C.save.own[id];
const isFav = id => C.save.fav.includes(id);
const imgOf = (c, form) => {
  const e = c.fm[Math.min(form, c.fm.length - 1)] || c.fm[0];
  return e ? IMG + e[1] : '';
};
const imgOfSkin = (c, i) => {
  const e = (c.sk || [])[i];
  return e ? IMG + e[1] : '';
};
const fmt = ms => {
  const s = Math.ceil(ms / 1000);
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};
const SHELF_TIER = { normal: 1, blue: 2, purple: 3, gold: 4 };
/* 档位身份 = 卡包自身的档次（Ⅰ 基础 → Ⅴ 主角）：决定外观材质与概率曲线，
   不代表能开到的品质。游戏包按 4（SSR 级外观：金色 art-deco 框 + 满装饰）。 */
const kindTier = kd => kd.tier || 1;
/* 卡包自身的品质标记：罗马数字 + 该档色。挂在包后面而不是包面上，
   免得和卡面的「稀有度」混成两套含义 —— 这里是「包品质」，卡面是「卡品质」。 */
const packGrade = kd => '<i class="pack-grade r' + kindTier(kd) + '" title="' + esc(kd.name) + ' 品质">' + ROMAN[kindTier(kd)] + '</i>';
const ROMAN = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
const ico = n => '<svg class="ico"><use href="#i-' + n + '"/></svg>';

const state = {
  tab: 'home',
  busy: false,
  results: [],
  focus: null,
  /* onlyOwned 默认开：图鉴默认只显示已解锁（已获得）的角色，
     未获得的那些属于「剧透」，默认不该占版面 */
  binder: { mode: 'cards', q: '', game: -1, sort: 'rare_desc', tier: -1, page: 0, open: {}, onlyOwned: true },
};

/* ---------- 通用 ---------- */
let toastTimer = 0;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}
let inspectCleanup = null, dialogAfterClose = null;
function clearInspection() {
  if (inspectCleanup) { inspectCleanup(); inspectCleanup = null; }
  $('#dialog').classList.remove('material-inspection');
}
function openDialog(title, html, onMount) {
  dialogAfterClose = null;
  clearInspection();
  $('#dialogTitle').textContent = title;
  $('#dialogContent').innerHTML = html;
  $('#dialog').hidden = false;
  if (onMount) onMount($('#dialogContent'));
}
function closeDialog() {
  const next = dialogAfterClose;dialogAfterClose = null;
  clearInspection();
  $('#dialog').hidden = true;
  $('#dialogContent').innerHTML = '';
  if (next) queueMicrotask(next);
}
/* 外部壳（Android WebView）用的导航钩子：手机返回键依次「关弹窗 → 回主页 → 退出应用」 */
window.__appNav = {
  show: show,
  ownedGold: openOwnedGold,
  isBusy: () => state.busy || packState.opening || !!packState.grip || !!C.save.pending || $('#resultView').classList.contains('revealing'),
  back: function () {
    const d = $('#dialog');
    if (d && !d.hidden) { closeDialog(); return true; }
    if (state.tab !== 'home') { show('home'); return true; }
    return false;
  }
};
function toggleFav(id) {
  const i = C.save.fav.indexOf(id);
  if (i >= 0) C.save.fav.splice(i, 1);
  else C.save.fav.push(id);
  C.persist();
}

const VIEWS = { home: '#homeView', result: '#resultView', binder: '#binderView', trophy: '#trophyView', market: '#marketView', gift: '#giftView' };
function show(name) {
  if (revealActive && name !== 'result') return;
  if (state.tab === 'result' && name !== 'result') endReveal();
  state.tab = name;
  for (const [k, sel] of Object.entries(VIEWS)) $(sel).hidden = k !== name;
  if (window.PACK3D && PACK3D.ok()) {
    PACK3D.show(name === 'home' || name === 'result');
    if (name === 'home') syncPack(false);
  }
  const dockTab = name === 'result' ? 'home' : name;
  $$('#dock button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === dockTab ? 'page' : 'false'));
  if (name === 'home') renderHome();
  else if (name === 'binder') renderBinder();
  else if (name === 'trophy') renderTrophy();
  else if (name === 'market') renderMarket();
  else if (name === 'gift') renderGift();
  refreshBadge();
  window.scrollTo(0, 0);
}
function refreshBadge() {
  const n = C.marketFreeCount();
  const badge = $('#marketBadge');
  badge.hidden = !n;
  badge.textContent = n;
  const a = C.unclaimedTrophies();
  const tb = $('#trophyBadge');
  if (tb) { tb.hidden = !a; tb.textContent = a; }
}

/* ---------- 雷达与卡片 ---------- */
function radar(d, color) {
  if (!d.every(Number.isFinite)) {
    return '<div class="metric-rows" role="group" aria-label="资料热度指标">'
      + d.map((value, i) => '<div class="metric-row"><span>' + esc(D.dims[i].n) + '</span>'
        + (Number.isFinite(value)
          ? '<span class="metric-track"><i style="width:' + Math.max(0, Math.min(100, value)) + '%"></i></span><b>' + value + '</b>'
          : '<span class="metric-missing">来源资料不足，暂不可得</span><b>—</b>') + '</div>').join('')
      + '</div>';
  }
  const n = 6, cx = 145, cy = 106, R = 70;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const poly = r => Array.from({ length: n }, (_, i) => pt(i, r).map(v => v.toFixed(1)).join(',')).join(' ');
  let s = '<svg class="radar" viewBox="0 0 290 212" role="img" aria-label="资料热度雷达">';
  for (const k of [1, 0.66, 0.33]) s += '<polygon class="radar-grid" points="' + poly(R * k) + '"/>';
  for (let i = 0; i < n; i++) {
    const [x, y] = pt(i, R);
    s += '<line class="radar-axis" x1="' + cx + '" y1="' + cy + '" x2="' + x.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>';
  }
  const data = d.map((v, i) => pt(i, R * (0.1 + 0.9 * v / 100)).map(x => x.toFixed(1)).join(',')).join(' ');
  s += '<polygon points="' + data + '" fill="' + color + '38" stroke="' + color + '" stroke-width="2" stroke-linejoin="round"/>';
  for (let i = 0; i < n; i++) {
    const [x, y] = pt(i, R + 17);
    const anchor = Math.abs(x - cx) < 6 ? 'middle' : (x > cx ? 'start' : 'end');
    s += '<text class="radar-label" x="' + x.toFixed(1) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="' + anchor + '">' + D.dims[i].n + '</text>';
    s += '<text class="radar-value" x="' + x.toFixed(1) + '" y="' + (y + 15).toFixed(1) + '" text-anchor="' + anchor + '">' + d[i] + '</text>';
  }
  return s + '</svg>';
}

/* 特殊卡卡面：SVG 重建轮廓，纸面与描边引用同一条 path。
   立绘放进 [data-art] 组，相对卡框做视差运动（各材质强度不同）。
   材质层 [data-finish-layer] 与粒子层 [data-parts] 由 special.js 按时钟渲染。 */
function nameParts(c) {
  const m = /^\s*[【\[]([^】\]]+)[】\]]\s*(.+)$/.exec(c.n);
  return m ? {name:m[2].trim(),edition:m[1].trim()} : {name:c.n,edition:''};
}

const SCENE_CHOICES={
 naval:[['harbor-dawn','晴昼'],['harbor-dusk','暮光'],['harbor-night','星夜']],
 general:[['city','琉光都市'],['astral','星穹回廊'],['garden','晴空花庭']],
};
const SCENE_DEFAULTS={arknights:'city',pgr:'city',gf:'city',gf2:'city',nikke:'city',bh3:'city',zzz:'city',bluearchive:'garden',umamusume:'garden',worldflipper:'garden',genshin:'garden',hsr:'astral',fgo:'astral',wuwa:'astral',hg2:'astral',hjzx:'city',klbq:'city'};
function scenePreferences(){
 try{const p=JSON.parse(localStorage.getItem('wanxiang-view-scenes-v1')||'{}');return p&&typeof p==='object'&&!Array.isArray(p)?p:{}}catch(e){return {}}
}
const LAYOUT_CHOICES=[['original','金属浮雕']];
function layoutPreferences(){
 try{const p=JSON.parse(localStorage.getItem('wanxiang-view-layouts-v1')||'{}');return p&&typeof p==='object'&&!Array.isArray(p)?p:{}}catch(e){return {}}
}
function layoutOf(c,finish){
 const pref=layoutPreferences()[c.id];if(LAYOUT_CHOICES.some(v=>v[0]===pref))return pref;
 if(['gold','relief'].includes(SpecialFinish.resolve(finish)))return 'original';
 return 'original';
}
function sceneChoices(c,inset){
 if(GAMES[c.g].id==='fgo')return [];
 if(['blhx'].includes(GAMES[c.g].id))return SCENE_CHOICES.naval;
 return inset?[]:SCENE_CHOICES.general;
}
function sceneOf(c,inset){
 const choices=sceneChoices(c,inset);if(!choices.length)return '';
 const prefs=scenePreferences();
 const id=GAMES[c.g].id,chosen=prefs[id];
 return choices.some(v=>v[0]===chosen)?chosen:id==='blhx'?'harbor-dusk':SCENE_DEFAULTS[id]||'astral';
}
function specialFace(c,form,skin,finish,opts){
 if(!(C.save.sp[c.id]?.gold>0)||!C.GOLD_CARDS[c.id])return cardFace(c,form,skin,opts);
 const o=Object.assign({},opts,{sample:true,goldBase:true}),f=0;skin=-1;
 finish=SpecialFinish.resolve(finish)||'gold';
 const useSkin=skin!=null&&skin>=0&&(c.sk||[])[skin];
 const src=useSkin?imgOfSkin(c,skin):imgOf(c,f),rel=src.slice(IMG.length);
 if(['gold','relief'].includes(finish)||(o.layout||layoutOf(c,finish))==='original'){
  const fin=SpecialFinish.FINISHES[finish]||SpecialFinish.FINISHES.gold;
  return cardFace(c,f,skin,o).replace('<article ','<article data-layout="original" data-source="'+esc(src)+'" data-finish="'+esc(finish)+'" ').replace('class="card ','class="special-card material-card card ').replace('<div class="card-scrim">','<span class="material-badge">'+esc(fin.name)+'</span><div class="card-scrim">');
 }
 const p=(window.CardProfiles||{})[rel]||[1,1,0,0,600,800],inset=!!p[0];
 const game=GAMES[c.g],fgo=game.id==='fgo',uid='cg'+(++specialFace.serial);
 const layout=o.layout||layoutOf(c,finish),graphic=layout!=='gallery';
 const palettes=[['#f3ff70','#744fff','#222052','#fff8e8'],['#ffb393','#1757d8','#122649','#fff8e9'],['#8aece0','#ff64a0','#173d45','#fff7ee'],['#c7b6ff','#f75a7e','#29224e','#fff9ee']];
 const palette=palettes[Array.from(c.id).reduce((a,ch)=>(a*31+ch.codePointAt(0))>>>0,0)%palettes.length];
 const fin=SpecialFinish.FINISHES[finish]||SpecialFinish.FINISHES.pearl;
 const parts=nameParts(c),edition=useSkin?c.sk[skin][0]:parts.edition;
 const sub=edition||[c.ne,c.nj].find(v=>v&&v!==parts.name)||game.name;
 const scene=sceneOf(c,inset),family=fgo?'fgo':inset?'inset':['blhx'].includes(game.id)?'naval':'scene';
 const treatments={gold:'gold-engraving',prism:'prism-corners',laser:'foil-ribbon',relief:'porcelain-relief',seal:'seal-emblems',gloss:'',pearl:'opal-petals',lentic:'prism-corners'};
 const overlay=fgo?'fgo-regalia':treatments[finish]||'';
 const choices=sceneChoices(c,inset),sceneAlt=scene&&finish==='lentic'?choices[(choices.findIndex(v=>v[0]===scene)+1)%choices.length][0]:'';
 const frameUrl=new URL('assets/scenes/'+(overlay||'foil-ribbon')+'.png',location.href).href;
 const art='<svg class="collector-art-svg" viewBox="'+p.slice(2).join(' ')+'" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g data-art><image href="'+esc(src)+'" x="0" y="0" width="600" height="800" preserveAspectRatio="xMidYMid meet"/></g></svg>';
 const stars=Number((String(c.rr).match(/[1-5]/)||[])[0]||0);
 const english=String(c.ne||c.nj||game.short||game.name).toUpperCase();
 return '<article class="card r'+c.r+' special-card collector-card gallery-card'+(graphic?' graphic-card':'')+(o.cls?' '+o.cls:'')+'" data-layout="'+layout+'" data-finish="'+esc(finish)+'" data-design="'+family+'" data-art-route="'+(inset?'inset':'cutout')+'" data-source="'+esc(src)+'" data-scene="'+scene+'" style="--graphic-accent:'+palette[0]+';--graphic-pop:'+palette[1]+';--graphic-ink:'+palette[2]+';--graphic-paper:'+palette[3]+';--frame-url:url(&quot;'+esc(frameUrl)+'&quot;)">'
  +'<div class="card-portrait sp-wrap">'
  +(graphic?'<div class="graphic-ground" aria-hidden="true"><i></i><b></b></div><div class="graphic-word" aria-hidden="true">'+esc(english)+'</div><div class="graphic-header">'+esc(game.short||game.name)+'<span>COLLECTORS / '+serial(c)+'</span></div><div class="graphic-side" aria-hidden="true">'+esc(english)+' / '+esc(c.c||game.name)+'</div><div class="graphic-footer"><span>NO. '+serial(c)+'</span><span>'+esc(fin.short)+' / '+TIERS[c.r].k+'</span></div>':'')
  +(scene?'<img class="gallery-scene" src="assets/scenes/'+scene+'.png" alt="" aria-hidden="true">':'<div class="gallery-source-ground"></div>')
  +(sceneAlt?'<img class="gallery-scene gallery-scene-alt" src="assets/scenes/'+sceneAlt+'.png" alt="" aria-hidden="true">':'')
  +'<svg class="collector-optics sp-svg" viewBox="0 0 300 400" aria-hidden="true">'+SpecialFinish.stockLayer(finish,uid)+'</svg>'
  +'<div class="collector-art" data-art-layer>'+art+'</div>'
  +(overlay?'<img class="collector-frame front gallery-overlay" src="assets/scenes/'+overlay+'.png" alt="" aria-hidden="true">':'')
  +(fgo&&treatments[finish]?'<img class="gallery-treatment gallery-overlay" src="assets/scenes/'+treatments[finish]+'.png" alt="" aria-hidden="true">':'')
  +'<div class="gallery-foil-edge" aria-hidden="true"></div><div class="collector-metal" aria-hidden="true"></div><div class="collector-film" aria-hidden="true"></div>'
  +'<div class="sp-finish" data-finish-layer aria-hidden="true"></div><div class="sp-parts" data-parts aria-hidden="true"></div>'
  +(fgo&&!graphic?'<div class="collector-stars" aria-label="原作'+stars+'星">'+(stars?'★'.repeat(stars):'')+'</div><div class="collector-class">'+esc(c.c||'')+'</div>':'<span class="card-serial">'+esc(game.short||game.name)+' / '+serial(c)+'</span>')
  +'<span class="sp-badge">'+esc(fin.short)+'</span>'
  +'<div class="card-plate" data-plate><div class="card-name"><h2 title="'+esc(c.n)+'">'+esc(parts.name)+'</h2>'
  +(fgo&&!graphic?'':'<span class="rarity r'+c.r+'">'+TIERS[c.r].k+'</span>')+'</div><p class="card-sub" title="'+esc(sub)+'">'+esc(sub)+'</p></div>'
  +'</div></article>';
}
specialFace.serial=0;

const IP_ART_RATIOS=GAMES.map((g,index)=>{
 const ratios=CHARS.filter(c=>c.g===index).map(c=>(window.CardProfiles||{})[c.fm[0]?.[1]]).filter(Boolean).map(p=>p[4]/p[5]).filter(Number.isFinite).sort((a,b)=>a-b);
 return Math.max(.5,Math.min(1.15,ratios[Math.floor(ratios.length/2)]||.75));
});
function cardFace(c, form, skin, o = {}) {
  const t = c.r, tier = TIERS[t];
  const lock = !o.sample && owned(c.id) === undefined;
  const useSkin = skin != null && skin >= 0 && (c.sk || [])[skin];
  const skinLock = !!useSkin && !C.ownedSkins(c.id).includes(skin);
  const f = lock ? 0 : Math.min(form, c.fm.length - 1);
  const label = useSkin ? c.sk[skin][0] : (c.fm[f] ? c.fm[f][0] : '');
  const src = useSkin ? imgOfSkin(c, skin) : imgOf(c, f);
  const fullArt=!!(window.CardProfiles||{})[src.slice(IMG.length)]?.[0];
  const profile=(window.CardProfiles||{})[src.slice(IMG.length)]||[1,0,0,0,600,800];
  const artRatio=fullArt?profile[4]/profile[5]:IP_ART_RATIOS[c.g];
  const art=fullArt||o.goldBase?'<img src="'+esc(src)+'" alt="'+esc(c.n)+'" loading="lazy">'
   :'<svg class="portrait-vector" viewBox="'+profile.slice(2).join(' ')+'" preserveAspectRatio="xMidYMid meet" role="img" aria-label="'+esc(c.n)+'"><image href="'+esc(src)+'" x="0" y="0" width="600" height="800"/></svg>';
  const sub = [nameParts(c).edition, c.nj, c.ne].filter(Boolean).join(' · ');
  return '<article data-game="'+esc(GAMES[c.g].id)+'" style="--card-ratio:'+(artRatio*.8).toFixed(4)+';--tile-ratio:'+(artRatio*.76).toFixed(4)+'" class="card r' + t + (lock ? ' locked' : '') + (useSkin ? ' skin-foil' : '') + (fullArt ? ' full-art' : '') + '">'
    + '<div class="card-portrait">'+art
    + '<div class="card-scrim"></div>'
    + '<i class="card-veil"></i><i class="card-foil"></i>'
    + '<span class="card-serial">No.' + serial(c) + '</span>'
    + (lock ? '<span class="card-lock">' + ico('lock') + '未获得</span>'
      : skinLock ? '<span class="card-lock">' + ico('lock') + '皮肤未获得</span>'
      /* 只有多形态角色才显示形态牌：单形态的「立绘 / 本体」是占位词，贴在卡上是噪音 */
      : (useSkin || c.fm.length > 1) ? '<span class="card-form' + (useSkin ? ' skin' : '') + '">' + esc(label) + '</span>' : '')
    + '<div class="card-plate"><div class="card-name"><h2 title="' + esc(c.n) + '">' + esc(nameParts(c).name) + '</h2><span class="rarity r' + t + '">' + tier.k + '</span></div>'
    + (sub && !o.compact ? '<p class="card-sub">' + esc(sub) + '</p>' : '')
    + '</div></div></article>';
}

function cardInfo(c) {
  const origin = [c.c, c.s].filter(Boolean).join(' / ');
  const tags = c.t.map(([k, v]) => '<span class="tag ' + esc(k) + '">' + esc(v) + '</span>').join('');
  return '<p class="origin"><b>' + esc(GAMES[c.g].name) + '</b>' + (origin ? ' · ' + esc(origin) : '') + (c.f ? ' · ' + esc(c.f) : '') + '</p>'
    + '<dl class="dl">'
    + '<div><dt>原作</dt><dd>' + esc(c.rr) + '</dd></div>'
    + '<div><dt>' + (c.yk === 'wiki' ? '建页' : '上线') + '</dt><dd>' + (c.y || '—') + '</dd></div>'
    + '<div><dt>配音</dt><dd title="' + esc(c.cv.join(' / ')) + '">' + esc(c.cv.join(' / ') || '—') + '</dd></div>'
    + '<div><dt>画师</dt><dd title="' + esc(c.a) + '">' + esc(c.a || '—') + '</dd></div>'
    + '</dl>'
    + '<details class="source-metrics"><summary>资料热度 <span>查看来源指标</span></summary>' + radar(c.d, TIERS[c.r].c)
    + '<p class="dim-note">资料热度指标（同游戏内相对值），非官方实力设定</p></details>'
    + '<div class="tags">' + tags + '</div>';
}

function cardBack(tier) {
  return '<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M60 6 76 44 114 60 76 76 60 114 44 76 6 60 44 44z"/><circle cx="60" cy="60" r="13" class="e-core"/></svg>';
}
function card3d(face, tier, cls) {
  const ratio=!face.includes('special-card')?/--card-ratio:([\d.]+)/.exec(face)?.[1]:null;
  return '<div '+(ratio?'style="--card-ratio:'+ratio+'" ':'')+'class="card3d r' + tier + (cls ? ' ' + cls : '') + '" data-face="back"><div class="card3d-tilt"><div class="card3d-inner" style="transform:rotateY(180deg)">'
    + '<div class="face face-back">' + cardBack(tier) + '<i class="card-charge"></i><i class="card-glare"></i></div>'
    + '<div class="face face-front">' + face + '<i class="card-sweep"></i><i class="card-glare"></i></div></div></div></div>';
}
/** 详情弹窗里的单面卡：同样可以跟着指针倾斜 */
function cardTilt(face, tier) {
  const ratio=!face.includes('special-card')?/--card-ratio:([\d.]+)/.exec(face)?.[1]:null;
  return '<div '+(ratio?'style="--card-ratio:'+ratio+'" ':'')+'class="card3d r' + tier + '"><div class="card3d-tilt"><div class="card3d-inner">'
    + '<div class="face face-front">' + face + '<i class="card-glare"></i></div></div></div></div>';
}

function openDetail(c, form, skin, finish) {
  const own = owned(c.id);
  let cur = form != null ? form : (own === undefined ? 0 : own);
  let curSkin = skin != null ? skin : -1;
  const skins = c.sk || [];
  const gotSkins = C.ownedSkins(c.id);
  const finishCounts=window.SpecialFinish?SpecialFinish.counts(C.save.sp[c.id]):{};
  const finishes=window.SpecialFinish?SpecialFinish.FINISH_IDS.filter(id=>finishCounts[id]>0):[];
  const resolved=window.SpecialFinish?SpecialFinish.resolve(finish):'';
  const curFinish=finishes.includes(resolved)?resolved:'';
  if(curFinish==='gold'){cur=0;curSkin=-1;}
  const finishChips = finishes.length ? '<div class="form-strip"><span>材质</span>'
    + '<button type="button" class="form-chip' + (!curFinish ? ' on' : '') + '" data-finish-choice="">普通</button>'
    + finishes.map(id => '<button type="button" class="form-chip' + (curFinish === id ? ' on' : '')
      + '" data-finish-choice="' + esc(id) + '">' + esc(window.SpecialFinish.FINISHES[id].name)
      + ' ×' + finishCounts[id] + '</button>').join('') + '</div>' : '';
  const chips = c.fm.length > 1 ? '<div class="form-strip"><span>形态</span>' + c.fm.map(([label], i) => {
    const got = own !== undefined && i <= own;
    return '<button type="button" class="form-chip' + (i === cur && curSkin < 0 ? ' on' : '') + (got ? '' : ' locked') + '" data-form="' + i + '"' + (got ? '' : ' disabled') + '>' + esc(label) + '</button>';
  }).join('') + '</div>' : '';
  const skinChips = skins.length ? '<div class="form-strip"><span>皮肤</span>' + skins.map(([label], i) => {
    const got = gotSkins.includes(i);
    return '<button type="button" class="form-chip skin-chip' + (i === curSkin ? ' on' : '') + (got ? '' : ' locked') + '" data-skin="' + i + '">' + esc(label) + '</button>';
  }).join('') + '</div>' : '';
  const g = GAMES[c.g];
  const src = g.url ? '<a class="btn ghost small" href="' + esc(g.url.replace('{title}', encodeURIComponent(c.w))) + '" target="_blank" rel="noopener">资料来源</a>' : '';
  const face = curFinish ? specialFace(c, cur, curSkin, curFinish) : cardFace(c, cur, curSkin);
  const routeProfile=(window.CardProfiles||{})[(curSkin>=0?imgOfSkin(c,curSkin):imgOf(c,cur)).slice(IMG.length)]||[1];
  const selectedLayout=curFinish?layoutOf(c,curFinish):'gallery';
  const layoutChips=curFinish?'<div class="form-strip layout-strip"><span>版式</span>'+LAYOUT_CHOICES.map(([id,name])=>'<button type="button" class="form-chip'+(selectedLayout===id?' on':'')+'" data-layout-choice="'+id+'">'+(id==='gallery'&&g.id==='fgo'?'从者金框':name)+'</button>').join('')+'</div>':'';
  const sceneOptions=curFinish&&selectedLayout==='gallery'?sceneChoices(c,!!routeProfile[0]):[];
  const sceneChips=sceneOptions.length?'<div class="form-strip scene-strip"><span>主题</span>'+sceneOptions.map(([id,name])=>'<button type="button" class="form-chip'+(sceneOf(c,false)===id?' on':'')+'" data-scene-choice="'+id+'">'+name+'</button>').join('')+'</div>':'';
  const html = '<div class="stack">' + cardTilt(face, c.r) + (curFinish ? inspectionHTML(curFinish) : '') + chips + skinChips + finishChips + layoutChips + sceneChips
    + '<div class="card-detail">' + cardInfo(c) + '</div>'
    + (curFinish ? '<button type="button" class="collector-original" id="dOriginal" aria-pressed="false">查看原画</button>' : '')
    + '<div class="btn-row">'
    + '<button type="button" class="btn ghost small" id="dFav">' + (isFav(c.id) ? '已收藏' : '收藏') + '</button>'
    + '<button type="button" class="btn ghost small" id="dGift">生成礼物码</button>'
    + src + '</div></div>';
  openDialog(c.n, html, root => {
    root.querySelectorAll('.form-chip[data-form]').forEach(b => b.addEventListener('click', () => openDetail(c, Number(b.dataset.form), -1, '')));
    root.querySelectorAll('.form-chip[data-skin]').forEach(b => b.addEventListener('click', () => openDetail(c, cur, Number(b.dataset.skin), '')));
    root.querySelectorAll('[data-finish-choice]').forEach(b => b.addEventListener('click', () => openDetail(c, cur, curSkin, b.dataset.finishChoice)));
    root.querySelectorAll('[data-layout-choice]').forEach(b=>b.addEventListener('click',()=>{
      const prefs=layoutPreferences();prefs[c.id]=b.dataset.layoutChoice;try{localStorage.setItem('wanxiang-view-layouts-v1',JSON.stringify(prefs))}catch(e){}
      openDetail(c,cur,curSkin,curFinish);
    }));
    root.querySelectorAll('[data-scene-choice]').forEach(b=>b.addEventListener('click',()=>{
      const prefs=scenePreferences();
      prefs[GAMES[c.g].id]=b.dataset.sceneChoice;try{localStorage.setItem('wanxiang-view-scenes-v1',JSON.stringify(prefs))}catch(e){}
      openDetail(c,cur,curSkin,curFinish);
    }));
    if (curFinish) {
      window.SpecialFinish.mount(root.querySelector('.special-card'), M.now(), curFinish, C.CHARS.indexOf(c) + 1, { reduced: REDUCED });
      bindInspection(root);
      root.querySelector('#dOriginal').addEventListener('click',e=>{const el=root.querySelector('.collector-card,.material-card'); const on=el.classList.toggle('original-mode'); e.currentTarget.setAttribute('aria-pressed',String(on)); e.currentTarget.textContent=on?'返回收藏卡':'查看原画';const b=root.querySelector('#inspectOriginal');b.setAttribute('aria-pressed',String(on));b.textContent=on?'返回材质':'原画对照';});
    }
    root.querySelector('#dFav').addEventListener('click', () => { toggleFav(c.id); openDetail(c, cur, curSkin, curFinish); refreshBinderIfOpen(); });
    root.querySelector('#dGift').addEventListener('click', () => openGiftDialog(c, cur, curSkin));
  });
}


function openOwnedGold() {
  const cards=CHARS.filter(c=>C.save.sp[c.id]?.gold>0&&C.GOLD_CARDS[c.id]);
  const html=cards.length?'<div class="stack"><p class="dim-note">选择已获得的黄金卡，查看卡面、移灯与转卡效果。</p><div class="btn-row">'
    +cards.map(c=>'<button type="button" class="btn ghost" data-owned-gold="'+esc(c.id)+'">'+esc(c.n)+' · 黄金 ×'+C.save.sp[c.id].gold+'</button>').join('')+'</div></div>'
    :'<p class="dim-note">尚未获得黄金卡。开包获得后，可在这里或图鉴中查看。</p>';
  openDialog('已获得黄金卡',html,root=>{
    root.querySelectorAll('[data-owned-gold]').forEach(b=>b.addEventListener('click',()=>{
      const c=C.CHAR_BY_ID.get(b.dataset.ownedGold);
      if(c&&C.save.sp[c.id]?.gold>0&&C.GOLD_CARDS[c.id])openDetail(c,0,-1,'gold');
    }));
  });
}

function inspectionHTML(finish) {
  const tips={gold:'整卡金属金 · 反射随卡片角度变化',relief:'冷银压印 · 看明暗与细密刻痕',prism:'黑曜纸上的碎钻 · 每颗碎片独立接光',pearl:'奶白贝母 · 温润层叠与柔和干涉色'};
  return '<section class="inspect-panel" aria-label="卡面材质检视">'
    + '<div class="inspect-heading"><strong>材质检视</strong><span>手指不用遮住卡面</span></div>'
    + '<p>'+esc(tips[finish]||'转动光线，观察卡面材质')+'</p>'
    + '<label class="inspect-angle"><span>左倾</span><input id="inspectAngle" type="range" min="-100" max="100" value="22" aria-label="改变卡片倾角"><span>右倾</span></label>'
    + '<label class="inspect-angle relief-light-control" hidden><span>左灯</span><input id="inspectLight" type="range" min="-100" max="100" value="0" aria-label="移动金属卡灯光"><span>右灯</span></label><button type="button" class="relief-reset" id="inspectReference" hidden>回到选稿光位</button>'
    + '<div class="inspect-buttons"><button type="button" id="inspectAuto" aria-pressed="false">缓缓转卡</button><button type="button" id="inspectExpand" aria-pressed="false">大图检视</button><button type="button" id="inspectOriginal" aria-pressed="false">原画对照</button></div>'
    + '</section>';
}
function bindInspection(root) {
  const host=root.querySelector('.special-card'),card=host.closest('.card3d');
  const slider=root.querySelector('#inspectAngle'),auto=root.querySelector('#inspectAuto'),expand=root.querySelector('#inspectExpand');
  let job=null,currentX=.14,currentY=-.10;
  const stop=()=>{if(job){M.unpump(job);job=null;}auto.setAttribute('aria-pressed','false');auto.textContent=REDUCED?'切换角度':'缓缓转卡';};
  const pose=(x,y)=>{
    currentX=x;currentY=y;host._viewActive=true;host._inspectManual=true;host._viewX=x;host._viewY=y;
    slider.value=String(Math.round(x*100));card.classList.add('tilting');
    card.style.setProperty('--ry',(REDUCED?0:x*10).toFixed(2)+'deg');card.style.setProperty('--rx',(REDUCED?0:-y*10).toFixed(2)+'deg');
    SpecialFinish.tick(M.now());
  };
  const run=()=>{
    if(job){stop();return;}
    if(REDUCED){pose(currentX>0?-.65:.65,-.10);return;}
    const stops=[[0,currentX,currentY],[1050,-.57,.13],[1450,-.57,.13],[3150,.62,-.24],[3550,.62,-.24],[4900,.14,-.10]];
    let elapsed=0;auto.setAttribute('aria-pressed','true');auto.textContent='停在此角度';
    job=dt=>{
      elapsed+=dt;
      if(elapsed>=4900){pose(.14,-.10);stop();return;}
      for(let i=1;i<stops.length;i++)if(elapsed<stops[i][0]){
        const a=stops[i-1],b=stops[i],t=(elapsed-a[0])/(b[0]-a[0]),e=t*t*t*(t*(t*6-15)+10);
        pose(a[1]+(b[1]-a[1])*e,a[2]+(b[2]-a[2])*e);break;
      }
    };M.pump(job);
  };
  const approved=globalThis.ReliefCard&&ReliefCard.can(host),universal=!approved&&host.classList.contains('universal-metal'),light=root.querySelector('#inspectLight'),reference=root.querySelector('#inspectReference');
  if(approved||universal){
    light.closest('label').hidden=false;reference.hidden=false;
    light.addEventListener('input',()=>{stop();(approved?ReliefCard:UniversalMetal).setLight(host,Number(light.value)/100);});
    reference.addEventListener('click',()=>{stop();light.value='0';(approved?ReliefCard:UniversalMetal).setLight(host,0);pose(.14,-.10);});
  }
  slider.addEventListener('pointerdown',stop);
  slider.addEventListener('input',()=>{stop();const x=Number(slider.value)/100;pose(x,-.10-Math.sin(x*1.2)*.12);});
  auto.addEventListener('click',run);
  expand.addEventListener('click',()=>{
    const full=$('#dialog').classList.toggle('material-inspection');expand.textContent=full?'收起大图':'大图检视';expand.setAttribute('aria-pressed',String(full));root.scrollTop=0;
    if(full){stop();pose(.14,-.10);if(!REDUCED)run();}
  });
  root.querySelector('#inspectOriginal').addEventListener('click',e=>{
    const on=host.classList.toggle('original-mode');stop();e.currentTarget.setAttribute('aria-pressed',String(on));e.currentTarget.textContent=on?'返回材质':'原画对照';
    const old=root.querySelector('#dOriginal');if(old){old.setAttribute('aria-pressed',String(on));old.textContent=on?'返回收藏卡':'查看原画';}
  });
  const pause=()=>{if(document.hidden)stop();};document.addEventListener('visibilitychange',pause);addEventListener('blur',stop);
  if(REDUCED)auto.textContent='切换角度';
  inspectCleanup=()=>{stop();document.removeEventListener('visibilitychange',pause);removeEventListener('blur',stop);SpecialFinish.unmount(host);};
}

function refreshBinderIfOpen() {
  if (state.tab === 'binder') renderBinder();
  else if (state.tab === 'result' && state.focus) syncResultButtons();
}

/* ---------- 主页 ---------- */
function renderHome() {
  const s = C.save;
  $('#levelNum').textContent = s.level.lv;
  /* 经验值改成离散刻度：一条连续金条加一个压在条上的数字，是最典型的「廉价仪表盘」做法 */
  const need = C.expNeed(s.level.lv);
  const seg = 10;
  const filled = Math.max(0, Math.min(seg, Math.round(s.level.exp / need * seg)));
  $('#levelPips').innerHTML = Array.from({ length: seg }, (_, i) => '<i class="' + (i < filled ? 'on' : '') + '"></i>').join('');
  $('#levelExp').textContent = s.level.exp + ' / ' + need;
  const pickerBtn = $('#pickerBtn');
  pickerBtn.hidden = !(s.pickers > 0);
  $('#pickerBadge').textContent = s.pickers;
  if (!(s.packs[s.cur] > 0)) {
    const k = C.ownedPacks()[0];
    if (k) s.cur = k;
  }
  const kind = C.packKind(s.cur);
  const tier = kindTier(kind);
  $('#packLabel').textContent = kind.name;
  $('#pileCount').textContent = '×' + (s.packs[s.cur] || 0);
  const pack = $('#pack'), stage = $('#stage');
  pack.className = 'pack r' + tier;
  stage.className = 'stage r' + tier;
  $('#aurora').className = 'aurora r' + tier;
  $('#stageHint').textContent = s.pending ? '有一包已经拆到一半，点击继续'
    : (C.hasPack() ? '点击卡包，或向右拖动封口' : '卡包用完了，去市场领一些');
  /* 主页直接把这包的实际概率摆出来：档次只改分布，六档都开得出来 */
  const pw = C.tierWeights(kind);
  const ptot = pw.reduce((a, b) => a + b, 0) || 1;
  $('#stageMeta').innerHTML = '<i class="sm-t t' + tier + '">' + ROMAN[tier] + '</i>'
    + '<span>' + esc(kind.name) + '</span>'
    + '<span>SSR+ ' + Math.round((pw[4] + pw[5]) / ptot * 100) + '%</span>'
    + '<span>UR ' + Math.round(pw[5] / ptot * 100) + '%</span>';
  $('#tray').innerHTML = C.ownedPacks().map(k => {
    const kd = C.packKind(k), f = packFace(k, 'sm');
    return '<button type="button" class="tray-pack r' + kindTier(kd) + (f.art ? ' has-art' : '') + (k === s.cur ? ' current' : '') + '" data-key="' + esc(k) + '" aria-label="' + esc(kd.name) + '">'
      + f.html + '<em>' + esc(kd.short || kd.name) + '</em><b>' + s.packs[k] + '</b>'
      /* 每个包后面挂自己的品质标记：这个包是什么档次，一眼可见 */
      + packGrade(kd) + '</button>';
  }).join('');
  const batchBtn = $('#batchBtn');
  batchBtn.hidden = !C.canBatch();
  batchBtn.textContent = '连开 ' + Math.min(10, s.packs[s.cur] || 0) + ' 包';
  $('#toMarketBtn').textContent = homeActionLabel();
  syncPack(false);
}
/* 手上一包都没有、免费基础包又已经冷却完：主页直接给一个「领了并开」的入口 */
function homeActionLabel() { return C.save.pending ? '继续开包' : C.ownedPacks().length ? '拆开这一包' : freePackReady() ? '领免费包并开' : '去市场领包'; }
function freePackReady() {
  return !C.save.pending && !C.ownedPacks().length && !C.baseLeft(C.marketState());
}

/* ---------- 3D 卡包：拖拽撕包 ---------- */
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
FX.setReduced(REDUCED);
// 撕口爆发的光色：低档不用灰（灰光会糊成一片），改用冷色但仍然克制，保持档位层次
const PACK_GLOW = [[.36, .7, .78], [.44, .6, .95], [.25, .5, 1], [.6, .35, 1], [1, .62, .15], [1, .45, .75]];
const packState = { grip: null, frame: 0, opening: false, tear: 0, tier: 1, tapBlocked: false, rip: 0 };

function packTiersOf(kd) {
  const w = kd.weights || [], out = [];
  for (let i = 0; i < w.length; i++) if (w[i] > 0) out.push(i);
  return out.length ? out : [0, 1, 2, 3, 4, 5];
}
/** 货架 / 卡槽上的小图：直接画真实卡包贴图，和舞台上要撕的那一包对得上 */
function packFace(key, size) {
  let u = '';
  try { u = PackArt.thumb(packLookOf(key), size); } catch (e) { u = ''; }
  return {
    art: !!u,
    html: u ? '<span class="tray-face art" style="background-image:url(' + u + ')"></span>' : '<span class="tray-face"></span>',
  };
}
function packLookOf(key) {
  const kd = C.packKind(key);
  const p = C.save.pending;
  // 撕开前这一包的序号已经落盘，所以同一包从头到尾是同一副样子；下一包换一副
  const serial = (p && p.pack === key && p.serial) || C.nextSerial(key);
  return PackArt.look(key, kd, C.packCards(key), packTiersOf(kd), serial, kindTier(kd));
}
function layoutPack() {
  if (!PACK3D.ok()) return;
  const r = $('#pack').getBoundingClientRect();
  if (r.width < 2) return;
  PACK3D.place({ cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height });
}
function syncPack(spin) {
  if (!PACK3D.ok()) return;
  const s = C.save;
  const key = s.pending ? s.pending.pack : s.cur;
  const cur = PACK3D.state.look, want = packLookOf(key);
  // 同一种类的下一包也要换外观：序号 / 品质 / 张数任一变化就重画贴图
  if (!cur || cur.key !== key || cur.serial !== want.serial || cur.tier !== want.tier || cur.count !== want.count) {
    PACK3D.setLook(want);
    if (spin) PACK3D.enterIn();
  }
  layoutPack();
  packState.tear = 0;
  PACK3D.setTear(0);
  PACK3D.setAlpha(1);
  PACK3D.setGrip(false);
  PACK3D.setGlow(PACK_GLOW[1], 0);
  const c = PACK3D.cam;
  c.x = 0; c.y = 0; c.z = 0; c.zoom = 1; c.yaw = 0; c.pitch = 0; c.roll = 0;
  $('#packWrap').classList.remove('torn');
}
function pendingTier() {
  const p = C.save.pending;
  if (!p || !p.cards.length) return 1;
  let t = 0;
  for (const c of p.cards) if (c.tier > t) t = c.tier;
  return t;
}
// Warm only the already determined pulls; never download an unowned gold pool.
const pullImages=new Map();
function warmPulls(cards){
  for(const r of cards.slice(0,3)){
    const c=r.char||C.CHAR_BY_ID.get(r.id);if(!c)continue;
    const skin=r.skin!=null&&r.skin>=0;
    const urls=[skin?imgOfSkin(c,r.skin):imgOf(c,r.form||0)];
    if(r.special==='gold'&&C.GOLD_CARDS[c.id]){
      const g=C.GOLD_CARDS[c.id];urls.push('assets/materials/'+g.base,'assets/materials/'+g.normal);
    }
    for(const url of urls)if(url&&!pullImages.has(url)){
      const image=new Image();image.decoding='async';image.fetchPriority='high';
      const promise=new Promise(resolve=>{image.onload=()=>resolve(true);image.onerror=()=>{pullImages.delete(url);resolve(false)}});
      pullImages.set(url,{image,promise});image.src=url;
    }
  }
  // Keep a small decode window rather than retaining every opened card.
  while(pullImages.size>24)pullImages.delete(pullImages.keys().next().value);
}
function ensurePending() {
  const s = C.save;
  if (!s.pending) {
    if (!C.hasPack()) { toast('卡包用完了，去市场领一些'); return false; }
    C.drawPack(s.cur);
  }
  warmPulls(s.pending.cards);
  packState.tier = pendingTier();
  return true;
}
function setTear(v) {
  const p = M.clamp(v, 0, 1);
  packState.tear = p;
  if (!PACK3D.ok()) return;
  /* 开始撕包时入场动画必须立刻让位，否则包会一边落位一边被撕 */
  if (p > 0) PACK3D.settleEnter();
  PACK3D.setTear(p);
  PACK3D.setGlow(PACK_GLOW[packState.tier] || PACK_GLOW[1], Math.min(1, p * 3.2) * (packState.tier >= 3 ? 1 : .72));
  $('#packWrap').classList.toggle('torn', p > 0);
}
function cancelTearFrame() {
  if (packState.frame) cancelAnimationFrame(packState.frame);
  packState.frame = 0;
}
function clearGrip() {
  const g = packState.grip;
  packState.grip = null;
  if (g) { try { g.el.releasePointerCapture(g.id); } catch (e) {} }
  $('#pack').classList.remove('dragging');
  PACK3D.setGrip(false);
}
function gripValue(g, clientX) {
  const d = g.start * g.travel + clientX - g.x;
  return d >= g.travel - 3 ? 1 : M.clamp(d / g.travel, 0, 1);
}
function tearSparks(n) {
  if (!PACK3D.ok()) return;
  const m = PACK3D.mouth();
  FX.emit(m.x1, m.y1, n, {
    colors: FX.TIER_COLORS[packState.tier] || FX.TIER_COLORS[1], angle: -Math.PI / 2.4, spread: 1.9,
    speed: [40, 220], life: [0.3, 0.7], size: [0.7, 1.9], gravity: 380, drag: 2.2,
  });
}
/* 撕膜声跟着拖拽速度走：拖得快，撕得响 */
function tearDrive(delta) {
  const now = performance.now();
  if (delta < .008 || now - packState.rip < 70) return;
  packState.rip = now;
  FX.sfx('rip', Math.min(1, delta * 14));
}
function springBack() {
  cancelTearFrame();
  if (packState.tear === 0) return;
  const start = performance.now(), dist = packState.tear, f = 16;
  const tick = now => {
    const t = Math.max(0, (now - start) / 1000);
    const left = dist * (1 + f * t) * Math.exp(-f * t);
    if (left < .0015 || t > .56) { packState.frame = 0; setTear(0); return; }
    setTear(left);
    packState.frame = requestAnimationFrame(tick);
  };
  packState.frame = requestAnimationFrame(tick);
}
function autoTear() {
  if (state.busy || packState.opening || packState.grip) return;
  if (!ensurePending()) return;
  if (!PACK3D.ok()) { finishPack(); return; }
  cancelTearFrame();
  FX.sfx('tear');
  packState.opening = true;
  const from = packState.tear, started = performance.now();
  const dur = (REDUCED ? 240 : 760) * (1 - from);
  let sparkAt = 0;
  const step = now => {
    const lin = dur > 0 ? M.clamp((now - started) / dur, 0, 1) : 1;
    const e = lin < .5 ? 2 * lin * lin : 1 - Math.pow(-2 * lin + 2, 2) / 2;
    setTear(from + (1 - from) * e);
    if (now - sparkAt > 28) { sparkAt = now; tearSparks(2); }
    if (lin < 1) { packState.frame = requestAnimationFrame(step); return; }
    packState.frame = 0;
    packState.opening = false;
    finishPack();
  };
  packState.frame = requestAnimationFrame(step);
}
/* 卡包退场：卡片飞出去之后它才掉下去 */
function packExit(dur) {
  if (!PACK3D.ok()) return Promise.resolve();
  return new Promise(res => {
    const c = PACK3D.cam, a0 = PACK3D.state.alpha;
    let t = 0;
    const job = dt => {
      t += dt;
      const p = Math.min(1, t / dur), e = p * p * p;
      c.y = -1.7 * e; c.z = -1.4 * e; c.roll = -.55 * e; c.pitch = .45 * e;
      PACK3D.setAlpha(a0 * (1 - e));
      if (p >= 1) { M.unpump(job); PACK3D.show(false); res(); }
    };
    M.pump(job);
  });
}

/* ---------- 卡片：指针驱动的 3D 倾斜 + 高光 ---------- */
const CARD_TILT = REDUCED ? 6 : 13;
const THUMB_TILT = REDUCED ? 8 : 20;      // 图鉴缩略图小，角度要给大一点才看得出
let tiltEl = null;
function resetTilt(el) {
  if (!el) return;
  el.classList.remove('tilting');
  const special = el.querySelector('.special-card');
  if (special) special._viewActive = false;
  el.style.setProperty('--rx', '0deg');
  el.style.setProperty('--ry', '0deg');
  el.style.setProperty('--mx', '50%');
  el.style.setProperty('--my', '50%');
}
function bindCardTilt() {
  const SEL = '.card3d,.binder-card';
  document.addEventListener('pointermove', e => {
    const el = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if (el !== tiltEl) { resetTilt(tiltEl); tiltEl = el; if (el) el.classList.add('tilting'); }
    if (!el || $('#dialog').classList.contains('material-inspection')) return;
    const r = el.getBoundingClientRect();
    if (r.width < 2) return;
    const px = M.clamp((e.clientX - r.left) / r.width, 0, 1);
    const py = M.clamp((e.clientY - r.top) / r.height, 0, 1);
    /* 倾斜跟着整张卡走，高光跟着缩略图走（图鉴卡下半截是名字栏） */
    const g = el.querySelector('.binder-thumb') || el;
    const gr = g === el ? r : g.getBoundingClientRect();
    el.style.setProperty('--mx', (M.clamp((e.clientX - gr.left) / gr.width, 0, 1) * 100).toFixed(1) + '%');
    el.style.setProperty('--my', (M.clamp((e.clientY - gr.top) / gr.height, 0, 1) * 100).toFixed(1) + '%');
    const special = el.querySelector('.special-card');
    if (special) { special._viewX = px * 2 - 1; special._viewY = py * 2 - 1; special._viewActive = true; window.SpecialFinish.tick(M.now()); }
    const max = el.classList.contains('binder-card') ? 9 : CARD_TILT;
    el.style.setProperty('--ry', ((px - .5) * 2 * max).toFixed(2) + 'deg');
    el.style.setProperty('--rx', ((.5 - py) * 2 * max).toFixed(2) + 'deg');
  }, { passive: true });
  const clear = () => { resetTilt(tiltEl); tiltEl = null; };
  document.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') clear(); }, { passive: true });
  document.addEventListener('pointercancel', clear);
  document.documentElement.addEventListener('pointerleave', clear);
  addEventListener('blur', clear);
}

function bindPack() {
  const pack = $('#pack');
  const DRAG = 6;
  pack.addEventListener('pointerdown', e => {
    if (state.busy || packState.opening || packState.grip || e.button !== 0) return;
    packState.grip = {
      id: e.pointerId, el: pack, x: e.clientX, y: e.clientY, start: packState.tear, active: false,
      travel: M.clamp(pack.getBoundingClientRect().width * .72, 92, 190),
    };
    packState.tapBlocked = false;
    try { pack.setPointerCapture(e.pointerId); } catch (err) {}
    pack.classList.add('dragging');
    PACK3D.setGrip(true);
  });
  pack.addEventListener('pointermove', e => {
    const g = packState.grip;
    if (g && g.id === e.pointerId) {
      if (packState.opening) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (Math.hypot(dx, dy) >= DRAG) packState.tapBlocked = true;
      if (!g.active) {
        if (Math.abs(dx) < DRAG || Math.abs(dx) < Math.abs(dy) * .58) return;
        if (dx < 0 && g.start === 0) return;
        g.active = true;
        if (!ensurePending()) { clearGrip(); return; }
        FX.sfx('tear');
      }
      const value = gripValue(g, e.clientX);
      const delta = value - packState.tear;
      if (delta > .004) { tearSparks(delta > .03 ? 3 : 1); tearDrive(delta); }
      if (value >= 1) { cancelTearFrame(); setTear(1); clearGrip(); finishPack(); return; }
      cancelTearFrame();
      packState.frame = requestAnimationFrame(() => { packState.frame = 0; setTear(value); });
      return;
    }
    if (!PACK3D.ok()) return;
    const r = pack.getBoundingClientRect();
    const px = M.clamp((e.clientX - r.left) / r.width - .5, -.5, .5) * 2;
    const py = M.clamp((e.clientY - r.top) / r.height - .5, -.5, .5) * 2;
    PACK3D.setTilt(px, py);
    PACK3D.setLight(px, py);
  });
  const end = e => {
    const g = packState.grip;
    if (!g || g.id !== e.pointerId) return;
    const released = e.type === 'pointerup';
    const tap = released && !g.active && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 10;
    if (released && g.active) setTear(gripValue(g, e.clientX));
    packState.tapBlocked = !tap;
    clearGrip();
    if (packState.tear >= 1) { cancelTearFrame(); finishPack(); }
    else if (tap) autoTear();
    else springBack();
  };
  pack.addEventListener('pointerup', end);
  pack.addEventListener('pointercancel', end);
  pack.addEventListener('lostpointercapture', end);
  pack.addEventListener('pointerleave', () => { PACK3D.setTilt(0, 0); PACK3D.setLight(0, 0); });
  pack.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); autoTear(); } });
  pack.addEventListener('click', e => {
    if (packState.tapBlocked || packState.grip || state.busy || packState.opening) return;
    e.preventDefault();
    autoTear();
  });
  if (!PACK3D.ok()) M.tilt(pack, { max: 12, inner: $('#packCard') });
}

/* 无 WebGL 时的 CSS 回退：封口条撕开 + 光柱 */
async function tearLegacy() {
  const pack = $('#pack'), seal = $('#packSeal');
  pack.classList.add('opening');
  FX.sfx('tear');
  const sb = seal.getBoundingClientRect();
  FX.tearBeam(sb.left + sb.width / 2, sb.top + sb.height / 2);
  const tl = new M.Timeline();
  tl.to(pack, { scale: .95 }, { dur: 130, ease: 'outQuad' });
  tl.to(seal, { y: -20, rz: -4 }, { at: 130, dur: 220, ease: 'outCubic' });
  tl.to(seal, { y: -150, rz: -22, opacity: 0 }, { at: 350, dur: 460, ease: 'inBack' });
  tl.to(pack, { scaleX: 1.09, scaleY: .9 }, { at: 350, dur: 170, ease: 'outQuad' });
  tl.to(pack, { scaleX: 1, scaleY: 1, scale: 1 }, { at: 520, dur: 560, ease: 'outBack' });
  tl.call(() => { FX.sfx('impact'); G.flash(.45, 5); M.shake($('#stage'), 7, 380); }, 540);
  await tl.play();
  FX.stopBeam();
  const settled = C.settlePending();
  const results = Array.isArray(settled) ? [] : settled.results;
  const gained = Array.isArray(settled) ? 0 : settled.gained;
  const pickers = Array.isArray(settled) ? 0 : (settled.pickers || 0);
  await reveal(results, gained, pickers);
  pack.classList.remove('opening');
  for (const [el, v] of [[seal, { y: 0, rz: 0, opacity: 1 }], [pack, { scale: 1, scaleX: 1, scaleY: 1 }]]) {
    const s = M.stateOf(el);
    Object.assign(s, v);
    M.apply(el);
  }
}

/* 撕到底：撕条飞走，卡包震动，卡片从袋口飞出 */
async function finishPack() {
  if (packState.opening || state.busy) return;
  if (!C.save.pending) { setTear(0); return; }
  packState.opening = true;
  state.busy = true;
  try {
    if (!PACK3D.ok()) { await tearLegacy(); return; }
    if (packState.tear < 1) { setTear(1); }
    const settled = C.settlePending();
    const results = Array.isArray(settled) ? [] : settled.results;
    const gained = Array.isArray(settled) ? 0 : settled.gained;
    const pickers = Array.isArray(settled) ? 0 : (settled.pickers || 0);
    PACK3D.fly();
    FX.sfx('impact');
    G.flash(.32, 6);
    M.shake($('#stage'), 6, 320);
    await M.wait(REDUCED ? 60 : 190);
    await reveal(results, gained, pickers);
  } catch (e) {
    console.error(e);
    toast('开包出错，请重试');
  } finally {
    state.busy = false;
    packState.opening = false;
  }
}

async function batch() {
  if (state.busy || !C.canBatch()) return;
  state.busy = true;
  try {
    const all = [];
    let gained = 0, pickers = 0;
    const n = Math.min(10, C.save.packs[C.save.cur] || 0);
    for (let i = 0; i < n; i++) {
      C.drawPack(C.save.cur);
      const settled = C.settlePending();
      if (Array.isArray(settled)) break;
      all.push(...settled.results);
      gained += settled.gained;
      pickers += settled.pickers || 0;
    }
    await reveal(all, gained, pickers);
  } catch (e) {
    console.error(e);
    toast('连抽出错，请重试');
  } finally {
    state.busy = false;
  }
}

/* ---------- 结果与演出 ---------- */
function flagHTML(r) {
  if (r.special) {
    const fn = window.SpecialFinish && window.SpecialFinish.FINISHES[r.special];
    return '<span class="flag special">' + esc(fn ? fn.name : '特殊卡') + '</span>';
  }
  if (r.kind === 'skin') return '<span class="flag skin">新皮肤</span>';
  if (r.kind === 'skinDup') return '<span class="flag form">' + esc(r.form != null && r.char.fm[r.form] ? r.char.fm[r.form][0] : '皮肤') + '</span>';
  if (r.kind === 'new') return '<span class="flag new">初次收录</span>';
  if (r.kind === 'form') return '<span class="flag form">' + esc(r.char.fm[r.form][0]) + '</span>';
  return '<span class="flag shard">+' + r.gain + ' 星屑</span>';
}

function renderResults(results,preservedCard) {
  const box = $('#resultCards');
  const single = results.length === 1;
  box.className = 'result-cards ' + (single ? 'single' : 'multi');
  box.innerHTML = results.map((r, i) => {
    const c = r.char;
    const skin = r.skin != null ? r.skin : -1;
    /* 特殊卡走独立的 SVG 卡面：轮廓会动、画面会在框内视差移动 */
    const face = r.special ? specialFace(c, r.form, skin, r.special) : cardFace(c, r.form, skin);
    if (single) {
      return '<div class="result-one" data-i="0" role="button" tabindex="0" aria-label="查看角色档案">'
        + '<div class="result-card-wrap">' + (preservedCard?'<span data-preserved-card></span>':card3d(face, c.r)) + flagHTML(r) + '</div>'
        + '<div class="result-profile">' + esc(GAMES[c.g].name) + '<span>轻触卡片 · 查看档案</span></div></div>';
    }
    return '<button type="button" class="tile r' + c.r + '" data-i="' + i + '">'
      + card3d(r.special ? specialFace(c, r.form, skin, r.special, { cls: 'compact' }) : cardFace(c, r.form, skin, { compact: true }), c.r)
      + flagHTML(r) + '</button>';
  }).join('');
  if(preservedCard)box.querySelector('[data-preserved-card]')?.replaceWith(preservedCard);
  box.dataset.count = results.length;
  box.classList.toggle('many', results.length >= 5);
  const singleCard = box.querySelector('.result-one[data-i]');
  if (singleCard) singleCard.addEventListener('keydown', e => { if(e.key==='Enter'||e.key===' '){ e.preventDefault(); singleCard.click(); } });
  state.results = results;
  state.focus = single ? results[0] : null;
  $('#favoriteBtn').hidden = !single;
  $('#shareBtn').hidden = !single;
  if (single) syncResultButtons();
  $('#againBtn').textContent = (C.save.pending || C.ownedPacks().length) ? '下一包' : (freePackReady() ? '领免费包并开' : '去市场领包');
}

function faceUp(el) {
  const inner = el.querySelector('.card3d-inner');
  Object.assign(M.stateOf(inner), { ry: 0 });
  M.apply(inner);
  el.dataset.face = 'front';
}

function mountFinishes(results) {
  $$('#resultCards .card3d').forEach((el, i) => {
    if (results[i].special && window.SpecialFinish) {
      if(el.querySelector('.special-card')?._goldInstance)return;
      window.SpecialFinish.mount(el.querySelector('.special-card'), M.now(), results[i].special,
        C.CHARS.indexOf(results[i].char) + 1, { reduced: REDUCED });
    }
  });
}

let revealActive = false, revealHolding = false;
function setRevealHolding(on) {
  revealHolding = revealActive && on;
  M.setRate(revealHolding ? 3 : 1);
  const button = $('#revealSpeed');
  if (button) { button.classList.toggle('holding', revealHolding); document.body.classList.toggle('reveal-fast', revealHolding); button.textContent = revealHolding ? '正在加速 ×3' : '按住加速'; }
}
function beginRevealControls(total) {
  revealActive = true;
  document.body.classList.add('opening-cards');
  $('#resultBack').disabled = true;
  const controls = document.createElement('div');
  controls.id = 'revealControls';
  controls.innerHTML = '<div class="reveal-count"><b id="revealIndex">01</b><span> / ' + String(total).padStart(2, '0')
    + '</span></div><div class="reveal-progress"><i id="revealProgress"></i></div>'
    + '<button type="button" id="revealSpeed" aria-label="按住加速，松开恢复正常速度">按住加速</button>';
  $('#resultView').appendChild(controls);
  const button = $('#revealSpeed');
  button.addEventListener('pointerdown', e => { e.preventDefault(); button.setPointerCapture(e.pointerId); setRevealHolding(true); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(event => button.addEventListener(event, () => setRevealHolding(false)));
  button.addEventListener('keydown', e => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); setRevealHolding(true); } });
  button.addEventListener('keyup', () => setRevealHolding(false));
  button.addEventListener('blur', () => setRevealHolding(false));
}
function endRevealControls() {
  revealActive = false;
  setRevealHolding(false);
  document.body.classList.remove('opening-cards', 'reveal-fast');
  $('#resultBack').disabled = false;
  const controls = $('#revealControls');
  if (controls) controls.remove();
}
addEventListener('blur', () => setRevealHolding(false));
document.addEventListener('visibilitychange', () => { if (document.hidden) setRevealHolding(false); });
function syncResultButtons() {
  const r = state.focus;
  if (!r) return;
  $('#favoriteBtn').setAttribute('aria-pressed', isFav(r.char.id));
}

function focusCard(el, on) {
  const others = $$('#resultCards .card3d').filter(x => x !== el);
  others.forEach(o => {
    o.style.transition = 'filter .32s ease, transform .32s ease';
    o.style.filter = on ? 'blur(1.5px) brightness(.6)' : '';
    o.style.transform = on ? 'scale(.95)' : '';
  });
  if (el) {
    el.style.transition = 'transform .46s cubic-bezier(.16,1,.3,1)';
    el.style.transform = on ? 'scale(1.12)' : '';
    el.style.zIndex = on ? 5 : '';
  }
}

function showRarityWord(tier) {
  const w = $('#rarityWord');
  w.className = 'rarity-word r' + tier;
  w.textContent = TIERS[tier].k;
  const chars = M.split(w);
  const tl = new M.Timeline();
  chars.forEach((ch, i) => {
    M.stateOf(ch);
    tl.set(ch, { y: 70, opacity: 0, rx: -80 }, { at: 0 });
    tl.to(ch, { y: 0, opacity: 1, rx: 0 }, { at: 40 + i * 80, dur: 700, ease: 'outExpo' });
  });
  M.stateOf(w);
  tl.set(w, { scale: 1.22 }, { at: 0 });
  tl.to(w, { opacity: 1 }, { at: 0, dur: 140 });
  tl.to(w, { scale: 1 }, { at: 0, dur: 460, ease: 'outExpo' });
  tl.to(w, { scale: .84, opacity: 0 }, { at: tier >= 5 ? 1500 : 1000, dur: 380, ease: 'inCubic' });
  return tl.play();
}

function revealName(root) {
  const h = root.querySelector('.card-name h2');
  const b = root.querySelector('.card-name .rarity');
  const tl = new M.Timeline();
  if (h) {
    M.stateOf(h);
    tl.set(h, {y:10,opacity:0}, {at:0});
    tl.to(h, {y:0,opacity:1}, {at:80,dur:380,ease:'outCubic'});
  }
  if (b) {
    M.stateOf(b);
    tl.set(b, { scale: 0, rz: -40 }, { at: 0 });
    tl.to(b, { scale: 1, rz: 0 }, { at: 240, dur: 560, ease: 'outBack' });
  }
  return tl.play();
}

/* 全屏压暗：只压背景，爆发光（.gl）与卡片（#frame）都在它上面；底部导航一起退到后面 */
function setDim(v, dur = 260) {
  const dim = $('#dim'), dock = $('#dock');
  const tl = new M.Timeline();
  if (dim) { M.stateOf(dim); tl.to(dim, { opacity: v }, { dur, ease: 'outCubic' }); }
  if (dock) { M.stateOf(dock); tl.to(dock, { opacity: v > 0 ? 0.3 : 1 }, { dur, ease: 'outCubic' }); }
  return tl.play();
}
/* 落定扫光：一道斜光扫过卡面，进度写在 --sweep 上（不用 keyframes，手动时钟也能推进） */
function sweepCard(el) {
  const s = el.querySelector('.card-sweep');
  if (!s || REDUCED) return;
  const tl = new M.Timeline();
  M.stateOf(s);
  tl.set(s, { '--sweep': 0 }, { at: 0 });
  tl.to(s, { '--sweep': 1 }, { at: 60, dur: 820, ease: 'inOutCubic' });
  tl.play();
}
/* 皮肤烫金箔：--rot 同样由 Motion 时钟驱动（离开结果页就停） */
let foilJob = null, foilRot = 0;
function startFoilSpin() {
  if (foilJob || REDUCED) return;
  foilJob = dt => {
    foilRot = (foilRot + dt * 0.055) % 360;
    $$('#resultCards .card.skin-foil').forEach(e => e.style.setProperty('--rot', foilRot.toFixed(1) + 'deg'));
  };
  M.pump(foilJob);
}
function stopFoilSpin() { if (foilJob) { M.unpump(foilJob); foilJob = null; } }
/* UR 流光描边：--rot 由同一个时钟驱动，离开结果页就停 */
let urJob = null, urRot = 0;
function startUrSpin() {
  if (urJob || REDUCED) return;
  urJob = dt => {
    urRot = (urRot + dt * 0.036) % 360;
    $$('#resultCards .card3d.r4,#resultCards .card3d.r5').forEach(e => e.style.setProperty('--rot', urRot.toFixed(1) + 'deg'));
  };
  M.pump(urJob);
}
function stopUrSpin() { if (urJob) { M.unpump(urJob); urJob = null; } }
/* 复位本轮演出状态（压暗、流光、大字）；不动上一段的粒子与闪光 */
function resetReveal() {
  setDim(0, 0);
  stopUrSpin();
  stopFoilSpin();
  const word = $('#rarityWord');
  if (word) { word.textContent = ''; word.style.opacity = '0'; }
}
/* 离开结果页：连残留粒子一起收掉 */
function endReveal() {
  endRevealControls();
  resetReveal();
  FX.clear();
  window.GoldEntrance?.clear();
  if (window.SpecialFinish) window.SpecialFinish.unmountAll();
}

async function flipCard(el, r, i, single, quick) {
  const inner=el.querySelector('.card3d-inner'),tier=r.tier,b=el.getBoundingClientRect();
  const cx=b.left+b.width/2,cy=b.top+b.height/2,big=tier>=4,lit=tier>=3;
  const stage=el.closest('.sequence-stage'),special=el.querySelector('.special-card');
  const caption=$('#revealCaption');
  const captionText=()=> r.kind==='new'?'初次相遇 · 已收录':r.kind==='skin'?'新衣装 · 已收录':r.kind==='form'||r.kind==='skinDup'?'新形态 · 已解锁':'再次相遇 · +'+r.gain+' 星屑';
  Object.assign(M.stateOf(inner),{ry:180});M.apply(inner);el.dataset.face='back';
  if(special){
    special.classList.add('craft-pending');
    const seed=(C.CHARS.indexOf(r.char)+1)*2654435761%4294967296;
    const inst=window.SpecialFinish.mount(special,M.now(),r.special,seed,{reduced:REDUCED});
    special._goldInstance=inst;

  }
  stage.dataset.phase='sealed';
  if(!REDUCED)await sleep(100);
  if(!REDUCED){
    stage.dataset.phase='turning';
    const approach=new M.Timeline();approach.to(inner,{ry:94},{dur:big?230:165,ease:'inOutCubic'});
    FX.sfx(tier>=2?'flip':'tick');await approach.play();
    if(big){
      // Only this card's real rarity is hinted, after the common sealed phase.
      stage.dataset.phase='suspense';stage.dataset.tier=tier;
      const pause=tier>=5?460:270;
      FX.charge(tier,cx,cy,pause,tier>=5?.8:.5);
      await sleep(pause);
    }
  }
  const duration=REDUCED?240:big?390:245,frontAt=REDUCED?120:24;
  const tl=new M.Timeline();tl.to(inner,{ry:0},{dur:duration,ease:REDUCED?'inOutCubic':'outCubic'});
  tl.call(()=>{
    el.dataset.face='front';el.classList.add('unveiled');stage.dataset.phase='face';stage.dataset.tier=tier;
    const light=stage.querySelector('.reveal-light');
    if(light&&!REDUCED){const glow=new M.Timeline();glow.set(light,{opacity:0,scale:.8});glow.to(light,{opacity:1,scale:1.1},{dur:180});glow.to(light,{opacity:.42,scale:1},{at:180,dur:950});glow.play();}
    if(caption)caption.innerHTML='<span>'+esc(GAMES[r.char.g].name)+'</span><b>'+esc(captionText())+'</b>';
  },frontAt);
  const flipping=tl.play();await sleep(frontAt);
  if(lit){if(REDUCED)FX.edgeReveal(tier,cx,cy,b.width,b.height,true);else FX.showBurst(tier,cx,cy,tier>=5?1.14:tier>=4?1:.72,tier===3?.6:1,true);}
  if(big&&!REDUCED)M.shake($('#resultCards'),tier>=5?2.8:1.2,240);
  revealName(el);
  if(r.kind==='form'||r.kind==='skinDup')FX.sfx('form');else if(r.kind==='shard')FX.sfx('dup');
  await flipping;
  if(big&&!REDUCED){FX.afterglow(cx,cy,tier,850,b.width,b.height);el.classList.add('landed');sweepCard(el);}
  if(special&&window.SpecialFinish){
    stage.dataset.phase='ur-hold';
    const coat=special._goldInstance?.nativeCoat;
    if(coat?.artPromise&&!coat.artReady){
      if(caption)caption.innerHTML='<span>UR</span><b>正在加载卡面…</b>';
      await Promise.race([coat.artPromise.catch(()=>{}),sleep(6000)]);
    }
    stage.dataset.goldTier=TIERS[tier].k;
    if(caption)caption.innerHTML='<span>'+esc(TIERS[tier].k)+'</span><b>命运已至</b>';
    const transform=()=>{
      stage.dataset.phase='transmuting';stage.dataset.finish='gold';
      if(special._goldInstance)special._goldInstance.revealMs=M.now();
      special.classList.remove('craft-pending');special.classList.add('gold-awakening');
    };
    if(REDUCED){await sleep(160);transform();await sleep(180);}
    else await window.GoldEntrance.play(stage,el,special,transform);
    stage.dataset.phase='craft';special.classList.remove('gold-awakening');
    if(caption)caption.innerHTML='<span>'+esc(TIERS[tier].k)+' · GOLD</span><b class="craft-found">黄金</b>';

  }
  if(r.kind==='skin'){startFoilSpin();if(!REDUCED&&!special)FX.sfx('shimmer');}
}

async function reveal(results, gained, pickers, opts = {}) {
  warmPulls(results);
  $('#resultView').classList.toggle('gold-result',results.some(r=>r.special==='gold'));
  $('#resultCards').innerHTML = '';
  $('#resultView').classList.add('revealing');
  show('result');
  resetReveal();                                    // 上一轮的压暗、流光、大字先收干净
  $('#resultNote').textContent = '';
  if (opts.instant) {
    renderResults(results);
    /* 取证用：直接渲染结算完成态（跳过发牌、期待期与翻牌），用来拍十连落定帧 */
    $$('#resultCards .card3d').forEach((el, i) => {
      const inner = el.querySelector('.card3d-inner');
      M.stateOf(inner);
      inner.__m.ry = 0;
      M.apply(inner);
      el.dataset.face = 'front';
      if (results[i].tier >= 4 && !REDUCED) {
        el.classList.add('landed');
        const s = el.querySelector('.card-sweep');
        if (s) s.style.setProperty('--sweep', '1');
      }
    });
    $('#resultNote').textContent = noteFor(results);
    $('#resultView').classList.remove('revealing');
    mountFinishes(results);
    if (window.PACK3D && PACK3D.ok()) PACK3D.show(false);   // 真实流程里卡包此时已经退场
    urRot = 40;
    startUrSpin();
    return;
  }
  beginRevealControls(results.length);
  startUrSpin();
  $('#resultView').classList.add('sequence-mode');
  $('#favoriteBtn').hidden = $('#shareBtn').hidden = true;
  try {
    await packExit(REDUCED ? 100 : 380);
    const memory=document.createElement('div');memory.className='reveal-memory';memory.id='revealMemory';memory.setAttribute('aria-hidden','true');$('#resultCards').before(memory);
    for (let i = 0; i < results.length; i++) {
      warmPulls(results.slice(i,i+3));
      const r = results[i], c = r.char;
      $('#revealIndex').textContent = String(i + 1).padStart(2, '0');
      $('#revealProgress').style.width = (i / results.length * 100) + '%';
      const face = r.special ? specialFace(c, r.form, r.skin, r.special) : cardFace(c, r.form, r.skin);
      const box = $('#resultCards');
      box.className = 'result-cards single sequence';
      box.innerHTML = '<div class="sequence-stage">' + (i < results.length - 1 ? '<div class="reveal-stack" data-remaining="' + (results.length-i-1) + '" aria-hidden="true"></div>' : '')
        + '<div class="reveal-light" aria-hidden="true"></div><div class="result-one"><div class="result-card-wrap">' + card3d(face, c.r) + '</div></div>'
        + '<p id="revealCaption" class="reveal-caption" aria-live="polite">未揭晓</p></div>';
      const el = box.querySelector('.card3d'), inner = el.querySelector('.card3d-inner');
      Object.assign(M.stateOf(inner), { ry: 180 }); M.apply(inner);
      // Both the CSS face gate and the transform are set before the first paint.
      const enter = new M.Timeline();
      Object.assign(M.stateOf(el), { opacity: 0, y: 28, scale: .94 }); M.apply(el);
      enter.to(el, { opacity: 1, y: 0, scale: 1 }, { dur: REDUCED ? 100 : 300, ease: 'outCubic' });
      FX.sfx('deal');
      await enter.play();
      await sleep(REDUCED ? 80 : 140);
      await flipCard(el, r, i, true, false);
      await sleep(REDUCED ? 260 : (r.special ? 1750 : r.tier >= 5 ? 1050 : r.tier >= 4 ? 750 : 400));
      if(memory){const small=document.createElement('img');small.src=r.special==='gold'&&C.GOLD_CARDS[c.id]?'assets/materials/'+C.GOLD_CARDS[c.id].base:r.skin>=0?imgOfSkin(c,r.skin):imgOf(c,r.form);small.alt='';small.dataset.tier=r.tier;small.dataset.special=String(!!r.special);memory.appendChild(small);}
      const stage=el.closest('.sequence-stage');if(stage)stage.dataset.phase='rest';
      $('#revealProgress').style.width = ((i + 1) / results.length * 100) + '%';
      if (i < results.length - 1) {
        const exit = new M.Timeline();
        exit.to(el, { x: -90, y: 14, rz: -9, opacity: 0, scale: .88 }, { dur: REDUCED ? 100 : 240, ease: 'inCubic' });
        await exit.play();
        FX.clear();
      }
    }
    const preservedCard=results.length===1?$('#resultCards .card3d'):null;
    if (!preservedCard&&window.SpecialFinish) window.SpecialFinish.unmountAll();
    renderResults(results,preservedCard);
    $$('#resultCards .card3d').forEach(faceUp);
    mountFinishes(results);
    const winner=results.reduce((best,r,index)=>{const score=(r.special?10:0)+r.tier;return score>best.score?{score,index}:best;},{score:-1,index:0});
    if(winner.score>=4){const tile=$('#resultCards').querySelector('[data-i="'+winner.index+'"]');if(tile)tile.classList.add('highlight-pull');}
  } finally {
    const memory=$('#revealMemory');if(memory)memory.remove();
    endRevealControls();
    $('#resultView').classList.remove('sequence-mode');
  }
  /* 档案与按钮等到卡片真的落定再淡入：期待期里屏幕上只应该有那一张卡，
     浅色纸面上提前出现白色档案面板会直接抢走主角 */
  $('#resultView').classList.remove('revealing');
  await sleep(240);
  const note = $('#resultNote');
  note.textContent = noteFor(results);
  M.stateOf(note);
  const tl = new M.Timeline();
  tl.set(note, { opacity: 0, y: 8 }, { at: 0 });
  tl.to(note, { opacity: 1, y: 0 }, { dur: 420, ease: 'outExpo' });
  tl.play();
  const newly = C.checkTrophies();
  newly.forEach((t, i) => setTimeout(() => { toast('成就达成：' + t.name); FX.sfx('claim'); }, 400 + i * 500));
  if (gained > 0) {
    setTimeout(() => {
      FX.sfx('level');
      openDialog('升级！', '<div class="stack"><p>升到 <b>Lv.' + C.save.level.lv + '</b>'
        + (pickers > 0 ? '，获得自选卡包机会 ×' + pickers + '（每升 ' + C.PICKER_EVERY + ' 级一次）' : '') + '。</p>'
        + (C.save.level.lv >= C.BATCH_UNLOCK_LEVEL && C.save.level.lv - gained < C.BATCH_UNLOCK_LEVEL ? '<p>已解锁连抽：主页可以直接连开 10 包。</p>' : '')
        + '<div class="btn-row"><button type="button" class="btn primary small" id="lvOk">好</button>'
        + (C.save.pickers > 0 ? '<button type="button" class="btn ghost small" id="lvPick">去自选卡包</button>' : '') + '</div></div>', root => {
          root.querySelector('#lvOk').addEventListener('click', closeDialog);
          const c = root.querySelector('#lvPick');
          if (c) c.addEventListener('click', () => { closeDialog(); openPicker(); });
        });
    }, 700);
  }
  startUrSpin();
  renderHome();
  refreshBadge();
}

function noteFor(results) {
  if (results.length === 1) {
    const r = results[0];
    if (r.kind === 'skin') {
      const extra = r.formStep === 'new' ? '，同时解锁角色本体'
        : (r.formStep === 'up' && r.char.fm[r.form] ? '，同时解锁 ' + r.char.fm[r.form][0] : '');
      return '新皮肤：' + r.char.sk[r.skin][0] + extra;
    }
    if (r.kind === 'skinDup') return '重复皮肤，同时解锁 ' + (r.char.fm[r.form] ? r.char.fm[r.form][0] : '形态');
    if (r.kind === 'new') return '新收录！';
    if (r.kind === 'form') return '解锁形态：' + r.char.fm[r.form][0];
    return '已满形态，转化为 ' + r.gain + ' 星屑';
  }
  const n = results.filter(r => r.kind === 'new').length;
  const k = results.filter(r => r.kind === 'skin').length;
  const f = results.filter(r => r.kind === 'form' || r.kind === 'skinDup').length;
  const s = results.reduce((a, r) => a + (r.kind === 'shard' ? r.gain : 0), 0);
  const parts = [];
  if (n) parts.push('新收录 ' + n + ' 张');
  if (k) parts.push('新皮肤 ' + k + ' 件');
  if (f) parts.push('解锁形态 ' + f + ' 次');
  if (s) parts.push('重复转化 ' + s + ' 星屑');
  if (!parts.length) parts.push('点开任意卡片查看详情、收藏或生成礼物码');
  return parts.join(' · ');
}

/* ---------- 图鉴 ---------- */
function binderCard(c) {
  const o = owned(c.id);
  const lock = o === undefined;
  const form = lock ? 0 : o;
  const extra = c.fm.length > 1 ? ' · ' + (lock ? 0 : form + 1) + '/' + c.fm.length : '';
  const sk = c.sk || [];
  const skExtra = sk.length ? ' · 皮肤 ' + C.ownedSkins(c.id).length + '/' + sk.length : '';
  /* 特殊副本：这一栏是特殊卡价值的落点 —— 同角色可以同时有普通版与多种材质版，
     收藏册上看得见「我拿到过哪几种材质」 */
  const sp = window.SpecialFinish?SpecialFinish.counts(C.save.sp&&C.save.sp[c.id]):null;
  const spList = sp ? Object.keys(sp).filter(k => sp[k] > 0 && window.SpecialFinish && window.SpecialFinish.FINISHES[k]) : [];
  const spHTML = spList.length
    ? '<span class="binder-sp" title="' + esc(spList.map(k => (window.SpecialFinish ? window.SpecialFinish.FINISHES[k].name : k)).join('、')) + '">'
      + spList.filter(k => window.SpecialFinish && window.SpecialFinish.FINISHES[k]).map(k => '<i class="sp-chip" data-fin="' + esc(k) + '">' + esc(window.SpecialFinish ? window.SpecialFinish.FINISHES[k].short : k) + '</i>').join('')
      + '</span>'
    : '';
  return '<div class="binder-card r' + c.r + (lock ? ' locked' : '') + '">'
    + '<button type="button" class="binder-open" data-id="' + esc(c.id) + '">'
    + '<div class="binder-thumb"><img src="' + esc(sp?.gold&&C.GOLD_CARDS[c.id]?'assets/materials/'+C.GOLD_CARDS[c.id].base:imgOf(c, form)) + '" alt="" loading="lazy"></div>'
    + '<div class="binder-meta"><strong title="' + esc(c.n) + '">' + esc(nameParts(c).name) + '</strong>' + (nameParts(c).edition ? '<span class="binder-edition">' + esc(nameParts(c).edition) + '</span>' : '') + '<small>' + esc(GAMES[c.g].name) + extra + skExtra + '</small>' + spHTML + '</div></button>'
    + '<span class="rarity binder-grade r' + c.r + '">' + TIERS[c.r].k + '</span>'
    + '<button type="button" class="binder-fav" data-fav="' + esc(c.id) + '" aria-pressed="' + isFav(c.id) + '" aria-label="收藏">' + ico('heart') + '</button></div>';
}

function renderBinder() {
  const b = state.binder;
  const own = C.save.own;
  const formTotal = CHARS.reduce((s, c) => s + c.fm.length, 0);
  const formGot = CHARS.reduce((s, c) => s + (own[c.id] !== undefined ? own[c.id] + 1 : 0), 0);
  $('#binderCounts').textContent = '已收录 ' + C.ownedCount() + ' / ' + CHARS.length + ' · 形态 ' + formGot + ' / ' + formTotal + ' · 皮肤 ' + C.skinCount() + ' / ' + C.skinTotal();
  $$('#binderTabs button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.mode === b.mode)));
  const isSets = b.mode === 'sets';
  $('#binderFilters').hidden = isSets;
  $('#tierFilter').hidden = isSets;
  $('#binderPager').hidden = true;
  if (isSets) { renderSets(); return; }

  const gsel = $('#binderGame');
  if (gsel.options.length !== GAMES.length + 1) {
    gsel.innerHTML = '<option value="-1">全部游戏</option>' + GAMES.map((g, i) => '<option value="' + i + '">' + esc(g.name) + '（' + g.count + '）</option>').join('');
  }
  gsel.value = String(b.game);
  const ssel = $('#binderSort');
  if (!ssel.options.length) {
    ssel.innerHTML = [['rare_desc', '稀有度从高到低'], ['rare_asc', '稀有度从低到高'], ['name', '名称'], ['year_asc', '上线从早到晚']]
      .map(([v, n]) => '<option value="' + v + '">' + n + '</option>').join('');
  }
  ssel.value = b.sort;
  $('#binderSearch').value = b.q;

  let list = b.mode === 'fav' ? CHARS.filter(c => isFav(c.id)) : CHARS.slice();
  if (b.game >= 0) list = list.filter(c => c.g === b.game);
  /* 「只显示已解锁」开关：默认开。档位计数按**过滤后**的列表算，
     这样档位按钮上的数字和实际显示的卡片数对得上 */
  const ownBtn = $('#binderOnlyOwned');
  if (ownBtn) {
    ownBtn.setAttribute('aria-pressed', b.onlyOwned ? 'true' : 'false');
    ownBtn.textContent = b.onlyOwned ? '只看已解锁' : '显示全部';
  }
  if (b.onlyOwned && b.mode !== 'fav') list = list.filter(c => owned(c.id) !== undefined);
  const tierCount = [0, 0, 0, 0, 0, 0];
  list.forEach(c => { tierCount[c.r]++; });
  $('#tierFilter').innerHTML = '<button type="button" data-tier="-1" aria-pressed="' + (b.tier < 0) + '">全部</button>'
    + TIERS.map((t, i) => '<button type="button" class="r' + i + '" data-tier="' + i + '" aria-pressed="' + (b.tier === i) + '">' + t.k + ' ' + tierCount[i] + '</button>').join('');
  if (b.tier >= 0) list = list.filter(c => c.r === b.tier);
  if (b.q) {
    const q = b.q.toLowerCase();
    list = list.filter(c => c.n.toLowerCase().includes(q) || c.nj.toLowerCase().includes(q) || c.ne.toLowerCase().includes(q) || GAMES[c.g].name.toLowerCase().includes(q));
  }
  const cmp = {
    rare_desc: (a, z) => z.r - a.r || a.n.localeCompare(z.n, 'zh'),
    rare_asc: (a, z) => a.r - z.r || a.n.localeCompare(z.n, 'zh'),
    name: (a, z) => a.n.localeCompare(z.n, 'zh'),
    year_asc: (a, z) => (a.y || 9999) - (z.y || 9999) || a.n.localeCompare(z.n, 'zh'),
  }[b.sort] || ((a, z) => z.r - a.r);
  list.sort(cmp);
  const per = 48;
  const pages = Math.max(1, Math.ceil(list.length / per));
  b.page = Math.min(b.page, pages - 1);
  const slice = list.slice(b.page * per, b.page * per + per);
  $('#binderList').innerHTML = slice.map(binderCard).join('') || '<p class="empty">' + (b.mode === 'fav' ? '还没有收藏的角色' : '没有符合条件的角色') + '</p>';
  const pager = $('#binderPager');
  pager.hidden = pages <= 1;
  pager.innerHTML = '<button type="button" id="pgPrev"' + (b.page <= 0 ? ' disabled' : '') + '>' + ico('chev-l') + '</button><span>' + (b.page + 1) + ' / ' + pages + '</span><button type="button" id="pgNext"' + (b.page >= pages - 1 ? ' disabled' : '') + '>' + ico('chev-r') + '</button>';
  staggerIn($$('#binderList .binder-card'));
}

function staggerIn(els) {
  if (!els.length) return;
  const tl = new M.Timeline();
  els.slice(0, 24).forEach((el, i) => {
    M.stateOf(el);
    tl.set(el, { opacity: 0, y: 14 }, { at: 0 });
    tl.to(el, { opacity: 1, y: 0 }, { at: i * 18, dur: 420, ease: 'outExpo' });
  });
  tl.play();
}

function renderSets() {
  $('#binderList').innerHTML = GAMES.map((g, i) => {
    const p = C.gameProgress(i);
    const sp = C.skinProgress(i);
    const open = !!state.binder.open[i];
    const people = open ? '<div class="set-people">' + C.GAME_CHARS[i].map(c => {
      const got = owned(c.id) !== undefined;
      return '<button type="button" class="set-person' + (got ? '' : ' missing') + '" data-id="' + esc(c.id) + '">' + esc(c.n) + '<em>' + (got ? TIERS[c.r].k : '未获得') + '</em></button>';
    }).join('') + '</div>' : '';
    return '<div class="set-card"><button type="button" data-set="' + i + '" aria-expanded="' + open + '">'
      + '<div class="set-top"><span>' + esc(g.name) + '</span><span>' + p.got + ' / ' + p.total + (sp.total ? ' · 皮肤 ' + sp.got + '/' + sp.total : '') + '</span></div>'
      + '<div class="set-bar"><i style="width:' + (p.total ? p.got / p.total * 100 : 0) + '%"></i></div>'
      + '<div class="set-label"><span>' + esc(g.ladder.join(' · ')) + '</span><span>' + (open ? '收起' : '展开名单') + '</span></div>'
      + '</button>' + people + '</div>';
  }).join('');
}

/* ---------- 成就 ---------- */
function rewardText(rw) {
  if (!rw) return '—';
  const parts = [];
  if (rw.shards) parts.push(rw.shards + ' 星屑');
  if (rw.pack) parts.push(C.packKind(rw.pack).name + ' ×' + C.packCards(rw.pack));
  if (rw.picker) parts.push('自选卡包 ×' + rw.picker);
  return parts.join(' + ') || '—';
}
function rewardSumText(sum) {
  const parts = [];
  if (sum.shards) parts.push(sum.shards + ' 星屑');
  for (const k in sum.packs) parts.push(C.packKind(k).name + ' ×' + sum.packs[k]);
  if (sum.picker) parts.push('自选卡包 ×' + sum.picker);
  return parts.join(' + ') || '—';
}
function renderTrophy() {
  const items = C.TROPHIES.map(t => ({ t, st: C.trophyState(t) }));
  const done = items.filter(x => x.st.done).length;
  const claimable = items.filter(x => x.st.done && !x.st.claimed).length;
  $('#trophyCounts').textContent = '已达成 ' + done + ' / ' + items.length + (claimable ? ' · 可领奖 ' + claimable : '');
  const all = $('#claimAllBtn');
  if (all) { all.hidden = !claimable; all.textContent = claimable > 1 ? '一键领取 ' + claimable + ' 项' : '领取奖励'; }
  const cats = [];
  items.forEach(({ t }) => { if (!cats.includes(t.cat)) cats.push(t.cat); });
  $('#trophyList').innerHTML = cats.map(cat => '<h3 class="sub-head">' + esc(cat) + '</h3>'
    + items.filter(x => x.t.cat === cat).map(({ t, st }) => '<div class="trophy-item' + (st.done ? ' done' : '') + (st.done && !st.claimed ? ' claimable' : '') + '">'
      + '<div class="trophy-ico">' + ico(t.icon) + '</div>'
      + '<div class="trophy-body"><b>' + esc(t.name) + '</b><small>' + esc(t.desc) + '</small>'
      + '<small class="trophy-reward">奖励：' + esc(rewardText(t.reward)) + '</small></div>'
      + '<div class="trophy-prog">' + (st.done
        ? (st.claimed ? '已领取' : '<button type="button" class="claim" data-ach="' + esc(t.id) + '">领取</button>')
        : '<span class="trophy-bar"><i style="width:' + Math.min(100, st.cur / st.target * 100) + '%"></i></span>'
          + '<span class="trophy-num">' + st.cur + ' / ' + st.target + '</span>') + '</div></div>').join('')).join('');
  staggerIn($$('#trophyList .trophy-item'));
}

/* ---------- 市场 ---------- */
let lastSlot = '';
function renderMarket() {
  const m = C.marketState();
  lastSlot = m.slot;
  const baseCd = C.baseLeft(m);
  const goldOk = !C.goldTaken(m);
  const fBase = packFace('base:' + C.BASE_GIFT_N, 'sm'), fGold = packFace('protagonist:1', 'sm');
  $('#marketFree').innerHTML =
    '<div class="offer"><div class="offer-pack r1' + (fBase.art ? ' has-art' : '') + '">' + fBase.html + '</div>'
    + '<div class="offer-side"><div class="offer-name">基础万象包 ×' + C.BASE_GIFT_N + '</div>'
    + '<div class="offer-note" id="baseNote">' + (baseCd ? '冷却中 ' + fmt(baseCd) : '免费领取') + '</div></div>'
    + '<button type="button" class="claim" id="claimBase"' + (baseCd ? ' disabled' : '') + '>' + (baseCd ? fmt(baseCd) : '领取') + '</button></div>'
    + '<div class="offer"><div class="offer-pack r5' + (fGold.art ? ' has-art' : '') + '">' + fGold.html + '</div>'
    + '<div class="offer-side"><div class="offer-name">命运主角包 ×1</div>'
    + '<div class="offer-note">' + (goldOk ? '已达成 ' + C.goldNeed(m) + ' 级' : '达到 ' + C.goldNeed(m) + ' 级可领（当前 ' + C.save.level.lv + ' 级）') + '</div></div>'
    + '<button type="button" class="claim" id="claimGold"' + (goldOk ? '' : ' disabled') + '>' + (goldOk ? '领取' : '未达成') + '</button></div>';
  $('#marketGrid').innerHTML = m.offers.map((key, i) => {
    const kd = C.packKind(key);
    const taken = m.claimed.includes(i);
    const f = packFace(key, 'sm');
    return '<div class="offer r' + kindTier(kd) + '"><div class="offer-pack' + (f.art ? ' has-art' : '') + '">' + f.html + packGrade(kd) + '</div>'
      + '<div class="offer-name">' + esc(kd.name) + '</div><div class="offer-note">×' + C.packCards(key) + ' 张</div>'
      + '<button type="button" class="claim" data-offer="' + i + '"' + (taken ? ' disabled' : '') + '>' + (taken ? '已领取' : '领取') + '</button></div>';
  }).join('');
  $('#marketExchange').innerHTML = C.EXCHANGE.map((it, i) => '<div class="exchange-row"><span>' + esc(it.name) + '</span><b>' + it.cost + ' 星屑</b>'
    + '<button type="button" class="claim" data-ex="' + i + '"' + (C.save.shards < it.cost ? ' disabled' : '') + '>兑换</button></div>').join('')
    + '<p class="mini-note">抽到已满形态的角色会转化为星屑，可在这里换卡包。</p>';
  tickMarket();
}
function tickMarket() {
  if (state.tab !== 'market') return;
  const m = C.marketState();
  if (m.slot !== lastSlot) { renderMarket(); return; }
  const left = C.SHELF_INTERVAL - (Date.now() % C.SHELF_INTERVAL);
  $('#marketTimer').textContent = '货架 ' + fmt(left) + ' 后刷新 · 星屑 ' + C.save.shards;
  const cd = C.baseLeft(m);
  const btn = $('#claimBase');
  if (btn) {
    btn.disabled = !!cd;
    btn.textContent = cd ? fmt(cd) : '领取';
    const note = $('#baseNote');
    if (note) note.textContent = cd ? '冷却中 ' + fmt(cd) : '免费领取';
  }
}

/* ---------- 礼物 ---------- */
/* 清除存档：两次确认，两个不同的按钮，一个页面停留超过 8 秒才让第二次可点。
   不用 window.confirm —— 原生弹窗在 WebView 里样式突兀，而且拦不住误触。 */
let clearArmed = 0;
function openClearDialog() {
  openDialog('清除存档', '<div class="stack danger-stack">'
    + '<p><b>这一步会清空本机的全部收藏数据。</b></p>'
    + '<ul class="danger-list"><li>已收录的角色与形态</li><li>已解锁的皮肤</li><li>特殊卡副本</li><li>星屑、等级、经验与自选次数</li><li>卡包、礼物码与成就</li></ul>'
    + '<p class="dim-note">存档只存在这台设备上，无法恢复。建议先在图鉴里用「导出存档」留一份备份。</p>'
    + '<p class="dim-note">清除后可重新领取「八酱的礼物」和 20 次 FGO 十连赠礼。</p>'
    + '<div class="dialog-actions"><button type="button" class="btn ghost" id="clearCancel">取消</button>'
    + '<button type="button" class="btn danger" id="clearStep1">继续</button></div>'
    + '</div>', root => {
    root.querySelector('#clearCancel').addEventListener('click', closeDialog);
    root.querySelector('#clearStep1').addEventListener('click', () => {
      /* 第一次确认之后再问一次：这一步是真删 */
      openDialog('再次确认', '<div class="stack danger-stack">'
        + '<p>真的要清除全部存档吗？<b>已收录的 ' + Object.keys(C.save.own).length + ' 个角色将不再保留。</b></p>'
        + '<div class="dialog-actions"><button type="button" class="btn ghost" id="clearStep2Cancel">我再想想</button>'
        + '<button type="button" class="btn danger solid" id="clearStep2">确认清除</button></div>'
        + '</div>', r2 => {
        r2.querySelector('#clearStep2Cancel').addEventListener('click', closeDialog);
        r2.querySelector('#clearStep2').addEventListener('click', () => {
          C.resetSave();
          C.claimWelcomeGift();
          C.claimFgoGoldGift();
          closeDialog();
          toast('存档已清除');
          state.results = [];
          show('home');
          renderHome();
          refreshBadge();
          showStartupGifts();
        });
      });
    });
  });
}

/* 特殊卡总览：把 8 种材质的收集进度摊开。
   特殊卡不提高任何稀有度出现率，它靠「可见的收集进度」产生价值感 ——
   不做这个面板，玩家只会觉得「换了层皮」。 */
function openSpecialOverview() {
  if (!window.SpecialFinish) return;
  const FIN = window.SpecialFinish.FINISHES;
  const ids = window.SpecialFinish.FINISH_IDS;
  const sp=Object.fromEntries(Object.entries(C.save.sp||{}).map(([id,raw])=>[id,SpecialFinish.counts(raw)]));
  const total = ids.reduce((a, id) => a + Object.values(sp).reduce((x, v) => x + (v[id] || 0), 0), 0);
  const got = ids.filter(id => Object.values(sp).some(v => (v[id] || 0) > 0));
  const rows = ids.map(id => {
    const n = Object.values(sp).reduce((x, v) => x + (v[id] || 0), 0);
    const have = n > 0;
    return '<div class="sp-ov-row' + (have ? ' got' : '') + '">'
      + '<span class="sp-ov-name">' + esc(FIN[id].name) + '</span>'
      + '<span class="sp-ov-bar"><i style="width:' + Math.min(100, n * 10) + '%"></i></span>'
      + '<span class="sp-ov-n">' + (have ? n + ' 张' : '未获得') + '</span></div>';
  }).join('');
  openDialog('特殊卡', '<div class="stack">'
    + '<p class="dim-note">先抽原卡，再以 1/20 的概率觉醒为对应黄金卡，不限原卡稀有度。'
    + '目前收录 FGO ' + Object.keys(C.GOLD_CARDS).length + ' 位已通过的默认形态黄金卡。重复黄金会随机替换为同游戏中尚未获得的黄金卡；全部集齐后保留重复黄金。普通卡与黄金副本分别收藏。</p>'
    + '<div class="sp-ov-total"><b>' + total + '</b><span>张特殊卡 · ' + got.length + ' / ' + ids.length + ' 种材质</span></div>'
    + '<div class="sp-ov-list">' + rows + '</div>'
    + '</div>');
}

function renderGift() {
  const left = C.giftLeft();
  $('#giftCounts').textContent = (left > 0 ? '冷却中 ' + fmt(left) : '可以兑换') + ' · 星屑 ' + C.save.shards;
}
function tickGift() {
  if (state.tab !== 'gift') return;
  const left = C.giftLeft();
  $('#giftCounts').textContent = (left > 0 ? '冷却中 ' + fmt(left) : '可以兑换') + ' · 星屑 ' + C.save.shards;
}
/* 主页的免费包入口跟着冷却走，不用等用户回来刷新 */
function tickHome() {
  if (state.tab !== 'home') return;
  const b = $('#toMarketBtn');
  if (!b) return;
  const t = homeActionLabel();
  if (b.textContent !== t) b.textContent = t;
}
function openGiftDialog(c, form, skin) {
  const code = C.encodeGift(c.id);
  if (!code) { toast('生成失败'); return; }
  const html = '<div class="stack"><p>把下面这串密封码发给朋友，对方在「礼物」页兑换就能收到同款卡包。</p>'
    + '<div class="code-box" id="giftCode">' + esc(code) + '</div>'
    + '<div class="btn-row"><button type="button" class="btn ghost small" id="copyCode">复制</button>'
    + '<button type="button" class="btn primary small" id="makeShare">生成分享图</button></div>'
    + '<div class="share-preview" id="sharePreview"></div></div>';
  openDialog('礼物码', html, root => {
    root.querySelector('#copyCode').addEventListener('click', () => {
      const done = () => toast('已复制');
      const fail = () => toast('复制失败，请手动选中复制');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, fail);
      else fail();
    });
    root.querySelector('#makeShare').addEventListener('click', async () => {
      const box = root.querySelector('#sharePreview');
      box.textContent = '生成中…';
      try {
        const cv = await window.Share.make(c, form, code, skin);
        const url = cv.toDataURL('image/png');
        box.innerHTML = '<img src="' + url + '" alt="分享图"><a class="btn ghost small" href="' + url + '" download="二游万象-' + esc(c.n) + '.png">保存图片</a>';
      } catch (e) {
        box.textContent = '生成失败：' + (e && e.message ? e.message : e);
      }
    });
  });
}

/* ---------- 弹窗：概率、自选、设置 ---------- */
function openOdds() {
  const s = C.save;
  const cell = v => '<span class="odds-n' + (v ? '' : ' zero') + '">' + (v ? v.toFixed(1) : '—') + '</span>';
  const row = kd => {
    const w = C.tierWeights(kd);
    const total = w.reduce((a, b) => a + b, 0) || 1;
    const cells = w.map(v => cell(Math.round(v / total * 1000) / 10)).join('');
    return '<div class="odds-row"><span class="odds-name"><i class="odds-t t' + kd.tier + '">' + ROMAN[kd.tier] + '</i>' + esc(kd.name) + '</span>' + cells + '</div>';
  };
  const baseKeys = ['base', 'rare', 'superRare', 'gold', 'protagonist', 'ten'];
  const gameKeys = Object.keys(C.PACK_KINDS).filter(k => C.PACK_KINDS[k].game != null);
  const head = '<div class="odds-head"><span>卡包</span>' + TIERS.map((t, i) => '<span class="rarity r' + i + '">' + t.k + '</span>').join('') + '</div>';
  const cover = GAMES.map((g, i) => {
    const t = C.GAME_TIERS[i];
    const pity = C.pityFor(C.PACK_KINDS['game' + i]);
    return g.short + ' ' + (t.length === 6 ? '六档齐全' : t.map(x => TIERS[x].k).join('/'))
      + '（保底 SSR ' + pity.ssr + '/' + C.PITY_SSR_EVERY + '，UR ' + pity.ur + '/' + C.PITY_UR_EVERY + '）';
  }).join(' · ');
  const html = '<div class="stack"><p><b>Lv.' + s.level.lv + '</b> · 经验 ' + s.level.exp + ' / ' + C.expNeed(s.level.lv)
    + (s.level.lv < C.BATCH_UNLOCK_LEVEL ? ' · ' + C.BATCH_UNLOCK_LEVEL + ' 级解锁连抽' : ' · 已解锁连抽') + '</p>'
    + '<p>卡包正面的罗马数字是<b>包本身的档次</b>（Ⅰ 基础 → Ⅴ 主角），不代表能开到的品质。综合包六档都可能出现；<b>游戏专属包只出本作角色</b>，各作概率见下表。</p>'
    + '<p>表里是<b>自然概率</b>：不含保底时的每张概率。保底：最多 ' + C.PITY_SSR_EVERY + ' 抽必出 SSR 及以上，最多 ' + C.PITY_UR_EVERY + ' 抽必出 UR。单位是「张」，十连按 10 张计算。</p>'
    + '<p class="mini-note">保底是额外的一层，所以长期实际的 SSR+ 命中率会高于表里的自然概率 —— 两个数不是一回事，别混着看。</p>'
    + '<h4 class="odds-cap">基础卡包</h4>' + head + baseKeys.map(k => row(C.PACK_KINDS[k])).join('')
    + '<h4 class="odds-cap">游戏专属包 · 100% 本作</h4>' + head + gameKeys.map(k => row(C.PACK_KINDS[k])).join('')
    + '<p class="mini-note">专属包仅在本作实际收录的档位内分配概率，缺档显示“—”，不会抽到其他游戏的卡。'
    + '各专属包分别累计保底，与综合包互不影响。原作无分级的卡拉彼丘按角色等概率抽取；UR 是本应用统一展示等级，不代表原作分级。</p>'
    + '<p class="mini-note">专属包每张获得 ' + C.GAME_CARD_REWARD + ' 经验，满形态后的重复卡转化为 ' + C.GAME_CARD_REWARD + ' 星屑；综合包仍按稀有度奖励。各作收录档位与保底进度：' + esc(cover) + '。</p>'
    + '<p class="mini-note">综合包当前保底计数：SSR ' + s.pity.ssr + ' / ' + C.PITY_SSR_EVERY + '，UR ' + s.pity.ur + ' / ' + C.PITY_UR_EVERY
    + '。重复抽到的角色会逐级解锁形态，满形态后再抽到才转化为星屑。</p>'
    + '<p class="mini-note">黄金自然概率＝该包抽出对应原卡的概率 × 1/20，不限原卡稀有度。先抽原卡，再判定黄金；只有已通过的黄金卡面参与。'
    + '当前黄金池为 FGO ' + Object.keys(C.GOLD_CARDS).length + ' 位默认形态。重复黄金随机替换为同游戏中尚未获得的黄金卡；集齐后保留重复黄金。进阶形态和皮肤不套用黄金卡面。可在图鉴的「特殊卡」里查看收藏。</p></div>';
  openDialog('等级与概率', html);
}
function openPicker() {
  const left = C.save.pickers || 0;
  if (left <= 0) { toast('暂时没有自选机会'); return; }
  const N = C.PICKER_N;
  const kinds = C.pickerKinds();
  const picked = {};
  let total = 0;
  const html = () => '<div class="stack"><p>每升 ' + C.PICKER_EVERY + ' 级获得一次自选机会：任选 <b>' + N + '</b> 个卡包。</p>'
    + '<p>剩余机会 <b>' + left + '</b> · 已选 <b>' + total + ' / ' + N + '</b></p>'
    + '<div class="picker-grid">' + kinds.map(k => {
      const n = picked[k.key] || 0, f = packFace(k.key);
      return '<button type="button" class="picker-item r' + kindTier(C.packKind(k.key)) + (f.art ? ' has-art' : '') + (n ? ' on' : '') + '" data-key="' + esc(k.key) + '">'
        + f.html + '<em>' + esc(k.name) + '</em><b>' + (n ? '×' + n : '选') + '</b></button>';
    }).join('') + '</div>'
    + '<div class="btn-row"><button type="button" class="btn ghost small" id="pkClear">清空</button>'
    + '<button type="button" class="btn primary" id="pkOk"' + (total === N ? '' : ' disabled') + '>确认领取</button></div>'
    + '<p class="mini-note">同一种卡包可以重复选。</p></div>';
  const mount = root => {
    root.querySelectorAll('.picker-item').forEach(b => b.addEventListener('click', () => {
      if (total >= N) { toast('已经选满 ' + N + ' 个'); return; }
      const k = b.dataset.key;
      picked[k] = (picked[k] || 0) + 1;
      total++;
      root.innerHTML = html();
      mount(root);
    }));
    root.querySelector('#pkClear').addEventListener('click', () => {
      for (const k in picked) delete picked[k];
      total = 0;
      root.innerHTML = html();
      mount(root);
    });
    root.querySelector('#pkOk').addEventListener('click', () => {
      const list = [];
      for (const k in picked) for (let i = 0; i < picked[k]; i++) list.push(k);
      if (!C.claimPicker(list)) { toast('领取失败'); return; }
      FX.sfx('claim');
      toast('已领取 ' + N + ' 个卡包');
      closeDialog();
      renderHome();
      refreshBadge();
    });
  };
  openDialog('自选卡包', html(), mount);
}
/* ---------- 数据来源与透明性声明 ---------- */
const NOTICE_KEY = 'wanxiang.notice.v1';
let noticeShown = false;
function noticeSeen() {
  if (noticeShown) return true;
  try { return localStorage.getItem(NOTICE_KEY) === '1'; } catch (e) { return false; }
}
function markNoticeSeen() {
  noticeShown = true;
  try { localStorage.setItem(NOTICE_KEY, '1'); } catch (e) { /* 存储不可用时只在本会话生效 */ }
}
function noticeHTML() {
  const games = (D.games || []).map(g =>
    '<li><b>' + esc(g.name) + '</b><span>' + esc(String(g.src).replace(/^https?:\/\//, '')) + '</span></li>').join('');
  return '<div class="notice">'
    + '<p class="notice-lead">这是一个支持<strong>下载后离线游玩</strong>的二游角色收藏夹。下面把来源和做法一次说清：</p>'
    + '<h4>数据来源</h4>'
    + '<ul class="notice-list">' + games + '</ul>'
    + '<p class="notice-note">角色名、稀有度（按原作星级映射，各作最高档统一 UR）、立绘与资料均整理自上面的公开 wiki。卡片里的六维「资料热度指标」是<strong>同一游戏内的相对值，不是官方实力设定</strong>。本应用非官方，与各游戏版权方无关，立绘版权归各自权利人所有，仅供本地收藏展示。</p>'
    + '<h4>灵感来源</h4>'
    + '<p class="notice-note">「原卡工艺」直接在原有卡面上模拟整卡金属、局部珠光、镭射和光油等材质，原始图片文件保持不变，可随时查看原画。「版式」和「主题」均为展示偏好，不增加抽取类型、不消耗收藏副本。</p>'
    + '<p class="notice-note">场景及收藏卡装饰为 AI 生成的通用美术，并非游戏官方场景。角色原画继续保留；FGO 黄金卡采用已验收的完整重绘卡面及配套法线，可切换查看原画。特殊卡仅黄金一种，动态光泽是屏幕近似重光照。</p>'
    + '<p class="notice-note">界面与交互参考 <a href="https://canaangame1.ok.kimi.link/" target="_blank" rel="noopener">canaangame1.ok.kimi.link</a>。卡包的形状、星形徽记和装饰排版也参考了提供的设计图，并在应用中重新绘制。</p>'
    + '<h4>透明性</h4>'
    + '<ul class="notice-list plain">'
    + '<li><b>不申请任何系统权限</b>：Android 版清单里没有一条 uses-permission。</li>'
    + '<li><b>本机存档</b>：联网下载网页与图片，下载完成后可离线使用；收藏存档不上传。资料链接由浏览器打开。</li>'
    + '<li><b>存档明文</b>：以纯文本 JSON 存在本机存储，「导出存档」可直接打开查看、复制或迁移，没有任何加密或混淆。</li>'
    + '<li><b>资源明文</b>：应用内网页资源与角色图片全部明文打包，可直接解包查看。</li>'
    + '<li><b>签名只防篡改</b>：自签名调试证书，仅用于保证安装包没被改过。</li>'
    + '</ul></div>';
}
function openNotice() {
  const html = noticeHTML() + '<div class="btn-row"><button type="button" class="btn primary" id="noticeOk">知道了</button></div>';
  openDialog('数据来源与透明性声明', html, root => {
    root.querySelector('#noticeOk').addEventListener('click', () => { markNoticeSeen(); closeDialog(); });
  });
}
function openReleaseNotes() {
  openDialog('更新日志 · 1.4.2', '<div class="notice">'
    + '<p class="mini-note">2026年12月10日</p>'
    + '<p class="notice-lead"><strong>目前仅 FGO 拥有特殊卡，且只有黄金一种；其他 IP 暂未开放特殊卡。</strong></p>'
    + '<ul class="notice-list plain">'
    + '<li>主动清除或重置存档后，可重新领取八酱赠礼和 20 次 FGO 十连赠礼；普通刷新不会重复领取。</li>'
    + '<li>黄金池更新为 312 张人工通过卡面，待返工 7 张暂不开放。</li>'
    + '<li>独立更新赠礼：20 次 FGO 十连，共 200 抽；与「八酱的礼物」分别领取。</li>'
    + '<li>在原卡基础上独立以 1/20 判定黄金；重复黄金随机换为同游戏未获得的黄金卡，集齐后保留重复。</li>'
    + '<li>新增 FGO 黄金卡及专属出场演出。</li>'
    + '<li>新玩家首次可领取「八酱的礼物」：20 个 FGO 卡包。</li>'
    + '<li>所有种类卡包支持连开，2 级解锁。</li>'
    + '<li>优化开包动画、卡片尺寸与多卡排版。</li><li>网页版精简为 13 个 IP，支持下载后离线游玩。</li></ul>'
    + '<div class="btn-row"><button type="button" class="btn ghost small" id="releaseBack">返回设置</button></div></div>', root => {
      root.querySelector('#releaseBack').addEventListener('click', openSettings);
    });
}
function openSettings() {
  const html = '<div class="stack">'
    + '<label class="settings-row"><span>音效</span><input type="checkbox" id="setSound"' + (C.save.settings.sound ? ' checked' : '') + '></label>'
    + '<div class="btn-row"><button type="button" class="btn ghost small" id="expBtn">导出存档</button>'
    + '<button type="button" class="btn ghost small" id="impBtn">导入存档</button>'
    + '<button type="button" class="btn ghost small" id="resetBtn">重置存档</button>'
    + '<button type="button" class="btn ghost small" id="noticeBtn">数据来源与声明</button><button type="button" class="btn ghost small" id="ownedGoldBtn">已获得黄金卡</button>'
    + '<button type="button" class="btn ghost small" id="releaseNotesBtn">更新日志 · 1.4.2</button></div>'
    + '<textarea id="saveBox" class="save-box" rows="4" placeholder="导出后存档会显示在这里；导入时把存档粘贴到这里再点「导入存档」"></textarea>'
    + '<p class="mini-note">角色资料来自各游戏中文维基。六维为资料热度指标（同游戏内相对值），不是官方实力设定。立绘版权归各自权利人所有，仅供本地收藏展示。<br>网页版联网下载资源，存档保存在当前浏览器——详见「数据来源与声明」。</p></div>';
  openDialog('设置', html, root => {
    const box = root.querySelector('#saveBox');
    root.querySelector('#setSound').addEventListener('change', e => {
      C.save.settings.sound = e.target.checked;
      C.persist();
      FX.setSound(e.target.checked);
    });
    root.querySelector('#expBtn').addEventListener('click', () => { box.value = C.exportSave(); box.select(); toast('已导出，可复制保存'); });
    root.querySelector('#noticeBtn').addEventListener('click', () => { closeDialog(); openNotice(); });
    root.querySelector('#releaseNotesBtn').addEventListener('click', openReleaseNotes);
    root.querySelector('#ownedGoldBtn').addEventListener('click',openOwnedGold);
    root.querySelector('#impBtn').addEventListener('click', () => {
      if (!box.value.trim()) { toast('请先粘贴存档内容'); return; }
      if (C.importSave(box.value)) { C.claimFgoGoldGift();toast('导入成功'); closeDialog(); show('home');showStartupGifts(); }
      else toast('存档格式不正确');
    });
    root.querySelector('#resetBtn').addEventListener('click', () => {
      if (!window.confirm('确定要清空全部收藏与进度吗？此操作无法撤销。')) return;
      C.resetSave();
      C.claimWelcomeGift();
      C.claimFgoGoldGift();
      toast('已重置');
      closeDialog();
      show('home');
      state.results = [];
      showStartupGifts();
    });
  });
}

/* ---------- 事件绑定 ---------- */
/* 下一包：回主页直接撕开下一包；手上没有包就先领免费基础包再撕 */
async function nextPack() {
  if (state.busy) return;
  if (!C.save.pending && !C.ownedPacks().length) {
    if (!C.claimBase()) { show('market'); return; }
    FX.sfx('claim');
    toast('已领取：基础万象包 ×' + C.BASE_GIFT_N);
  }
  show('home');
  await M.wait(REDUCED ? 0 : 260);
  autoTear();
}

function bind() {
  const revealSurface = $('#resultCards');
  revealSurface.addEventListener('pointerdown', e => {
    if (!revealActive || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); revealSurface.setPointerCapture(e.pointerId); setRevealHolding(true);
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(event => revealSurface.addEventListener(event, () => setRevealHolding(false)));
  $$('#dock button').forEach(b => b.addEventListener('click', () => { FX.sfx('nav'); show(b.dataset.tab); }));
  $('#toMarketBtn').addEventListener('click', () => {
    if (state.busy) return;
    if (C.save.pending || C.ownedPacks().length) { autoTear(); return; }
    if (freePackReady() && C.claimBase()) {      // 领了直接开，少一次跳转
      FX.sfx('claim');
      toast('已领取：基础万象包 ×' + C.BASE_GIFT_N);
      renderHome();
      refreshBadge();
      M.wait(REDUCED ? 0 : 220).then(autoTear);
      return;
    }
    FX.sfx('nav');
    show('market');
  });
  $('#claimAllBtn').addEventListener('click', () => {
    const sum = C.claimAllTrophies();
    if (!sum) return;
    FX.sfx('claim');
    toast('已领取 ' + sum.n + ' 项：' + rewardSumText(sum));
    renderTrophy();
    refreshBadge();
  });
  $('#batchBtn').addEventListener('click', batch);
  $('#levelInfo').addEventListener('click', openOdds);
  $('#pickerBtn').addEventListener('click', openPicker);
  $('#trophyList').addEventListener('click', e => {
    const b = e.target.closest('[data-ach]');
    if (!b) return;
    const rw = C.claimTrophy(b.dataset.ach);
    if (!rw) return;
    FX.sfx('claim');
    toast('已领取：' + rewardText(rw));
    renderTrophy();
    refreshBadge();
    if (state.tab === 'home') renderHome();
  });
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#resultBack').addEventListener('click', () => show('home'));
  $('#againBtn').addEventListener('click', nextPack);
  $('#favoriteBtn').addEventListener('click', () => {
    if (!state.focus) return;
    toggleFav(state.focus.char.id);
    syncResultButtons();
  });
  $('#shareBtn').addEventListener('click', () => { if (state.focus) openGiftDialog(state.focus.char, state.focus.form, state.focus.skin != null ? state.focus.skin : -1); });
  $('#resultCards').addEventListener('click', e => {
    const el = e.target.closest('[data-i]');
    if (!el) return;
    const inner = el.querySelector('.card3d-inner');
    if (inner && inner.__m && inner.__m.ry > 90) return;   // 还没翻开
    const r = state.results[Number(el.dataset.i)];
    if (r && !revealActive) openDetail(r.char, r.form, r.skin != null ? r.skin : -1, r.special);
  });
  $('#tray').addEventListener('click', e => {
    const b = e.target.closest('[data-key]');
    if (!b) return;
    if (C.setCur(b.dataset.key)) { FX.sfx('nav'); renderHome(); }
  });
  $('#binderTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    state.binder.mode = b.dataset.mode;
    state.binder.page = 0;
    renderBinder();
  });
  $('#binderSearch').addEventListener('input', e => { state.binder.q = e.target.value.trim(); state.binder.page = 0; renderBinder(); });
  $('#binderOnlyOwned').addEventListener('click', () => {
    state.binder.onlyOwned = !state.binder.onlyOwned;
    state.binder.page = 0;
    renderBinder();
    toast(state.binder.onlyOwned ? '只显示已解锁的角色' : '显示全部角色');
  });
  $('#binderGame').addEventListener('change', e => { state.binder.game = Number(e.target.value); state.binder.page = 0; renderBinder(); });
  $('#binderSort').addEventListener('change', e => { state.binder.sort = e.target.value; state.binder.page = 0; renderBinder(); });
  $('#tierFilter').addEventListener('click', e => {
    const b = e.target.closest('[data-tier]');
    if (!b) return;
    state.binder.tier = Number(b.dataset.tier);
    state.binder.page = 0;
    renderBinder();
  });
  $('#binderList').addEventListener('click', e => {
    const fav = e.target.closest('[data-fav]');
    if (fav) { toggleFav(fav.dataset.fav); renderBinder(); return; }
    const set = e.target.closest('[data-set]');
    if (set) { const i = Number(set.dataset.set); state.binder.open[i] = !state.binder.open[i]; renderBinder(); return; }
    const open = e.target.closest('[data-id]');
    if (open) {
      const c = C.CHAR_BY_ID.get(open.dataset.id);
      if (c) openDetail(c);
    }
  });
  $('#binderPager').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'pgPrev') state.binder.page = Math.max(0, state.binder.page - 1);
    else if (b.id === 'pgNext') state.binder.page++;
    renderBinder();
    window.scrollTo(0, 0);
  });
  $('#marketFree').addEventListener('click', e => {
    if (e.target.id === 'claimBase') {
      if (C.claimBase()) { FX.sfx('claim'); toast('领取成功：基础万象包 ×' + C.BASE_GIFT_N); renderMarket(); refreshBadge(); }
    } else if (e.target.id === 'claimGold') {
      if (C.claimGold()) { FX.sfx('claim'); toast('领取成功：命运主角包 ×1'); renderMarket(); refreshBadge(); }
    }
  });
  $('#marketGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-offer]');
    if (!b) return;
    const key = C.claimOffer(Number(b.dataset.offer));
    if (key) { FX.sfx('claim'); toast('领取成功：' + C.packKind(key).name + ' ×' + C.packCards(key)); renderMarket(); refreshBadge(); }
  });
  $('#marketExchange').addEventListener('click', e => {
    const b = e.target.closest('[data-ex]');
    if (!b) return;
    const it = C.EXCHANGE[Number(b.dataset.ex)];
    if (C.exchange(it)) { FX.sfx('claim'); toast('兑换成功：' + it.name); renderMarket(); refreshBadge(); }
    else toast('星屑不足');
  });
  $('#giftRedeem').addEventListener('click', () => {
    const r = C.redeemGift($('#giftInput').value);
    $('#giftMsg').textContent = r.msg;
    if (r.ok) { FX.sfx('claim'); toast(r.msg); $('#giftInput').value = ''; renderGift(); refreshBadge(); }
  });
  $('#clearSaveBtn').addEventListener('click', openClearDialog);
  $('#specialOverviewBtn').addEventListener('click', openSpecialOverview);
  $('#dialogClose').addEventListener('click', closeDialog);
  $('#dialog').addEventListener('click', e => { if (e.target.id === 'dialog') closeDialog(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#dialog').hidden) closeDialog(); });
  document.addEventListener('error', e => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && !t.classList.contains('relief-base') && t.closest('.card-portrait,.binder-thumb')) t.style.visibility = 'hidden';
  }, true);
  setInterval(tickMarket, 1000);
  setInterval(tickGift, 1000);
  setInterval(tickHome, 1000);
}

/* ---------- 启动 ---------- */
function showStartupGifts() {
  if(C.save.welcomeGift?.claimed&&!C.save.welcomeGift.shown){
    openDialog('八酱的礼物','<div class="stack"><p>送你 <b>20 个 FGO 卡包</b>，祝你开包好运！</p><button type="button" class="btn primary" id="welcomeGiftOk">收下礼物</button></div>',root=>{
      root.querySelector('#welcomeGiftOk').addEventListener('click',closeDialog);
    });
    dialogAfterClose=()=>{C.save.welcomeGift.shown=true;C.persist();showStartupGifts();};
  }else if(C.save.campaignGifts[C.FGO_GOLD_GIFT_ID]?.claimed&&!C.save.campaignGifts[C.FGO_GOLD_GIFT_ID].shown){
    openDialog('FGO 黄金卡更新赠礼','<div class="stack"><p><b>20 次 FGO 十连，共 200 抽</b>已放入卡包收藏。</p><p class="mini-note">本次赠礼与「八酱的礼物」独立。同一份存档仅发放一次，清除存档后可重新领取。</p><button type="button" class="btn primary" id="fgoGoldGiftOk">收下礼物</button></div>',root=>{
      root.querySelector('#fgoGoldGiftOk').addEventListener('click',closeDialog);
    });
    dialogAfterClose=()=>{C.markFgoGoldGiftShown();if(!noticeSeen())openNotice();};
  }else if(!noticeSeen())openNotice();
}
async function init() {
  C.claimWelcomeGift();
  C.claimFgoGoldGift();
  bind();
  PACK3D.setReduced(REDUCED);
  if (PACK3D.init($('#pack3d'), $('#mouthFx'))) document.body.classList.add('gl-pack');
  bindPack();
  bindCardTilt();
  PACK3D.state.onLayout = layoutPack;
  addEventListener('resize', layoutPack);
  if (window.ResizeObserver) new ResizeObserver(layoutPack).observe($('#stage'));
  G.init($('#gl'));
  await FX.probe();
  FX.setSound(C.save.settings.sound);
  show('home');
  if (C.save.pending) toast('有一包已经拆到一半，点击卡包继续');
  showStartupGifts();
}


init();
})();
