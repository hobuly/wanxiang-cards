/* 核心：数据索引、存档、抽卡、卡包、等级、市场、奖杯、礼物码 */
(() => {
'use strict';

const DATA = window.GAME_DATA;
const TIERS = DATA.tiers;
const CHARS = DATA.chars;
const GAMES = DATA.games;
const CHAR_BY_ID = new Map(CHARS.map(c => [c.id, c]));
const TIER_CHARS = TIERS.map((_, t) => CHARS.filter(c => c.r === t));
const GAME_CHARS = GAMES.map((_, i) => CHARS.filter(c => c.g === i));
// 皮肤池：每个条目是 { c: 角色, i: 该角色的第几件皮肤 }，皮肤与角色同档
const SKIN_POOL = TIERS.map((_, t) => {
  const out = [];
  for (const c of CHARS) if (c.r === t) for (let i = 0; i < (c.sk || []).length; i++) out.push({ c, i });
  return out;
});
const SKIN_POOL_GAME = GAMES.map((_, g) => TIERS.map((_, t) => {
  const out = [];
  for (const c of GAME_CHARS[g]) if (c.r === t) for (let i = 0; i < (c.sk || []).length; i++) out.push({ c, i });
  return out;
}));

const STORE_KEY = window.WANXIANG_STORE_KEY || 'erciyuan-wanxiang-v1';
// Published 1.0.3 order, verified against its packaged data.js. New saves
// record the order explicitly so adding a game cannot relabel owned packs.
const LEGACY_GAME_IDS = ['arknights', 'bh3', 'bluearchive', 'fgo', 'gf', 'hsr', 'kancolle', 'nikke', 'umamusume', 'wuwa'];
/* 档次曲线：每条 sum=50，六档全部非零。
   包的档次只改变概率分布，不再锁定「能开到什么品质」——每种包六档都可能出。 */
/* 档次曲线改成「绝对概率」：每档写死百分比，六档合计 100。
   旧版是相对权重再归一化，有个要命的副作用：游戏包把该作没有的档位清零后，
   剩下的概率会按比例摊到高档上——于是只收 UR/SSR 两档的作，包里 SSR 反而过半，
   单 IP 包成了「最容易出金」的地方。现在每档就是表里那个数，不随别的档位缺失而放大。 */
const TIER_WEIGHTS = {
  1: [42, 32, 19, 5.5, 1.0, 0.5],   // Ⅰ 基础：重心压在 C/N/R
  2: [36, 32, 22, 8, 1.6, 0.4],     // Ⅱ 稀有
  3: [24, 28, 27, 17, 3, 1],        // Ⅲ 超稀有 / 十连
  4: [16, 24, 28, 24, 6, 2],        // Ⅳ 至臻
  5: [12, 19, 27, 30, 9, 3],        // Ⅴ 命运主角
};
/* 专属包的相对档位权重；按该作真实卡池归一化后公开各作概率。 */
const GAME_WEIGHTS = [30, 30, 25, 11, 3.2, 0.8];
const GAME_CARD_REWARD = 2;
const BASE_WEIGHTS = TIER_WEIGHTS[1];
const EXP_BY_TIER = [1, 1, 3, 8, 20, 50];
const SHARD_BY_TIER = [1, 1, 3, 8, 20, 50];
const PITY_SSR_EVERY = 30;
const PITY_UR_EVERY = 90;
/* 特殊卡仅黄金：先抽原卡，再以1/20概率转为已通过的默认形态黄金。
   FGO首次女性黄金保底按张后台累计，和SSR/UR逐张保底分别保存。 */
const SPECIAL_RATE = 1 / 20;
const SPECIALS = [{id:'gold',name:'黄金',w:1}];
const SPECIAL_SUM = SPECIALS.reduce((a, s) => a + s.w, 0);
const GOLD_CARDS = window.GOLD_CARDS || {};
const GOLD_POOL = CHARS.filter(c => Object.prototype.hasOwnProperty.call(GOLD_CARDS,c.id));
// Preserve the existing female UR starter guarantee separately from the natural pool.
const FEMALE_GOLD_POOL = CHARS.filter(c => c.r === 5 && GOLD_CARDS[c.id]?.female && GAMES[c.g].id === 'fgo');
const FGO_STARTER_MIN = 10, FGO_STARTER_MAX = 20;
const starterTarget = () => FGO_STARTER_MIN + rnd(FGO_STARTER_MAX - FGO_STARTER_MIN + 1);
const goldEligible = char => !!char && Object.prototype.hasOwnProperty.call(GOLD_CARDS,char.id);
const femaleGold = card => card.special === 'gold' && !!GOLD_CARDS[card.id]?.female;
const FGO_GOLD_GIFT_ID = 'fgo-gold-20261210';
const FGO_GOLD_GIFT_PACKS = 20;
const FGO_GOLD_GIFT_CARDS = 10;
const FGO_GOLD_GIFT_RECEIPT = STORE_KEY + ':gift:' + FGO_GOLD_GIFT_ID;
function goldGiftReceipt() {
  try { const r=JSON.parse(localStorage.getItem(FGO_GOLD_GIFT_RECEIPT));return r?.claimed===true?r:null; } catch (_) { return null; }
}
const BATCH_UNLOCK_LEVEL = 2;
const SKIN_RATE = 0.15;         // 每次抽到皮肤的概率（皮肤与角色同档）
const PICKER_EVERY = 3;         // 每升 3 级获得一次自选机会
const PICKER_N = 5;             // 每次自选 5 个卡包
const GIFT_CD = 3 * 60 * 1000;  // 礼物码兑换冷却（分钟制，不按天）

const PACK_KINDS = {
  base: { name: '基础万象包', short: '基础', tier: 1, shelf: 'normal' },
  rare: { name: '璀璨稀有包', short: '稀有', tier: 2, shelf: 'blue' },
  superRare: { name: '超稀有星辉包', short: '超稀有', tier: 3, shelf: 'purple' },
  gold: { name: '至臻万象包', short: '至臻', tier: 4, shelf: 'gold' },
  protagonist: { name: '命运主角包', short: '主角', tier: 5, shelf: 'gold' },
  ten: { name: '十连群星包', short: '十连', tier: 3, shelf: 'purple' },
};
GAMES.forEach((g, i) => {
  /* 游戏包用短名（方舟包/崩三包/FGO包…）：卡面标题要控制在 5 字内才排得下，
     全名在图鉴里仍能看到 */
  PACK_KINDS['game' + i] = { name: (g.short || g.name) + '包', short: g.short || g.name, full: g.name, tier: 4, game: i, gameId: g.id, shelf: 'normal' };
});
/* 每个游戏实际收录的档位（从角色池现算，不写死）：该作没有的档位概率为 0，
   剩下的概率按比例落到它真有的档位上。 */
const GAME_TIERS = GAMES.map((_, i) => {
  const seen = new Set(GAME_CHARS[i].map(c => c.r));
  const t = [0, 1, 2, 3, 4, 5].filter(x => seen.has(x));
  return t.length ? t : [0, 1, 2, 3, 4, 5];
});
/* 专属包 100% 本作：仅在实际有角色的档位内归一化。
   概率页、自然抽取、贴图均读取这一份结果。 */
function gamePlan(game) {
  const allow = GAME_TIERS[game];
  const sum = allow.reduce((s, i) => s + GAME_WEIGHTS[i], 0);
  if (!sum) throw new Error('专属卡池为空：' + GAMES[game].id);
  const w = GAME_WEIGHTS.map((v, i) => allow.includes(i) ? v / sum * 100 : 0);
  return { w, native: w.slice(), fill: w.map(() => 0), allow, nativeTotal: 100, fillTotal: 0 };
}
/* kind.weights = 该包自有档位的权重（卡包贴图用它决定展示哪几档） */
Object.keys(PACK_KINDS).forEach(k => {
  const kd = PACK_KINDS[k];
  kd.weights = kd.game != null ? gamePlan(kd.game).w : (TIER_WEIGHTS[kd.tier] || TIER_WEIGHTS[1]).slice();
});

const rnd = n => Math.floor(Math.random() * n);
const pick = list => list[rnd(list.length)];
function weightedPick(pairs) {
  const total = pairs.reduce((s, p) => s + p[0], 0);
  let x = Math.random() * total;
  for (const [w, v] of pairs) { if (x < w) return v; x -= w; }
  return pairs[pairs.length - 1][1];
}

function freshSave() {
  return {
    v: 1,
    own: {},
    sk: {},
    /* 特殊卡副本记录：角色 id -> { 材质 id: 张数 }。
       同一张卡可以是「普通版」也可以是「鎏金版」，各材质分别计数。 */
    sp: {},
    fav: [],
    packs: {},
    cur: 'base:1',
    pending: null,
    pity: { ssr: 0, ur: 0 },
    gamePity: {},
    goldStarter: { fgo: { version: 2, packs: 0, cards: 0, target: null, fulfilled: false } },
    welcomeGift: { claimed: false, shown: false },
    campaignGifts: {},
    gamePackIds: GAMES.map(g => g.id),
    shards: 0,
    level: { lv: 1, exp: 0 },
    pickers: 0,
    market: { slot: '', offers: [], claimed: [], goldLv: 0, baseAt: 0 },
    trophies: {},
    stats: { pulls: 0, dupes: 0, byTier: [0, 0, 0, 0, 0, 0], opened: 0, gifts: 0 },
    gift: { day: '', count: 0 },
    settings: { sound: true },
  };
}

let save = load();
/* 存档归一化：读档和导入存档走同一条路。
   导入的 JSON 完全由用户控制，缺字段、null、负数都必须兜住 ——
   否则一份坏存档会写进 localStorage，把整个界面卡死（trophies:null 会让成就页直接崩）。 */
function normalizeSave(data) {
  // Keep the exact imported/loaded save before this release's migrations.
  try { const key=STORE_KEY+':before-fgo-gold-20261210';if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(data)); } catch (_) {}
  const s = Object.assign(freshSave(), data);
  const excluded = ['kancolle','klbq','gf2','hg2'];
  const removedId = id => excluded.some(game=>String(id).startsWith(game+':'));
  // Preserve the unmodified imported save before removing web-excluded content.
  if ((Array.isArray(data.gamePackIds)&&data.gamePackIds.some(id=>excluded.includes(id))) || Object.keys(data.own||{}).some(removedId)) {
    try { const key=STORE_KEY+':before-web-filter-13ip';if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(data)); } catch (_) {}
  }
  for(const field of ['own','sk','sp'])if(s[field]&&typeof s[field]==='object')s[field]=Object.fromEntries(Object.entries(s[field]).filter(([id])=>!removedId(id)));
  if(Array.isArray(s.fav))s.fav=s.fav.filter(id=>!removedId(id));
  if(s.gamePity&&typeof s.gamePity==='object'){s.gamePity=Object.assign({},s.gamePity);for(const id of excluded)delete s.gamePity[id];}

  const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(s.own)) s.own = {};
  if (!obj(s.sk)) s.sk = {};
  if (!obj(s.sp)) s.sp = {};
  // Approved gold remains active at every original rarity. Keep old copies intact.
  const removedSpecials = {};
  for (const [id, raw] of Object.entries(s.sp)) {
    const kept = {}, removed = {};
    if (obj(raw)) for (const [finish, count] of Object.entries(raw)) {
      const n = Math.max(0, Math.floor(Number(count) || 0));
      if (finish === 'gold' && goldEligible(CHAR_BY_ID.get(id)) && n) kept.gold = n;
      else if (n) removed[finish] = n;
    }
    if (Object.keys(removed).length) removedSpecials[id] = removed;
    if (kept.gold) s.sp[id] = kept; else delete s.sp[id];
  }
  if (Object.keys(removedSpecials).length) {
    try { const key = STORE_KEY + ':before-gold-only'; if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({at:new Date().toISOString(),sp:removedSpecials})); } catch (_) {}
  }
  if (!obj(s.goldStarter)) s.goldStarter = {};
  const starter = obj(s.goldStarter.fgo) ? s.goldStarter.fgo : {};
  const starterPacks = Number(starter.packs);
  const packs=Number.isFinite(starterPacks)?Math.max(0,Math.floor(starterPacks)):0;
  const oldGames=Array.isArray(data.gamePackIds)?data.gamePackIds:LEGACY_GAME_IDS,oldFgo=oldGames.indexOf('fgo');
  const historicalCards=Object.entries(obj(s.packSerial)?s.packSerial:{}).reduce((n,[key,count])=>key.startsWith('game'+oldFgo+':')?n+Math.max(0,Number(count)||0)*(Number(key.split(':')[1])||1):n,0);
  const priorCards=starter.version===2?Number(starter.cards):Math.max(packs,historicalCards);
  const cards=Number.isFinite(priorCards)?Math.max(0,Math.floor(priorCards)):packs;
  const target=Number(starter.target);
  s.goldStarter.fgo = { version:2, packs, cards, target:Number.isInteger(target)&&target>=10&&target<=20?target:null, fulfilled:starter.fulfilled===true };
  if(!obj(data.welcomeGift))s.welcomeGift={claimed:!!s.goldLabInitialized||Number(s.stats?.opened)>0||Object.keys(s.own).length>0,shown:!!s.goldLabInitialized||Number(s.stats?.opened)>0||Object.keys(s.own).length>0};
  if (!obj(s.campaignGifts)) s.campaignGifts = {};
  const receipt = goldGiftReceipt(), campaign = s.campaignGifts[FGO_GOLD_GIFT_ID];
  if (receipt && !(obj(campaign) && campaign.claimed === true)) s.campaignGifts[FGO_GOLD_GIFT_ID] = Object.assign({},receipt);
  if (Object.entries(s.sp).some(([id,v]) => v.gold > 0 && GOLD_CARDS[id]?.female)) s.goldStarter.fgo.fulfilled = true;
  if (!obj(s.packs)) s.packs = {};
  if (!obj(s.trophies)) s.trophies = {};
  if (!obj(s.pity)) s.pity = { ssr: 0, ur: 0 };
  if (!obj(s.gamePity)) s.gamePity = {};
  if (!obj(s.level)) s.level = { lv: 1, exp: 0 };
  if (!obj(s.market)) s.market = freshSave().market;
  if (!Array.isArray(s.market.offers)) s.market.offers = [];
  if (!Array.isArray(s.market.claimed)) s.market.claimed = [];
  if (!Array.isArray(s.fav)) s.fav = [];
  const previousGames = Array.isArray(data.gamePackIds) ? data.gamePackIds : LEGACY_GAME_IDS;
  const migratePack = key => {
    const match = /^game(\d+):(\d+)$/.exec(String(key));
    if (!match) return key;
    const id = previousGames[Number(match[1])];
    const index = GAMES.findIndex(g => g.id === id);
    return index >= 0 ? 'game' + index + ':' + match[2] : null;
  };
  const migrated = {};
  for (const key of Object.keys(s.packs)) {
    const target = migratePack(key);
    if(target===null)continue;
    migrated[target] = (migrated[target] || 0) + (Number(s.packs[key]) || 0);
  }
  s.packs = migrated;
  s.cur = migratePack(s.cur)||'base:1';
  if (s.pending && typeof s.pending === 'object') s.pending.pack = migratePack(s.pending.pack);
  if (obj(s.packSerial)) s.packSerial = Object.fromEntries(Object.entries(s.packSerial).map(([key, n]) => [migratePack(key), n]).filter(([key])=>key!==null));
  const offers=[],claimed=[];
  s.market.offers.forEach((key,i)=>{const target=migratePack(key);if(target!==null){if(s.market.claimed.includes(i))claimed.push(offers.length);offers.push(target)}});
  s.market.offers=offers;s.market.claimed=claimed;
  s.gamePackIds = GAMES.map(g => g.id);
  // 旧存档兼容：皮肤/自选/成就字段缺失时补齐；旧宝箱折算成自选机会
  if (typeof s.pickers !== 'number') s.pickers = 0;
  if (s.chests > 0) { s.pickers += s.chests; s.chests = 0; }
  delete s.chests;
  if (!obj(s.gift) || typeof s.gift.at !== 'number') s.gift = { at: 0 };
  /* 待结算的那一包也要验：牌号查不到角色的 pending 会让结算把 undefined 推进结果列表 */
  if (!obj(s.pending)) s.pending = null;
  else if (!Array.isArray(s.pending.cards) || !s.pending.cards.length
    || !s.pending.cards.every(c => c && c.id && CHAR_BY_ID.has(c.id))
    || !Object.prototype.hasOwnProperty.call(PACK_KINDS, String(s.pending.pack || '').split(':')[0])) s.pending = null;
  if (s.pending) for (const card of s.pending.cards) {
    if (card.special && (card.special !== 'gold' || !goldEligible(CHAR_BY_ID.get(card.id)))) delete card.special;
    if (card.special === 'gold') card.goldForm = 0;
  }
  s.level.lv = Math.max(1, Math.floor(Number(s.level.lv) || 1));
  s.level.exp = Math.max(0, Math.floor(Number(s.level.exp) || 0));
  s.pity.ssr = Math.max(0, Math.floor(Number(s.pity.ssr) || 0));
  s.pity.ur = Math.max(0, Math.floor(Number(s.pity.ur) || 0));
  s.shards = Math.max(0, Math.floor(Number(s.shards) || 0));
  for (const k in s.packs) {
    const n = Math.floor(Number(s.packs[k]) || 0);
    if (n > 0) s.packs[k] = n; else delete s.packs[k];
  }
  return s;
}
function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) {
      // Removing the save starts a new run, including both startup gifts.
      try { localStorage.removeItem(FGO_GOLD_GIFT_RECEIPT); } catch (_) {}
      return freshSave();
    }
    const data = JSON.parse(raw);
    if (!data || data.v !== 1) return freshSave();
    return normalizeSave(data);
  } catch (e) { return freshSave(); }
}
function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(save)); } catch (e) { /* 存储不可用时静默降级 */ }
}

const packKind = key => PACK_KINDS[String(key).split(':')[0]] || PACK_KINDS.base;
const packCards = key => Number(String(key).split(':')[1]) || 1;
const ownedPacks = () => Object.keys(save.packs).filter(k => save.packs[k] > 0);
const hasPack = () => (save.packs[save.cur] || 0) > 0;

/* 这个包实际能摇出的档位：游戏包只限该作收录过的档位，其余包六档全开 */
function allowedTiers(kind) {
  if (kind && kind.game != null) return GAME_TIERS[kind.game];
  return [0, 1, 2, 3, 4, 5];
}

/* 综合包用固定概率；专属包仅在本作实际档位内归一化。 */
function tierWeights(kind) {
  const t = kind && kind.tier ? kind.tier : 1;
  if (kind && kind.game != null) return gamePlan(kind.game).w;
  return (TIER_WEIGHTS[t] || TIER_WEIGHTS[1]).slice();
}

// 专属包分别累计保底；不会消耗或重置综合包的已有进度。
function pityFor(kind) {
  if (!kind || kind.game == null) return save.pity;
  const all = save.gamePity || (save.gamePity = {});
  const id = GAMES[kind.game].id;
  if (!all[id] || typeof all[id] !== 'object' || Array.isArray(all[id])) all[id] = { ssr: 0, ur: 0 };
  const p = all[id];
  p.ssr = Number.isFinite(p.ssr) ? Math.max(0, Math.floor(p.ssr)) : 0;
  p.ur = Number.isFinite(p.ur) ? Math.max(0, Math.floor(p.ur)) : 0;
  return p;
}

/* 摇档位：**先摇自然稀有度，再套保底**，顺序不能反。
   顺序反了会变成「保底时按 SSR/UR 权重重新分配」，
   于是本来自然出的 UR 会被降成 SSR、又或者本来该出的 SSR 被抬成 UR。
   正确口径：
     - UR 保底优先（90 抽），命中后同时清空两个计数。
     - SSR+ 保底（30 抽）时，**当抽自然出的 UR 保留**，其余补成 SSR。
     - 保底阶段不额外「按概率加送 UR」。 */
function rollTier(kind) {
  const w = tierWeights(kind);
  const allow = allowedTiers(kind);
  const pity = pityFor(kind);
  const total = w.reduce((a, b) => a + b, 0);
  let tier;
  if (!total) {
    tier = allow[allow.length - 1];
  } else {
    let x = Math.random() * total;
    tier = w.length - 1;
    for (let i = 0; i < w.length; i++) { if (w[i] && x < w[i]) { tier = i; break; } x -= w[i]; }
  }
  if (pity.ur >= PITY_UR_EVERY - 1 && allow.includes(5)) tier = 5;
  else if (pity.ssr >= PITY_SSR_EVERY - 1 && tier < 4) {
    const guaranteed = allow.find(t => t >= 4);
    if (guaranteed !== undefined) tier = guaranteed;
  }
  return tier;
}

function poolFor(tier, kind) {
  const inGame = kind.game != null ? GAME_CHARS[kind.game] : CHARS;
  return inGame.filter(c => c.r === tier);
}

/* 专属包严格限定本作；综合包保留整库缺档时的兼容路径。 */
function pickChar(tier, kind) {
  const own = poolFor(tier, kind);
  if (own.length) return pick(own);
  if (kind.game != null) throw new Error('专属卡池缺少档位：' + GAMES[kind.game].id + '/' + tier);
  const all = CHARS.filter(c => c.r === tier);
  if (all.length) return pick(all);
  for (let d = 1; d <= 5; d++) {
    for (const t of [tier - d, tier + d]) {
      if (t < 0 || t > 5) continue;
      const p = CHARS.filter(c => c.r === t);
      if (p.length) return pick(p);
    }
  }
  return pick(CHARS);
}

function resolvePull(char, ownership = save.own) {
  const owned = ownership[char.id];
  if (owned === undefined) return { id: char.id, form: 0, kind: 'new' };
  if (owned < char.fm.length - 1) return { id: char.id, form: owned + 1, kind: 'form' };
  return { id: char.id, form: owned, kind: 'shard', gain: SHARD_BY_TIER[char.r] };
}

/* 皮肤结算：抽到皮肤解锁皮肤，并让该角色前进一个形态台阶。
   角色未拥有 → 同时解锁本体；已拥有且还有形态 → 解锁下一形态；
   皮肤已拥有且形态已满 → 按重复卡转化为星屑。 */
function resolveSkin(char, i, ownership = save.own, skinOwnership = save.sk) {
  const owned = ownership[char.id];
  const maxForm = char.fm.length - 1;
  const hasSkin = (skinOwnership[char.id] || []).includes(i);
  let form = null, formStep = null;
  if (owned === undefined) { form = 0; formStep = 'new'; }
  else if (owned < maxForm) { form = owned + 1; formStep = 'up'; }
  if (hasSkin && form === null) {
    return { id: char.id, skin: i, form: null, kind: 'shard', gain: SHARD_BY_TIER[char.r] };
  }
  return { id: char.id, skin: i, form, kind: hasSkin ? 'skinDup' : 'skin', formStep };
}

/* 自然黄金判定不改变原卡抽取概率；既有10至20张FGO女性黄金保底另行处理。
   最终结果在撕包前写入pending，刷新、图鉴和收藏均不重判。 */
function rollSpecial(char) {
  if (!goldEligible(char)) return null;
  return Math.random() < SPECIAL_RATE ? 'gold' : null;
}

function resolveGold(char, ownership, goldOwned) {
  const original = char;
  if (goldOwned.has(char.id)) {
    const unseen = GOLD_POOL.filter(c => c.g === char.g && !goldOwned.has(c.id));
    // With a complete collection, keep the earned duplicate rather than lose it.
    if (unseen.length) char = pick(unseen);
  }
  const card = Object.assign(resolvePull(char,ownership),{tier:char.r,special:'gold',goldForm:0});
  if (char.id !== original.id) card.goldReplacedFrom = original.id;
  return card;
}

/* 生成一整包结果并写入 pending：撕包前落盘，刷新不会重抽 */
function drawPack(key) {
  if (save.pending) return save.pending;
  const kind = packKind(key);
  const total = packCards(key);
  const cards = [];
  // Preview each result against earlier cards in THIS pack. Actual collection
  // data stays unchanged until the sealed pending pack is settled.
  const ownership = Object.assign({}, save.own);
  const goldOwned = new Set(Object.keys(save.sp).filter(id => save.sp[id]?.gold > 0));
  const skinOwnership = Object.fromEntries(Object.entries(save.sk).map(([id, skins]) => [id, skins.slice()]));
  const isFgoPack = kind.game != null && GAMES[kind.game].id === 'fgo';
  const starter = save.goldStarter.fgo;
  const starterPackNumber = starter.packs + 1;
  if(isFgoPack&&starter.target==null)starter.target=starterTarget();
  let starterSatisfied = starter.fulfilled;
  for (let n = 0; n < total; n++) {
    const tier = rollTier(kind);
    const skins = kind.game != null ? SKIN_POOL_GAME[kind.game][tier] : SKIN_POOL[tier];
    let card;
    if (skins.length && Math.random() < SKIN_RATE) {
      const s = pick(skins);
      card = Object.assign(resolveSkin(s.c, s.i, ownership, skinOwnership), { tier: s.c.r });
    } else {
      const char = pickChar(tier, kind);
      card = Object.assign(resolvePull(char, ownership), { tier: char.r });
    }
    const originalTier = card.tier;
    const sp = rollSpecial(CHAR_BY_ID.get(card.id));
    if (sp) {
      // Gold is a default-form character card, never a recolored skin or evolved form.
      card = resolveGold(CHAR_BY_ID.get(card.id),ownership,goldOwned);
    }
    let pityTier = originalTier;
    if (isFgoPack && femaleGold(card)) starterSatisfied = true;
    if (isFgoPack && !starterSatisfied && starter.cards + n + 1 >= starter.target) {
      if (!FEMALE_GOLD_POOL.length) throw new Error('FGO女性黄金卡池为空');
      const unseen = FEMALE_GOLD_POOL.filter(c => !goldOwned.has(c.id));
      const char = pick(unseen.length ? unseen : FEMALE_GOLD_POOL);
      card = resolveGold(char,ownership,goldOwned);
      pityTier = 5;
      starterSatisfied = true;
    }
    if (card.special === 'gold') goldOwned.add(card.id);
    if (card.form != null) ownership[card.id] = card.form;
    if (card.skin != null) {
      const skins = skinOwnership[card.id] || (skinOwnership[card.id] = []);
      if (!skins.includes(card.skin)) skins.push(card.skin);
    }
    /* 特殊卡判定放在「已经摇出这张卡」之后：不改变任何稀有度概率，
       只决定这张已拿到的卡是否带一层特殊材质。 */
    // 原作档位仅用于收藏展示，避免高档映射的专属包成为资源捷径。
    if (kind.game != null) {
      card.exp = GAME_CARD_REWARD;
      if (card.kind === 'shard') card.gain = GAME_CARD_REWARD;
    }
    cards.push(card);
    // 皮肤与角色同档，保底按实际抽到的档位结算
    const pity = pityFor(kind);
    // A replacement's rarity must not consume another original card's pity.
    pity.ur = pityTier === 5 ? 0 : pity.ur + 1;
    pity.ssr = pityTier >= 4 ? 0 : pity.ssr + 1;
  }
  const ser = save.packSerial || (save.packSerial = {});
  const serial = (ser[key] || 0) + 1;
  ser[key] = serial;
  save.pending = { pack: key, cards, serial };
  if (isFgoPack) { starter.packs = starterPackNumber; starter.cards += total; starter.fulfilled = starterSatisfied; }
  persist();
  return save.pending;
}
/** 下一个要开的包是这一种类的第几个（外观种子用） */
const nextSerial = key => ((save.packSerial || {})[key] || 0) + 1;

/* 撕开后结算：写入收藏、形态、星屑、经验 */
function settlePending() {
  const p = save.pending;
  if (!p) return [];
  const results = [];
  for (const c of p.cards) {
    const char = CHAR_BY_ID.get(c.id);
    // Also repairs pending packs written by older versions which resolved all
    // duplicates against the ownership state before the pack was opened.
    Object.assign(c, c.skin == null ? resolvePull(char) : resolveSkin(char, c.skin));
    if (c.kind === 'shard' && packKind(p.pack).game != null) c.gain = GAME_CARD_REWARD;
    if (c.kind === 'shard') { save.shards += c.gain; save.stats.dupes++; }
    else {
      if (c.form !== null && c.form !== undefined) save.own[c.id] = c.form;
      if (c.skin !== undefined) {
        const arr = save.sk[c.id] || (save.sk[c.id] = []);
        if (!arr.includes(c.skin)) { arr.push(c.skin); save.stats.skins = (save.stats.skins || 0) + 1; }
      }
    }
    // A special copy remains collectible even when its ordinary duplicate
    // converts to shards. Material collection is independent of form progress.
    if (c.special === 'gold' && goldEligible(char)) {
      const byVar = save.sp[c.id] || (save.sp[c.id] = {});
      byVar[c.special] = (byVar[c.special] || 0) + 1;
      save.stats.special = (save.stats.special || 0) + 1;
    }
    save.stats.pulls++;
    save.stats.byTier[c.tier]++;
    results.push(Object.assign({}, c, { char }));
  }
  save.packs[p.pack] = Math.max(0, (save.packs[p.pack] || 0) - 1);
  save.stats.opened++;
  save.pending = null;
  const before = save.level.lv;
  for (const c of p.cards) addExp(c.exp == null ? EXP_BY_TIER[c.tier] : c.exp);
  const gained = save.level.lv - before;
  let pickers = 0;
  if (gained > 0) {
    pickers = Math.floor(save.level.lv / PICKER_EVERY) - Math.floor(before / PICKER_EVERY);
    save.pickers = (save.pickers || 0) + pickers;
  }
  checkTrophies();
  persist();
  return { results, gained, pickers };
}

function addExp(amount) {
  save.level.exp += amount;
  for (;;) {
    const need = expNeed(save.level.lv);
    if (save.level.exp < need) break;
    save.level.exp -= need;
    save.level.lv++;
  }
}
const expNeed = lv => 30 + lv * 20;
const canBatch = () => save.level.lv >= BATCH_UNLOCK_LEVEL && !save.pending && (save.packs[save.cur] || 0) >= 2;

/* 市场 */
const SHELF_INTERVAL = 3 * 60 * 1000;   // 货架 3 分钟刷新一次
const BASE_CD = 3 * 60 * 1000;          // 基础包 3 分钟可免费领一次
const BASE_GIFT_N = 3;
const shelfSlot = now => Math.floor(now / SHELF_INTERVAL);
const SHELF_WEIGHTS = [[30, 'normal'], [12, 'blue'], [6, 'purple'], [2, 'gold']];
const SHELF_TIER = { normal: 0, blue: 1, purple: 2, gold: 3 };

function rollShelf() {
  const kinds = Object.keys(PACK_KINDS);
  const offers = [], used = new Set();
  for (let i = 0; i < 6; i++) {
    const cat = weightedPick(SHELF_WEIGHTS);
    const all = kinds.filter(k => PACK_KINDS[k].shelf === cat);
    const fresh = all.filter(k => !used.has(k));
    const kind = pick(fresh.length ? fresh : all);
    used.add(kind);
    const cards = cat === 'normal' ? (Math.random() < 0.5 ? 3 : 5) : cat === 'blue' ? 3 : kind === 'ten' ? 10 : 1;
    offers.push(kind + ':' + cards);
  }
  return offers;
}

function marketState(now = Date.now()) {
  const m = save.market;
  const slot = shelfSlot(now);
  if (m.slot !== String(slot) || m.offers.length !== 6) {
    m.slot = String(slot);
    m.offers = rollShelf();
    m.claimed = [];
    persist();
  }
  return m;
}
const baseLeft = m => Math.max(0, (m.baseAt || 0) + BASE_CD - Date.now());
const goldNeed = m => (Math.floor((m.goldLv || 0) / 10) + 1) * 10;
const goldTaken = m => save.level.lv < goldNeed(m);

function claimBase() {
  const m = marketState();
  if (baseLeft(m)) return false;
  m.baseAt = Date.now();
  save.packs['base:1'] = (save.packs['base:1'] || 0) + BASE_GIFT_N;
  save.stats.claims = (save.stats.claims || 0) + 1;
  persist();
  return true;
}
function claimGold() {
  const m = marketState();
  if (goldTaken(m)) return false;
  m.goldLv = goldNeed(m);
  save.packs['protagonist:1'] = (save.packs['protagonist:1'] || 0) + 1;
  save.stats.claims = (save.stats.claims || 0) + 1;
  persist();
  return true;
}
function claimOffer(i) {
  const m = marketState();
  const key = m.offers[i];
  if (!key || m.claimed.includes(i)) return null;
  m.claimed.push(i);
  save.packs[key] = (save.packs[key] || 0) + 1;
  save.stats.claims = (save.stats.claims || 0) + 1;
  persist();
  return key;
}
const EXCHANGE = [
  { key: 'rare:3', cost: 60, name: '璀璨稀有包 ×3' },
  { key: 'superRare:1', cost: 150, name: '超稀有星辉包 ×1' },
  { key: 'gold:1', cost: 400, name: '至臻万象包 ×1' },
];
function exchange(item) {
  if (save.shards < item.cost) return false;
  save.shards -= item.cost;
  save.packs[item.key] = (save.packs[item.key] || 0) + 1;
  persist();
  return true;
}
function marketFreeCount() {
  const m = marketState();
  return (goldTaken(m) ? 0 : 1) + (baseLeft(m) ? 0 : 1) + (m.offers.length - m.claimed.length);
}

/* 奖杯 */
const ownedCount = () => Object.keys(save.own).length;
const TROPHIES = [
  { id: 'first', icon: 'card', name: '第一张卡', desc: '开出第一张角色卡', prog: () => [save.stats.pulls, 1] },
  { id: 'ten', icon: 'pack', name: '十连起步', desc: '累计开包 10 次', prog: () => [save.stats.opened, 10] },
  { id: 'hundred', icon: 'stack', name: '百包收藏家', desc: '累计开包 100 次', prog: () => [save.stats.opened, 100] },
  { id: 'cards50', icon: 'binder', name: '五十张', desc: '图鉴收录 50 个角色', prog: () => [ownedCount(), 50] },
  { id: 'cards200', icon: 'binder', name: '两百张', desc: '图鉴收录 200 个角色', prog: () => [ownedCount(), 200] },
  { id: 'cards500', icon: 'crown', name: '五百张', desc: '图鉴收录 500 个角色', prog: () => [ownedCount(), 500] },
  { id: 'ur1', icon: 'diamond', name: '至臻初现', desc: '抽到第一张 UR', prog: () => [save.stats.byTier[5], 1] },
  { id: 'ur10', icon: 'diamond', name: '至臻常客', desc: '累计抽到 10 张 UR', prog: () => [save.stats.byTier[5], 10] },
  { id: 'ssr20', icon: 'star', name: '金光闪闪', desc: '累计抽到 20 张 SSR', prog: () => [save.stats.byTier[4], 20] },
  { id: 'form1', icon: 'spark', name: '形态解锁', desc: '通过重复抽到解锁 1 次形态', prog: () => [formCount(), 1] },
  { id: 'form20', icon: 'layers', name: '形态大师', desc: '累计解锁 20 次形态', prog: () => [formCount(), 20] },
  { id: 'shard100', icon: 'coin', name: '星屑储蓄', desc: '累计 100 次重复卡转化为星屑', prog: () => [save.stats.dupes, 100] },
  { id: 'lv10', icon: 'up', name: '十级', desc: '等级达到 10 级', prog: () => [save.level.lv, 10] },
  { id: 'lv20', icon: 'up', name: '二十级', desc: '等级达到 20 级', prog: () => [save.level.lv, 20] },
  { id: 'market5', icon: 'market', name: '市场常客', desc: '在市场领取 5 次', prog: () => [save.stats.claims || 0, 5] },
  { id: 'game1', icon: 'target', name: '集齐一款', desc: '集齐任意一款游戏的全部收录角色', prog: () => [completeGames(), 1] },
  { id: 'game5', icon: 'trophy', name: '五款集齐', desc: '集齐 5 款游戏', prog: () => [completeGames(), 5] },
  { id: 'gift1', icon: 'gift', name: '第一份礼物', desc: '兑换 1 个礼物码', prog: () => [save.stats.gifts, 1] },
];
/* 成就：给奖杯条目补上分类与奖励，并追加皮肤 / 成长类条目 */
const TROPHY_META = {
  first: ['开包', { shards: 20 }],
  ten: ['开包', { pack: 'rare:1' }],
  hundred: ['开包', { pack: 'superRare:1' }],
  cards50: ['收集', { shards: 60 }],
  cards200: ['收集', { pack: 'gold:1' }],
  cards500: ['收集', { picker: 1 }],
  ur1: ['稀有', { shards: 50 }],
  ur10: ['稀有', { pack: 'protagonist:1' }],
  ssr20: ['稀有', { shards: 80 }],
  form1: ['形态', { shards: 20 }],
  form20: ['形态', { pack: 'rare:3' }],
  shard100: ['成长', { shards: 40 }],
  lv10: ['成长', { pack: 'rare:3' }],
  lv20: ['成长', { pack: 'superRare:1' }],
  market5: ['市场', { shards: 30 }],
  game1: ['收集', { picker: 1 }],
  game5: ['收集', { picker: 2 }],
  gift1: ['礼物', { shards: 30 }],
};
const EXTRA_TROPHIES = [
  { id: 'ur50', cat: '稀有', icon: 'diamond', name: '至臻收藏家', desc: '累计抽到 50 张 UR', prog: () => [save.stats.byTier[5], 50], reward: { picker: 1 } },
  { id: 'form100', cat: '形态', icon: 'layers', name: '形态宗师', desc: '累计解锁 100 次形态', prog: () => [formCount(), 100], reward: { picker: 1 } },
  { id: 'skin1', cat: '皮肤', icon: 'hanger', name: '第一件新衣', desc: '抽到第一件皮肤', prog: () => [skinCount(), 1], reward: { shards: 30 } },
  { id: 'skin10', cat: '皮肤', icon: 'hanger', name: '衣橱初成', desc: '累计解锁 10 件皮肤', prog: () => [skinCount(), 10], reward: { pack: 'superRare:1' } },
  { id: 'skin50', cat: '皮肤', icon: 'hanger', name: '时装达人', desc: '累计解锁 50 件皮肤', prog: () => [skinCount(), 50], reward: { pack: 'gold:1' } },
  { id: 'skin200', cat: '皮肤', icon: 'crown', name: '万象衣橱', desc: '累计解锁 200 件皮肤', prog: () => [skinCount(), 200], reward: { picker: 1 } },
  { id: 'lv50', cat: '成长', icon: 'up', name: '五十级', desc: '等级达到 50 级', prog: () => [save.level.lv, 50], reward: { picker: 1 } },
  { id: 'market30', cat: '市场', icon: 'market', name: '市场老主顾', desc: '在市场领取 30 次', prog: () => [save.stats.claims || 0, 30], reward: { pack: 'rare:3' } },
  { id: 'gift10', cat: '礼物', icon: 'ticket', name: '礼尚往来', desc: '兑换 10 个礼物码', prog: () => [save.stats.gifts, 10], reward: { pack: 'rare:3' } },
];
for (const t of TROPHIES) {
  const m = TROPHY_META[t.id];
  t.cat = m ? m[0] : '其他';
  t.reward = m ? m[1] : { shards: 10 };
}
TROPHIES.push(...EXTRA_TROPHIES);

function ownedSkins(id) { return save.sk[id] || []; }
function skinCount() { let n = 0; for (const k in save.sk) n += save.sk[k].length; return n; }
function skinTotal() { let n = 0; for (const c of CHARS) n += (c.sk || []).length; return n; }
function skinProgress(i) {
  let got = 0, total = 0;
  for (const c of GAME_CHARS[i]) { total += (c.sk || []).length; got += ownedSkins(c.id).length; }
  return { got, total };
}

/* 升级自选：每升 3 级一次，任选 5 个卡包 */
function pickerKinds() {
  return Object.keys(PACK_KINDS).map(k => ({
    key: k + ':1', name: PACK_KINDS[k].name, short: PACK_KINDS[k].short || PACK_KINDS[k].name,
    shelf: PACK_KINDS[k].shelf,
  }));
}
function claimPicker(keys) {
  if (!(save.pickers > 0)) return false;
  const list = (keys || []).filter(k => PACK_KINDS[String(k).split(':')[0]]).slice(0, PICKER_N);
  if (list.length !== PICKER_N) return false;
  for (const k of list) save.packs[k] = (save.packs[k] || 0) + 1;
  save.pickers--;
  save.stats.pickers = (save.stats.pickers || 0) + 1;
  persist();
  return true;
}

function formCount() {
  let n = 0;
  for (const [id, form] of Object.entries(save.own)) {
    const c = CHAR_BY_ID.get(id);
    if (c) n += form;
  }
  return n;
}
function gameProgress(i) {
  const list = GAME_CHARS[i];
  let got = 0;
  for (const c of list) if (save.own[c.id] !== undefined) got++;
  return { got, total: list.length };
}
function completeGames() {
  let n = 0;
  GAMES.forEach((_, i) => { const p = gameProgress(i); if (p.total && p.got === p.total) n++; });
  return n;
}
function trophyState(t) {
  const [cur, target] = t.prog();
  const rec = save.trophies[t.id] || (save.trophies[t.id] = { done: false });
  if (!rec.done && cur >= target) { rec.done = true; rec.at = Date.now(); }
  return { cur: Math.min(cur, target), target, done: rec.done, claimed: !!rec.claimed };
}
function claimTrophy(id) {
  const t = TROPHIES.find(x => x.id === id);
  const rec = t && save.trophies[id];
  if (!t || !rec || !rec.done || rec.claimed) return null;
  const rw = t.reward || {};
  if (rw.shards) save.shards += rw.shards;
  if (rw.pack) save.packs[rw.pack] = (save.packs[rw.pack] || 0) + 1;
  if (rw.picker) save.pickers = (save.pickers || 0) + rw.picker;
  rec.claimed = true;
  persist();
  return rw;
}
/** 一键领取：把所有「已达成未领取」的奖励一次领完，按卡包 key 合并计数 */
function claimAllTrophies() {
  const sum = { n: 0, shards: 0, picker: 0, packs: {} };
  for (const t of TROPHIES) {
    const st = trophyState(t);            // trophyState 负责把达成标记写上
    const rec = save.trophies[t.id];
    if (!st.done || st.claimed) continue;
    const rw = t.reward || {};
    if (rw.shards) sum.shards += rw.shards;
    if (rw.picker) sum.picker += rw.picker;
    if (rw.pack) sum.packs[rw.pack] = (sum.packs[rw.pack] || 0) + 1;
    rec.claimed = true;
    sum.n++;
  }
  if (!sum.n) return null;
  save.shards += sum.shards;
  save.pickers = (save.pickers || 0) + sum.picker;
  for (const key in sum.packs) save.packs[key] = (save.packs[key] || 0) + sum.packs[key];
  persist();
  return sum;
}

function unclaimedTrophies() {
  let n = 0;
  for (const t of TROPHIES) { const r = save.trophies[t.id]; if (r && r.done && !r.claimed) n++; }
  return n;
}
function checkTrophies() {
  const newly = [];
  for (const t of TROPHIES) {
    const before = save.trophies[t.id]?.done;
    const st = trophyState(t);
    if (st.done && !before) newly.push(t);
  }
  if (newly.length) persist();
  return newly;
}

/* 礼物码：25 位，混淆 + 校验，不含任何设备信息 */
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
function mix32(x) {
  x = (x ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}
const GIFT_KEY = 0x5f3759df;
const FILL_MASK = (1n << 61n) - 1n;
function giftFiller(payload, check) {
  const f1 = BigInt(mix32(check ^ 0x1234) >>> 0);
  const f2 = BigInt(mix32(payload ^ 0x5678) >>> 0);
  return ((f1 << 29n) | (f2 >> 3n)) & FILL_MASK;
}
function encodeGift(charId) {
  const index = CHARS.findIndex(c => c.id === charId);
  if (index < 0) return null;
  const payload = (((index + 1) << 16) | rnd(65536)) >>> 0;
  const check = mix32(payload ^ GIFT_KEY) >>> 0;
  const core = (BigInt(payload) << 32n) | BigInt(check);
  let v = (core << 61n) | giftFiller(payload, check);
  let out = '';
  for (let i = 0; i < 25; i++) { out = ALPHA[Number(v & 31n)] + out; v >>= 5n; }
  return out.replace(/(.{5})(?=.)/g, '$1-');
}
function decodeGift(text) {
  const clean = String(text).toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (clean.length !== 25) return null;
  let v = 0n;
  for (const ch of clean) {
    const k = ALPHA.indexOf(ch);
    if (k < 0) return null;
    v = (v << 5n) | BigInt(k);
  }
  const core = v >> 61n;
  const filler = v & FILL_MASK;
  const payload = Number((core >> 32n) & 0xffffffffn);
  const check = Number(core & 0xffffffffn);
  if ((mix32(payload ^ GIFT_KEY) >>> 0) !== check) return null;
  if (giftFiller(payload, check) !== filler) return null;
  const index = (payload >>> 16) - 1;
  const char = CHARS[index];
  return char ? char.id : null;
}
function giftLeft() { return Math.max(0, (save.gift.at || 0) + GIFT_CD - Date.now()); }
function redeemGift(code) {
  const left = giftLeft();
  if (left > 0) return { ok: false, msg: '冷却中，' + Math.ceil(left / 1000) + ' 秒后可再兑换' };
  const id = decodeGift(code);
  if (!id) return { ok: false, msg: '礼物码无效或已损坏' };
  save.gift = { at: Date.now() };
  save.stats.gifts++;
  const char = CHAR_BY_ID.get(id);
  const tier = char.r;
  const kind = tier >= 5 ? 'protagonist' : tier >= 4 ? 'gold' : tier >= 3 ? 'superRare' : 'rare';
  save.packs[kind + ':1'] = (save.packs[kind + ':1'] || 0) + 1;
  checkTrophies();
  persist();
  return { ok: true, msg: '兑换成功：' + PACK_KINDS[kind].name + ' ×1', pack: kind + ':1' };
}

function setCur(key) {
  if (!(save.packs[key] > 0)) return false;
  save.cur = key;
  persist();
  return true;
}

function claimWelcomeGift(){
  if(save.welcomeGift?.claimed)return false;
  const fgo=GAMES.findIndex(g=>g.id==='fgo');if(fgo<0)return false;
  const key='game'+fgo+':1';save.packs[key]=(save.packs[key]||0)+20;save.cur=key;
  save.welcomeGift={claimed:true,shown:false};persist();return true;
}

function claimFgoGoldGift() {
  const claimed = save.campaignGifts[FGO_GOLD_GIFT_ID]?.claimed === true;
  const receipt = goldGiftReceipt();
  if (claimed || receipt) {
    if (!claimed) save.campaignGifts[FGO_GOLD_GIFT_ID] = Object.assign({},receipt);
    try { localStorage.setItem(FGO_GOLD_GIFT_RECEIPT,JSON.stringify(save.campaignGifts[FGO_GOLD_GIFT_ID])); } catch (_) {}
    persist();return false;
  }
  const fgo=GAMES.findIndex(g=>g.id==='fgo');if(fgo<0)return false;
  const key='game'+fgo+':'+FGO_GOLD_GIFT_CARDS;
  save.packs[key]=(save.packs[key]||0)+FGO_GOLD_GIFT_PACKS;
  save.campaignGifts[FGO_GOLD_GIFT_ID]={claimed:true,shown:false,packs:FGO_GOLD_GIFT_PACKS,cardsPerPack:FGO_GOLD_GIFT_CARDS,at:new Date().toISOString()};
  persist();
  try { localStorage.setItem(FGO_GOLD_GIFT_RECEIPT,JSON.stringify(save.campaignGifts[FGO_GOLD_GIFT_ID])); } catch (_) {}
  return true;
}

function markFgoGoldGiftShown() {
  const gift=save.campaignGifts[FGO_GOLD_GIFT_ID];if(!gift?.claimed)return;
  gift.shown=true;persist();
  try { localStorage.setItem(FGO_GOLD_GIFT_RECEIPT,JSON.stringify(gift)); } catch (_) {}
}

function exportSave() { return JSON.stringify(save); }
function importSave(text) {
  try {
    const data = JSON.parse(text);
    if (!data || data.v !== 1) return false;
    // 和读档走同一条归一化：坏存档不许写进存储，否则会把界面卡死
    save = normalizeSave(data);
    persist();
    return true;
  } catch (e) { return false; }
}
function resetSave() {
  try { localStorage.removeItem(FGO_GOLD_GIFT_RECEIPT); } catch (_) {}
  save = freshSave();
  persist();
}

window.Core = {
  DATA, TIERS, CHARS, GAMES, CHAR_BY_ID, TIER_CHARS, GAME_CHARS,
  PACK_KINDS, EXCHANGE, TROPHIES, SHELF_TIER, BATCH_UNLOCK_LEVEL,
  BASE_WEIGHTS, TIER_WEIGHTS, GAME_WEIGHTS, GAME_TIERS, EXP_BY_TIER, SHARD_BY_TIER, PITY_SSR_EVERY, PITY_UR_EVERY, BASE_GIFT_N,
  SPECIALS, SPECIAL_RATE, GAME_CARD_REWARD, gamePlan, pityFor, tierWeights, allowedTiers, rollSpecial, pickChar,
   GOLD_CARDS, GOLD_POOL, FEMALE_GOLD_POOL, FGO_STARTER_MIN, FGO_STARTER_MAX, goldEligible, claimWelcomeGift,
   FGO_GOLD_GIFT_ID, FGO_GOLD_GIFT_PACKS, FGO_GOLD_GIFT_CARDS, claimFgoGoldGift, markFgoGoldGiftShown,
  get save() { return save; },
  persist, packKind, packCards, ownedPacks, hasPack, canBatch,
  drawPack, settlePending, expNeed, addExp, tierWeights, allowedTiers,
  marketState, marketFreeCount, baseLeft, goldNeed, goldTaken, claimBase, claimGold, claimOffer, exchange,
  ownedCount, gameProgress, formCount, trophyState, checkTrophies, claimTrophy, claimAllTrophies, unclaimedTrophies, nextSerial,
  ownedSkins, skinCount, skinTotal, skinProgress,
  pickerKinds, claimPicker, giftLeft,
  encodeGift, decodeGift, redeemGift, exportSave, importSave, resetSave, setCur,
  rnd, pick, weightedPick,
  SKIN_RATE, PICKER_EVERY, PICKER_N, GIFT_CD, SHELF_INTERVAL, SKIN_POOL,
};
})();
