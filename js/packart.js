/* 卡包美术：正面 / 背面 / 镭射遮罩 / 摄影棚环境，全部用 canvas 2D 现画。
   不依赖任何图片文件——file:// 下 WebGL 不允许采样本地图片，所以贴图必须现画或内联。

   外观骨架照抄用户提供的两张参考稿，两张其实是同一套骨架的两个档位：
     低档（C / R）    45° 切角银色发丝框 + 扁平宽四芒星 + 星心内凹圆盘 + 巨大菱形水印
                    + 银色字标 + 浅底深字铭牌 + 纯白黑体标题 + 银八边形徽章
     高档（SSR / UR） 金色 art-deco 阶梯切角框 + 竖长四芒星 + 中心发散光束 + 巨大菱形水印
                    + 双层带刻度星盘环 + 轨道椭圆与行星节点 + 星座连线 + 星云
                    + 金色字标 + 金渐变标题 + 彩色六边形徽章
   品质档 tier（1..5）同时决定形体、材质、装饰密度、徽记浮雕与「星级形态」：
     星形由「矮宽银星」逐档长成「竖长金星」，标题由纯白逐档变成金渐变。
   2D 贴图与 3D 压印同形：astroid 极坐标式，纵横比 ratio 由 L.embRatio 共享，
   贴图与压痕永远同形（中心 46,58）。 */
(() => {
'use strict';

const TAU = Math.PI * 2;
const W = 92, H = 150;                        // 设计坐标，与 3D 袋体的 92:150 一致（瘦高竖版）
const SX = 46, SY = 58;                       // 徽记中心（与 3D 压印中心一致）
const FONT = "'Bahnschrift','DIN Alternate','Segoe UI','PingFang SC','Microsoft YaHei',sans-serif";

/* 与 GAME_DATA.tiers 对齐：C N R SR SSR UR */
const TIERS = [
  { k: 'C', c: '#8a94a8' }, { k: 'N', c: '#9aa6ba' }, { k: 'R', c: '#2f7bff' },
  { k: 'SR', c: '#8b4dff' }, { k: 'SSR', c: '#ff9f0a' }, { k: 'UR', c: '#a24bff' },
];

/* 25 种压纹（0=无；1~12 为原有，13~18 为游戏包新增，19~24 为新增六款游戏专用，
   编号与着色器 pat() 对齐） */
const PATTERNS = ['无', '细横纹', '菱格', '六边形', '放射太阳纹', '波纹', '星点', '竖棱', '鱼鳞', '折线闪电',
  '同心圆', '斜格', '网点', '三角格', '断续横', '同心方', '交错菱', '锐角纹', '断续竖',
  '双波叠纹', '棋盘格', '人字纹', '螺旋弧', '十字点阵', '环链'];

/* 品质档（1..5）决定形体、材质、徽记浮雕与装饰。
   shape = [鼓胀系数, 褶皱系数, 封口压纹频率, 封口压纹深度]；mat = [基础粗糙度, 金属粗糙度, 金属度, 扫光强度]
   embR = 星形竖直半高（设计坐标）；ratio = 横向/纵向比例
     低档矮宽（1.26 → 扁平银星），高档竖长（0.75 → 参考稿 A 的竖长十字星） */
const TIER_LOOK = {
  1: { shape: [.9, 1, 1.15, .8], corner: .8, mat: [.44, .52, .5, .05], jag: .3, holo: .5, relief: 0, patK: .8, sealW: .089, extras: 0, embR: 20, ratio: 1.32 },
  2: { shape: [1.0, 1.1, 1.0, 1.0], corner: .72, mat: [.32, .44, .8, .1], jag: .8, holo: .8, relief: .0022, patK: .95, sealW: .089, extras: 0, embR: 21, ratio: 1.15 },
  3: { shape: [1.1, 1.25, .85, 1.3], corner: .66, mat: [.22, .34, .95, .14], jag: 1.2, holo: 1.0, relief: .0038, patK: 1.1, sealW: .092, extras: 1, embR: 24, ratio: 1.0 },
  4: { shape: [1.15, 1.3, .75, 1.5], corner: .6, mat: [.16, .28, 1, .2], jag: 1.7, holo: 1.3, relief: .0055, patK: 1.3, sealW: .095, extras: 2, embR: 27, ratio: .88 },
  5: { shape: [1.2, 1.35, .7, 1.7], corner: .56, mat: [.14, .26, 1, .24], jag: 2.2, holo: 1.5, relief: .0075, patK: 1.5, sealW: .097, extras: 3, embR: 30, ratio: .78 },
};

/* 基础种类：每种 4 套配色，按发放序号轮换（同种不同色），实例再叠一层色相微偏 */
const LOOKS = {
  /* 配色结构（照参考稿 A）：底色深而饱和，装饰色推到高彩度，金属件单独走金/银。
     a = 包体主色（深），b = 包体暗部（近黑但带彩），c = 高彩度撞色（装饰），d = 亮色高光 */
  base:        { pattern: 1, pats: [1, 2, 6], amp: .0030, v: [
    { a: '#2a3fd8', b: '#0b0a3a', c: '#22e0ff', d: '#a9f4ff' },
    { a: '#0f6ede', b: '#04163f', c: '#00f0c8', d: '#8ffff0' },
    { a: '#5b21d6', b: '#1a0746', c: '#ff5ce0', d: '#ffc2f4' },
    { a: '#0a6a7a', b: '#022028', c: '#3dff9e', d: '#b6ffe0' },
  ] },
  rare:        { pattern: 2, pats: [2, 3, 11], amp: .0031, v: [
    { a: '#1a5cf0', b: '#050c3f', c: '#5cf0ff', d: '#c2f6ff' },
    { a: '#0a72e0', b: '#021a44', c: '#37ffdf', d: '#b0fff2' },
    { a: '#3a2ae8', b: '#0e0640', c: '#8f7bff', d: '#d8c8ff' },
    { a: '#0a7a9e', b: '#011f2e', c: '#2fe0ff', d: '#b0f0ff' },
  ] },
  superRare:   { pattern: 3, pats: [3, 5, 12], amp: .0032, v: [
    { a: '#7b1ae8', b: '#23064a', c: '#ff4fd8', d: '#ffbdf4' },
    { a: '#a01af0', b: '#2c0750', c: '#ff8ae8', d: '#ffd0f8' },
    { a: '#5c2ae8', b: '#140a52', c: '#c46bff', d: '#e8d0ff' },
    { a: '#c01ad6', b: '#38063e', c: '#ff6bdc', d: '#ffc0f4' },
  ] },
  gold:        { pattern: 4, pats: [4, 10, 15], amp: .0034, v: [
    { a: '#e07a00', b: '#4a1800', c: '#ffd22a', d: '#fff4b0' },
    { a: '#f28c00', b: '#521c00', c: '#ffc01a', d: '#ffe8a0' },
    { a: '#d9a800', b: '#453000', c: '#ffe94a', d: '#fffbc0' },
    { a: '#f05a00', b: '#4d1200', c: '#ffb02a', d: '#ffd8a0' },
  ] },
  /* 命运主角包（UR 档）：虹紫为主，品红与金只作为环上一环，不能读成红色 */
  protagonist: { pattern: 5, pats: [5, 9, 16], amp: .0033, v: [
    { a: '#6f1ad6', b: '#1c0430', c: '#b464ff', d: '#ffd24a' },
    { a: '#7d22c8', b: '#21063a', c: '#ff5ce0', d: '#ffe05a' },
    { a: '#5b16c4', b: '#150329', c: '#8f7bff', d: '#ffd8f0' },
    { a: '#8a2ae0', b: '#26083f', c: '#4a7dff', d: '#e8d0ff' },
  ] },
  ten:         { pattern: 6, pats: [6, 8, 13], amp: .0031, v: [
    { a: '#3a20e8', b: '#0c0530', c: '#8f5cff', d: '#3ee0ff' },
    { a: '#1f3ae8', b: '#050c30', c: '#5aa0ff', d: '#3ee8e0' },
    { a: '#6a1ae8', b: '#160430', c: '#c45cff', d: '#5ac8ff' },
    { a: '#1f5ae8', b: '#04102e', c: '#4ec8ff', d: '#8f9cff' },
  ] },
};

/* 16 款游戏的专属档案：色相、纹样、印记三者互不重复。
   hue 是主色相（16 款铺满 360°，最小间隔 18°）；sat/lum 决定材质的浓度；
   primary 是主纹样编号（19~24 是新增六款游戏专用）；glyph 是 IP 印记编号。
   档案按游戏 id 绑定：data.js 里游戏顺序会随新游戏插入而变，
   按序号绑定会让崩铁突然穿上舰C的蓝色档案。 */
const GAME_PROFILES = [
  { id: 'blhx',         hue: 190, sat: 72, lum: 33, primary: 5, alts: [19, 10], glyph: 16 },   // 碧蓝航线 海青金
  { id: 'arknights',    hue:  18, sat: 52, lum: 27, primary: 9,  alts: [12, 14], glyph: 0 },   // 明日方舟 钢橙
  { id: 'bh3',          hue: 270, sat: 56, lum: 28, primary: 10, alts: [13, 17], glyph: 1 },   // 崩坏三 晶紫
  { id: 'bluearchive',  hue: 198, sat: 62, lum: 32, primary: 11, alts: [14, 16], glyph: 2 },   // 碧蓝档案 天青
  { id: 'fgo',          hue:  54, sat: 62, lum: 30, primary: 12, alts: [15, 18], glyph: 3 },   // FGO 圣金
  { id: 'gf',           hue:  90, sat: 30, lum: 25, primary: 13, alts: [16, 18], glyph: 4 },   // 少女前线 卡其
  { id: 'hsr',          hue: 162, sat: 44, lum: 24, primary: 14, alts: [17, 13], glyph: 5 },   // 崩铁 星轨青
  { id: 'nikke',        hue: 306, sat: 58, lum: 29, primary: 16, alts: [18, 11], glyph: 7 },   // 妮姬 洋红
  { id: 'umamusume',    hue: 126, sat: 46, lum: 27, primary: 17, alts: [11, 15], glyph: 8 },   // 赛马娘 草绿
  { id: 'wuwa',         hue: 344, sat: 54, lum: 26, primary: 18, alts: [13, 16], glyph: 9 },   // 鸣潮 绯红
  { id: 'worldflipper', hue: 108, sat: 52, lum: 30, primary: 19, alts: [1, 20], glyph: 10 },  // 世界弹射物语 林绿
  { id: 'hjzx',         hue:  72, sat: 38, lum: 26, primary: 21, alts: [3, 22], glyph: 12 },  // 灰烬战线 灰绿
  { id: 'pgr',          hue: 144, sat: 50, lum: 25, primary: 22, alts: [4, 23], glyph: 13 },  // 战双 双螺旋青
];
const PROFILE_BY_ID = {};
GAME_PROFILES.forEach(p => { PROFILE_BY_ID[p.id] = p; });

/* ---------------- 基础工具 ---------------- */
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function hash(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function hsl2hex(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = v => Math.round(v * 255).toString(16).padStart(2, '0');
  return '#' + to(f(0)) + to(f(8)) + to(f(4));
}
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
}
function mix(h1, h2, t) {
  const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
  const ch = s => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return '#' + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
}
/** 色相旋转：同种类的每个包整体偏一点色，两包并排时不至于一模一样 */
function rotate(hex, deg) {
  if (!deg) return hex;
  const n = parseInt(hex.slice(1), 16);
  const u = (n >> 16 & 255) / 255, v = (n >> 8 & 255) / 255, w = (n & 255) / 255;
  const mx = Math.max(u, v, w), mn = Math.min(u, v, w), l = (mx + mn) / 2;
  if (mx === mn) return hex;
  const d = mx - mn;
  const s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h;
  if (mx === u) h = (v - w) / d + (v < w ? 6 : 0);
  else if (mx === v) h = (w - u) / d + 2;
  else h = (u - v) / d + 4;
  h = (h * 60 + deg + 360) % 360;
  return hsl2hex(Math.round(h), Math.round(s * 100), Math.round(l * 100));
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
/** 四芒星（内凹曲线）。这是星尘与装饰星用的形状 */
function star(ctx, x, y, k, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x, y - k * 2);
  ctx.quadraticCurveTo(x, y, x + k * 2, y);
  ctx.quadraticCurveTo(x, y, x, y + k * 2);
  ctx.quadraticCurveTo(x, y, x - k * 2, y);
  ctx.quadraticCurveTo(x, y, x, y - k * 2);
  ctx.fill();
}
/** 切角矩形路径（参考稿的 45 度切角发丝框） */
function chamfer(ctx, x, y, w, h, c) {
  ctx.beginPath();
  ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c); ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c);
  ctx.closePath();
}
/** art-deco 阶梯切角：把 45° 切角换成 n 级阶梯（参考稿 A 的框角） */
function stairChamfer(ctx, x, y, w, h, c, n) {
  const s = c / n;
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  for (let i = 0; i < n; i++) {                    // 右上角：右 s，再下 s
    ctx.lineTo(x + w - c + s * (i + 1), y + s * i);
    ctx.lineTo(x + w - c + s * (i + 1), y + s * (i + 1));
  }
  ctx.lineTo(x + w, y + h - c);
  for (let i = 0; i < n; i++) {                    // 右下角：左 s，再下 s
    ctx.lineTo(x + w - s * (i + 1), y + h - c + s * i);
    ctx.lineTo(x + w - s * (i + 1), y + h - c + s * (i + 1));
  }
  ctx.lineTo(x + c, y + h);
  for (let i = 0; i < n; i++) {                    // 左下角：左 s，再上 s
    ctx.lineTo(x + c - s * (i + 1), y + h - s * i);
    ctx.lineTo(x + c - s * (i + 1), y + h - s * (i + 1));
  }
  ctx.lineTo(x, y + c);
  for (let i = 0; i < n; i++) {                    // 左上角：上 s，再右 s
    ctx.lineTo(x + s * i, y + c - s * (i + 1));
    ctx.lineTo(x + s * (i + 1), y + c - s * (i + 1));
  }
  ctx.closePath();
}
/** 菱形水印（上下左右四个尖角的旋转正方形） */
function diamond(ctx, cx, cy, hw, hh) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh); ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh); ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}
/** 内凹曲线四芒星（astroid 极坐标式），各向异性：横向 = R*ratio，纵向 = R。
    3D 压印用的是同一个公式（GLSL astroidSD），所以贴图和压痕永远同形。 */
function astroid(ctx, cx, cy, R, ratio) {
  const rx = R * (ratio == null ? 1 : ratio), ry = R;
  const N = 200;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const a = i / N * TAU;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const k = Math.pow(Math.pow(c, 0.55) + Math.pow(s, 0.55), -1.8181818);
    const x = cx + Math.cos(a) * k * rx, y = cy + Math.sin(a) * k * ry;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
}
/** 金属色：低档银、高档金。参考稿就是「基础包=银、主角包=金」 */
function metalOf(L) {
  const t = L.tier || 1;
  if (t >= 5) return { hi: '#fff6d2', mid: '#ffc62e', lo: '#b3730a', dk: '#4a2f04' };
  if (t === 4) return { hi: '#fff4d6', mid: '#ffbd2c', lo: '#a76a08', dk: '#452c04' };
  if (t === 3) return { hi: '#ffffff', mid: mix('#e8eef8', L.c || '#e8eef8', .18), lo: '#98a3b8', dk: '#2b3244' };
  if (t === 2) return { hi: '#ffffff', mid: '#e6ecf6', lo: '#a3aec0', dk: '#2e3442' };
  return { hi: '#ffffff', mid: '#dde5f0', lo: '#98a3b6', dk: '#282e3a' };
}

/** 卡包外观由四层共同决定 */
function look(key, kind, count, tiers, serial, tier) {
  const name = String(key).split(':')[0];
  const q = tier || 1;
  const T = TIER_LOOK[q] || TIER_LOOK[1];
  const gi = /^game(\d+)$/.exec(name);
  const gidx = gi ? Number(gi[1]) : -1;
  let L = LOOKS[name];
  let marks = null, glyph = -1;
  if (!L && gidx >= 0) {
    const gid = (kind && kind.gameId) || '';
    const P = PROFILE_BY_ID[gid] || GAME_PROFILES[gidx % GAME_PROFILES.length];
    marks = [P.primary, P.alts[0], P.alts[1]];
    glyph = P.glyph;
    /* 色相是 IP 身份：抖动只留 ±2°，实例差异交给纹样与装饰，不能让色相乱飘 */
    const r0 = rng(hash((gid || name) + '#p'));
    const dh = Math.round((r0() - .5) * 4);
    const h = (P.hue + dh + 360) % 360;
    /* 同一款游戏的色相是「身份」，实例之间要保持稳定 */
    const pal = (dd, da, db) => ({
      a: hsl2hex((h + dd * .3 + 360) % 360, P.sat + da * .4, P.lum + da),
      b: hsl2hex((h + dd * .3 + 248 + 360) % 360, P.sat + 4 + da * .3, 6 + db),
      c: hsl2hex((h + dd * .3 + 18 + 360) % 360, Math.min(92, P.sat + 32), 68 + da),
      d: hsl2hex((h + dd * .3 + 178 + 360) % 360, Math.min(90, P.sat + 28), 74),
    });
    L = { pattern: 0, amp: .0029 + (hash(name) % 4) * .0002, raw: true, v: [pal(0, 0, 0), pal(10, 4, 1), pal(-8, -3, 2), pal(18, 2, 0)] };
  }
  const n = Math.max(1, Math.min(10, count || 1));
  const seed = hash(name + '#' + (serial || 1));
  const r = rng(seed);
  const V = L.v || [L];
  const P = V[((serial || 1) - 1) % V.length];
  /* 游戏包不随机旋转色相：旋转会让相邻两款游戏的包撞色，
     同一 IP 的实例差异靠纹样 / 放射线 / 印记缩放 / 条纹带走。 */
  const shift = gidx >= 0 ? 0 : Math.round((r() - .5) * (name==='gold'?8:48));
  const a = rotate(P.a, shift), b = rotate(P.b, shift), c = rotate(P.c, shift), d = rotate(P.d, shift);
  const pool = [c, d, '#ffffff', mix(c, '#ffffff', .5), mix(d, '#ffffff', .45), mix(a, c, .6)];
  const stripes = [];
  for (let i = 0; i < 5; i++) stripes.push(pool[Math.floor(r() * pool.length)]);
  /* 纹样：种类有纹样族（主纹样 + 备选），每个实例按种子取一个。
     纹样是 58px 小图上唯一能认出的差异来源，所以必须是实例级的。 */
  const fam = marks || L.pats || [L.pattern || 0];
  const roll = r();
  const pattern = fam.length === 1 ? fam[0]
    : (roll < .6 ? fam[0] : fam[1 + Math.floor((roll - .6) / .4 * (fam.length - 1)) % (fam.length - 1)]);
  /* 徽章：基础种类显示包自身的档次（罗马数字）；游戏包显示 IP 印记。
     徽章绝不写稀有度字母 —— 包的档次只改概率分布，六档都开得出来，
     贴 C/UR 都是在说谎。 */
  const badgeTier = gidx >= 0 ? null : ['I', 'II', 'III', 'IV', 'V'][Math.max(0, Math.min(4, q - 1))];
  return {
    name: (kind && kind.name) || name, short: (kind && kind.short) || name, key,
    count: n, tiers: tiers || [0, 1, 2, 3, 4, 5], weights: (kind && kind.weights) ? kind.weights.slice() : null,
    seed, serial: serial || 1, tier: q, raw: !!L.raw, glyph,
    badgeTier, badgeKind: gidx >= 0 ? 'ip' : 'tier',
    a, b, c, d,
    stripes, stripeSlope: .78 + r() * .5, stripeW: .65 + r() * .7,
    /* 实例级差异必须落在 58px 小图也看得见的地方：放射线数量、印记缩放、光束角度 */
    rays: 5 + Math.floor(r() * 8),
    rayLen: .82 + r() * .42,
    glyphScale: .88 + r() * .28,
    bulge: Math.min(.38, (0.06 + 0.032 * (n - 1)) * T.shape[0]),
    wrinkle: .0035 * T.shape[1], crimpFreq: 300 * T.shape[2], crimpDepth: .0017 * T.shape[3],
    corner: T.corner, mat: T.mat, jag: T.jag, holo: T.holo, relief: T.relief, sealW: T.sealW, extras: T.extras,
    pattern, amp: (L.amp || .003) * T.patK, embR: T.embR, embRatio: T.ratio,
  };
}

function fitText(ctx, text, maxW, size, weight) {
  let s = size;
  ctx.font = (weight || 800) + ' ' + s + 'px ' + FONT;
  let w = ctx.measureText(text).width;
  while (w > maxW && s > 4.5) { s *= .93; ctx.font = (weight || 800) + ' ' + s + 'px ' + FONT; w = ctx.measureText(text).width; }
  return s;
}

/* ---------------- IP 专属印记 ----------------
   10 款游戏各有自己的几何标记，印在徽记后面，也印在档位徽章里。
   这是「不同 IP 的差异感」的主要载体：小图上也能认出来。 */
function glyphMark(ctx, L, cx, cy, R, col) {
  const g = L.glyph;
  if (g < 0) return;
  const s = R * (L.glyphScale || 1);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = Math.max(.22, R * .018);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (g === 16) {                     // 碧蓝航线：船舵，与舰C的锚区分
    for(const k of [.24,.72]){ctx.beginPath();ctx.arc(0,0,s*k,0,TAU);ctx.stroke();}
    for(let i=0;i<8;i++){const a=i*TAU/8;ctx.beginPath();ctx.moveTo(Math.cos(a)*s*.24,Math.sin(a)*s*.24);ctx.lineTo(Math.cos(a)*s,Math.sin(a)*s);ctx.stroke();}
  } else if (g === 0) {                       // 明日方舟：战术方框 + 十字准星
    ctx.strokeRect(-s * .78, -s * .78, s * 1.56, s * 1.56);
    ctx.lineWidth = Math.max(.3, R * .026);
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(d * s * .3, -s * .95); ctx.lineTo(d * s * .3, s * .95);
      ctx.moveTo(-s * .95, d * s * .3); ctx.lineTo(s * .95, d * s * .3);
      ctx.stroke();
    }
  } else if (g === 1) {                // 崩坏三：三层折线三角
    for (let i = 0; i < 3; i++) {
      const k = s * (1 - i * .26);
      ctx.beginPath();
      ctx.moveTo(0, -k); ctx.lineTo(k * .9, k * .72); ctx.lineTo(-k * .9, k * .72);
      ctx.closePath(); ctx.stroke();
    }
  } else if (g === 2) {                // 碧蓝档案：像素方块阵列
    const n = 4, cell = s * .46;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if ((i + j) % 2) continue;
      const x = (i - (n - 1) / 2) * cell, y = (j - (n - 1) / 2) * cell;
      ctx.fillRect(x - cell * .3, y - cell * .3, cell * .6, cell * .6);
    }
  } else if (g === 3) {                // FGO：同心环 + 十字
    for (const k of [1, .74, .48]) { ctx.beginPath(); ctx.arc(0, 0, s * k, 0, TAU); ctx.stroke(); }
    ctx.beginPath();
    ctx.moveTo(-s * .3, 0); ctx.lineTo(s * .3, 0);
    ctx.moveTo(0, -s * .3); ctx.lineTo(0, s * .3);
    ctx.stroke();
  } else if (g === 4) {                // 少女前线：竖条码
    const widths = [.16, .3, .12, .26, .18, .34, .1];
    let x = -s * .86;
    for (const w of widths) {
      ctx.fillRect(x, -s * .78, w * s, s * 1.56);
      x += w * s + s * .14;
    }
  } else if (g === 5) {                // 崩铁：倾斜轨道环 + 节点
    for (const rot of [-.5, .5, 1.1]) {
      ctx.save(); ctx.rotate(rot);
      ctx.beginPath(); ctx.ellipse(0, 0, s * .96, s * .34, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(s * .5, -s * .42, s * .12, 0, TAU); ctx.fill();
  } else if (g === 6) {                // 舰C：锚形
    ctx.beginPath();
    ctx.moveTo(0, -s * .8); ctx.lineTo(0, s * .72);
    ctx.moveTo(-s * .42, -s * .42); ctx.lineTo(s * .42, -s * .42);
    ctx.moveTo(-s * .8, s * .3); ctx.quadraticCurveTo(0, s * 1.05, s * .8, s * .3);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -s * .92, s * .17, 0, TAU); ctx.stroke();
  } else if (g === 7) {                // 妮姬：翼形折线
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(d * s * .12, -s * .5);
      ctx.lineTo(d * s * .95, -s * .78);
      ctx.lineTo(d * s * .5, 0);
      ctx.lineTo(s * .95, s * .62);
      ctx.stroke();
    }
  } else if (g === 8) {                // 赛马娘：跑道弧
    for (let i = 0; i < 3; i++) {
      const k = s * (1 - i * .24);
      ctx.beginPath();
      ctx.arc(0, s * .5, k, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-s * .96, s * .5); ctx.lineTo(s * .96, s * .5); ctx.stroke();
  } else if (g === 9) {                // 鸣潮：山棱 + 波
    ctx.beginPath();
    ctx.moveTo(-s * .95, s * .5); ctx.lineTo(-s * .34, -s * .5); ctx.lineTo(s * .05, s * .12);
    ctx.lineTo(s * .45, -s * .6); ctx.lineTo(s * .95, s * .5);
    ctx.stroke();
    ctx.beginPath();
    for (let x = -s; x <= s; x += s * .16) ctx.lineTo(x, s * .78 + Math.sin(x * 9) * s * .1);
    ctx.stroke();
  } else if (g === 10) {               // 世界弹射物语：星球 + 弹道
    ctx.beginPath(); ctx.arc(0, s * .22, s * .4, 0, TAU); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * .96, s * .58);
    ctx.quadraticCurveTo(0, -s * 1.05, s * .96, s * .58);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * .96, s * .58); ctx.lineTo(s * .6, s * .5); ctx.lineTo(s * .82, s * .26);
    ctx.closePath(); ctx.fill();
  } else if (g === 11) {               // 少前二：双层人字
    for (const k of [1, .56]) {
      ctx.beginPath();
      ctx.moveTo(-s * .88 * k, s * .46 * k); ctx.lineTo(0, -s * .6 * k); ctx.lineTo(s * .88 * k, s * .46 * k);
      ctx.stroke();
    }
  } else if (g === 12) {               // 灰烬战线：四分风车
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.rotate(i * Math.PI / 2);
      ctx.beginPath();
      ctx.arc(0, 0, s * .78, -Math.PI * .5, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, s * .14, 0, TAU); ctx.fill();
  } else if (g === 13) {               // 战双：双螺旋
    for (const d of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= 30; i++) {
        const t = i / 30, y = -s * .88 + t * s * 1.76;
        const x = d * Math.sin(t * Math.PI * 2) * s * .48;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  } else if (g === 14) {               // 卡拉彼丘：三角与弦
    ctx.beginPath();
    ctx.moveTo(0, -s * .82); ctx.lineTo(s * .84, s * .6); ctx.lineTo(-s * .84, s * .6);
    ctx.closePath(); ctx.stroke();
    for (const y of [-.24, .18]) {
      const hw = .84 * (y + .82) / 1.42;
      ctx.beginPath(); ctx.moveTo(-hw * s, y * s); ctx.lineTo(hw * s, y * s); ctx.stroke();
    }
  } else if (g === 15) {               // 崩坏学园2：天平
    ctx.beginPath();
    ctx.moveTo(-s * .92, -s * .52); ctx.lineTo(s * .92, -s * .52); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -s * .52); ctx.lineTo(0, s * .84); ctx.stroke();
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(d * s * .5, -s * .52); ctx.lineTo(d * s * .8, -s * .04); ctx.lineTo(d * s * .2, -s * .04);
      ctx.closePath(); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, -s * .52, s * .13, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

/* ---------------- 背景 ---------------- */
function ground(ctx, L, back) {
  const t = L.tier || 1;
  const r = rng((L.seed || 1) + (back ? 91 : 7));
  /* 包体底色：深而饱和 */
  const g = ctx.createLinearGradient(0, 0, W * .38, H);
  g.addColorStop(0, mix(L.a, L.b, .12));
  g.addColorStop(.52, L.a);
  g.addColorStop(1, L.b);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  /* 星云：高档才给（参考稿 A 的洋红星云） */
  if (!back && t >= 4) {
    for (let i = 0; i < 6; i++) {
      const x = 8 + r() * (W - 16), y = 14 + r() * (H - 32);
      const rad = 11 + r() * 24;
      const col = i % 2 ? L.c : rotate(L.c, 36);
      const gg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      gg.addColorStop(0, rgba(col, .26 + r() * .2));
      gg.addColorStop(.42, rgba(col, .09));
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fill();
    }
  }
  /* 中心辉光 */
  const v = ctx.createRadialGradient(SX, SY, 3, SX, SY, 72);
  v.addColorStop(0, rgba(L.c, back ? .13 : .23));
  v.addColorStop(.5, rgba(L.c, .04));
  v.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  /* 缎面柔光带：实例级差异（颜色 / 角度 / 宽度 / 位置都不同） */
  ctx.save();
  ctx.translate(SX, 75);
  ctx.rotate(-Math.atan2(L.stripeSlope || 1, 1));
  const pool = L.stripes || [L.c, L.d];
  for (let i = 0; i < 6; i++) {
    const off = -74 + i * 27 + (r() * 12 - 6);
    const wdt = 7 + r() * 20 * (L.stripeW || 1);
    const col = pool[i % pool.length];
    const bg = ctx.createLinearGradient(off - wdt / 2, 0, off + wdt / 2, 0);
    bg.addColorStop(0, 'rgba(0,0,0,0)');
    bg.addColorStop(.5, rgba(col, back ? .09 : .18));
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bg; ctx.fillRect(off - wdt / 2, -130, wdt, 260);
  }
  ctx.restore();
  /* 巨大菱形水印（参考稿 B：比星大 2~3 倍，压在星后面） */
  const dw = (L.embR || 19) * (L.embRatio || 1) * 2.9;
  const dh = (L.embR || 19) * 2.55;
  ctx.save();
  diamond(ctx, SX, SY, dw, dh);
  const dg = ctx.createLinearGradient(SX - dw, SY - dh, SX + dw, SY + dh);
  dg.addColorStop(0, 'rgba(255,255,255,.09)');
  dg.addColorStop(.5, rgba(L.c, .075));
  dg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = dg; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.11)'; ctx.lineWidth = .5; ctx.stroke();
  ctx.strokeStyle = rgba(L.c, .18); ctx.lineWidth = .32;
  diamond(ctx, SX, SY, dw * .78, dh * .78); ctx.stroke();
  ctx.restore();
  /* IP 印记：印在徽记后面，是不同游戏的主要区分 */
  if (!back) glyphMark(ctx, L, SX, SY, (L.embR || 19) * 1.15, rgba(L.c, .26));
  /* 压纹花纹：2D 也画一份，货架小图才看得出花纹区别 */
  patternOverlay(ctx, L, back);
  /* 星尘 */
  for (let i = 0; i < 40; i++) {
    const x = r() * W, y = 14 + r() * (H - 28), k = .2 + r() * .7;
    star(ctx, x, y, k, 'rgba(255,255,255,' + (.25 + r() * .45).toFixed(2) + ')');
  }
  if (t >= 4) {
    for (let i = 0; i < 5; i++) {
      const x = 12 + r() * 80, y = 18 + r() * 112, k = .45 + r() * .45;
      star(ctx, x, y, k, 'rgba(255,255,255,.72)');
    }
  }
  /* 暗角 */
  const vg = ctx.createRadialGradient(SX, SY + 6, 24, SX, SY + 10, 92);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(.72, 'rgba(0,0,0,.2)');
  vg.addColorStop(1, 'rgba(0,0,0,.55)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}

/* 19 种压纹的 2D 版本（编号与着色器 pat() 一致），只画很淡的印刷纹 */
function patternOverlay(ctx, L, back) {
  const id = L.pattern | 0;
  if (!id) return;
  const col = mix(L.c, '#ffffff', .3);
  ctx.save();
  ctx.globalAlpha = back ? .045 : .08;
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = .32;
  if (id === 1) {
    for (let y = 16; y < 136; y += 2.6) { ctx.beginPath(); ctx.moveTo(6, y); ctx.lineTo(98, y); ctx.stroke(); }
  } else if (id === 2) {
    for (let k = -140; k < 200; k += 7) {
      ctx.beginPath(); ctx.moveTo(k, 10); ctx.lineTo(k + 130, 140); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k, 140); ctx.lineTo(k + 130, 10); ctx.stroke();
    }
  } else if (id === 3) {
    for (let row = -1; row < 13; row++) for (let col = -1; col < 9; col++) {
      const x = 8 + col * 10 + (row % 2 ? 5 : 0), y = 14 + row * 8.7;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + i * Math.PI / 3;
        const px = x + Math.cos(a) * 4.2, py = y + Math.sin(a) * 4.2;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.closePath(); ctx.stroke();
    }
  } else if (id === 4) {
    for (let i = 0; i < 36; i++) {
      const a = i / 36 * TAU;
      ctx.beginPath();
      ctx.moveTo(SX + Math.cos(a) * 14, SY + Math.sin(a) * 14);
      ctx.lineTo(SX + Math.cos(a) * 54, SY + Math.sin(a) * 54);
      ctx.stroke();
    }
  } else if (id === 5) {
    for (let y = 16; y < 136; y += 4.4) {
      ctx.beginPath();
      for (let x = 6; x <= 98; x += 3) {
        const yy = y + Math.sin(x * .22 + y) * 1.5;
        if (x === 6) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  } else if (id === 6) {
    for (let i = 0; i < 48; i++) {
      const x = 8 + (i * 37) % 88, y = 16 + (i * 61) % 118;
      ctx.beginPath(); ctx.arc(x, y, .5, 0, TAU); ctx.fill();
    }
  } else if (id === 7) {
    for (let x = 9; x < 98; x += 3.2) { ctx.beginPath(); ctx.moveTo(x, 14); ctx.lineTo(x, 138); ctx.stroke(); }
  } else if (id === 8) {
    for (let row = 0; row < 12; row++) for (let col = 0; col < 9; col++) {
      const x = 8 + col * 10 + (row % 2 ? 5 : 0), y = 16 + row * 9;
      ctx.beginPath(); ctx.arc(x, y, 5, Math.PI, 0); ctx.stroke();
    }
  } else if (id === 9) {
    for (let k = 0; k < 6; k++) {
      const x = 10 + k * 15;
      ctx.beginPath();
      ctx.moveTo(x, 14); ctx.lineTo(x + 4, 26); ctx.lineTo(x - 1, 38); ctx.lineTo(x + 3, 52);
      ctx.stroke();
    }
  } else if (id === 10) {
    for (let rr2 = 8; rr2 < 50; rr2 += 6) { ctx.beginPath(); ctx.arc(SX, SY, rr2, 0, TAU); ctx.stroke(); }
  } else if (id === 11) {
    for (let k = -140; k < 200; k += 8) { ctx.beginPath(); ctx.moveTo(k, 10); ctx.lineTo(k + 130, 140); ctx.stroke(); }
  } else if (id === 12) {
    for (let y = 18; y < 134; y += 4.2) for (let x = 10; x < 96; x += 4.2) {
      ctx.beginPath(); ctx.arc(x, y, .42, 0, TAU); ctx.fill();
    }
  } else if (id === 13) {
    for (let row = -1; row < 13; row++) for (let col = -1; col < 9; col++) {
      const x = 8 + col * 10.4 + (row % 2 ? 5.2 : 0), y = 14 + row * 9;
      ctx.beginPath();
      ctx.moveTo(x, y - 4.4); ctx.lineTo(x + 4.6, y + 2.2); ctx.lineTo(x - 4.6, y + 2.2);
      ctx.closePath(); ctx.stroke();
    }
  } else if (id === 14) {
    for (let row = 0; row < 12; row++) {
      const y = 16 + row * 10;
      for (let x = 6 + (row % 2) * 5; x < 98; x += 9) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 5.4, y); ctx.stroke();
      }
    }
  } else if (id === 15) {
    for (let k = 1; k < 9; k++) {
      const s2 = k * 5.6;
      ctx.strokeRect(SX - s2, SY - s2, s2 * 2, s2 * 2);
    }
  } else if (id === 16) {
    for (let k = -140; k < 200; k += 6.4) {
      ctx.beginPath(); ctx.moveTo(k, 10); ctx.lineTo(k + 130, 140); ctx.stroke();
    }
    for (let k = -140; k < 200; k += 12.8) {
      ctx.beginPath(); ctx.moveTo(k, 140); ctx.lineTo(k + 130, 10); ctx.stroke();
    }
  } else if (id === 17) {
    for (let row = -1; row < 13; row++) for (let col = -1; col < 9; col++) {
      const x = 8 + col * 11 + (row % 2 ? 5.5 : 0), y = 14 + row * 9.5;
      ctx.beginPath();
      ctx.moveTo(x, y + 4); ctx.lineTo(x + 5, y - 4.5); ctx.lineTo(x + 10, y + 4);
      ctx.stroke();
    }
  } else if (id === 18) {
    for (let x = 9; x < 98; x += 6.4) {
      for (let y = 16; y < 136; y += 10) {
        if (((x + y) / 3 | 0) % 3 === 0) continue;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 5.4); ctx.stroke();
      }
    }
  } else if (id === 19) {              // 双波叠纹
    for (let y = 16; y < 136; y += 4.4) {
      ctx.beginPath();
      for (let x = 6; x <= 98; x += 3) {
        const yy = y + Math.sin(x * .18) * 1.7 + Math.sin(x * .07 + 1.2) * 1.1;
        if (x === 6) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  } else if (id === 20) {              // 棋盘格
    for (let row = 0; row < 11; row++) for (let col = 0; col < 8; col++) {
      if ((row + col) % 2) continue;
      const x = 8 + col * 11 + (row % 2 ? 5 : 0), y = 16 + row * 11;
      ctx.strokeRect(x, y, 9.4, 9.4);
    }
  } else if (id === 21) {              // 人字纹
    for (let row = 0; row < 9; row++) for (let col = 0; col < 6; col++) {
      const x = 10 + col * 15 + (row % 2 ? 7 : 0), y = 22 + row * 13;
      ctx.beginPath();
      ctx.moveTo(x - 6, y + 5); ctx.lineTo(x, y - 4); ctx.lineTo(x + 6, y + 5);
      ctx.stroke();
    }
  } else if (id === 22) {              // 螺旋弧
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(SX, SY, 7 + i * 8, i * 1.15, i * 1.15 + 2.35);
      ctx.stroke();
    }
  } else if (id === 23) {              // 十字点阵
    for (let row = 0; row < 9; row++) for (let col = 0; col < 8; col++) {
      const x = 12 + col * 11 + (row % 2 ? 5 : 0), y = 18 + row * 13;
      ctx.beginPath();
      ctx.moveTo(x - 3.4, y); ctx.lineTo(x + 3.4, y);
      ctx.moveTo(x, y - 3.4); ctx.lineTo(x, y + 3.4);
      ctx.stroke();
    }
  } else {                             // 24 环链
    for (let row = 0; row < 10; row++) for (let col = 0; col < 8; col++) {
      const x = 10 + col * 11 + (row % 2 ? 5 : 0), y = 16 + row * 12;
      ctx.beginPath(); ctx.arc(x, y, 4.2, 0, TAU); ctx.stroke();
      if ((row + col) % 2 === 0) {
        ctx.beginPath(); ctx.arc(x + 5.5, y + 6, 3.2, 0, TAU); ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/* ---------------- 封口：圆珠压纹脊 ---------------- */
/* 珠子的相位必须和 3D 封口压纹一致，否则两层会打拍出现摩尔纹。 */
function seals(ctx, L) {
  const h = (L.sealW ? L.sealW : .089) * H;
  const M = metalOf(L);
  const freq = L.crimpFreq || 300;
  const pitch = W * TAU / freq;
  const first = W * (Math.PI / 2) / freq;
  for (const band of [{ y: 0, dir: 1 }, { y: H - h, dir: -1 }]) {
    const bg = ctx.createLinearGradient(0, band.y, 0, band.y + h);
    bg.addColorStop(0, mix(M.dk, L.b, .45));
    bg.addColorStop(.35, mix(M.lo, L.b, .35));
    bg.addColorStop(.62, mix(M.dk, L.b, .55));
    bg.addColorStop(1, mix(M.lo, L.b, .2));
    ctx.fillStyle = bg; ctx.fillRect(0, band.y, W, h);
    for (let x = first - pitch; x < W + pitch; x += pitch) {
      const g2 = ctx.createLinearGradient(x - pitch / 2, 0, x + pitch / 2, 0);
      g2.addColorStop(0, rgba(M.dk, .5));
      g2.addColorStop(.18, rgba(M.mid, .5));
      g2.addColorStop(.48, rgba(M.hi, .46));
      g2.addColorStop(.74, rgba(M.mid, .32));
      g2.addColorStop(1, rgba(M.dk, .55));
      ctx.fillStyle = g2;
      ctx.fillRect(x - pitch / 2, band.y + .6, pitch, h - 1.2);
    }
    const edge = band.dir > 0 ? band.y + h : band.y;
    ctx.fillStyle = 'rgba(255,255,255,.32)'; ctx.fillRect(0, edge - .35, W, .5);
    ctx.fillStyle = 'rgba(0,0,0,.42)';
    ctx.fillRect(0, band.dir > 0 ? band.y - .4 : band.y + h - .1, W, .5);
  }
}

/* ---------------- 边框 ----------------
   低档：45° 切角银色发丝框（参考稿 B）
   高档：金色 art-deco 阶梯切角框 + 内双线（参考稿 A） */
function frame(ctx, L) {
  const M = metalOf(L);
  const t = L.tier || 1;
  const sh = (L.sealW || .089) * H;
  const x = 6, y = sh + 3.4, w = W - 12, h = H - 2 * sh - 6.8, c = 7;
  if (t >= 4) {
    ctx.strokeStyle = rgba(M.hi, .78); ctx.lineWidth = .85;
    stairChamfer(ctx, x, y, w, h, c, t >= 5 ? 4 : 3); ctx.stroke();
    ctx.strokeStyle = rgba(M.mid, .58); ctx.lineWidth = .45;
    chamfer(ctx, x + 2.8, y + 2.8, w - 5.6, h - 5.6, c - 1.8); ctx.stroke();
    /* 四角阶梯括号（art-deco 的「爪」） */
    ctx.strokeStyle = rgba(M.hi, .82); ctx.lineWidth = .64;
    for (const [cx2, cy2, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx2 + sx * 2.6, cy2 + sy * 13);
      ctx.lineTo(cx2 + sx * 2.6, cy2 + sy * 9.6);
      ctx.lineTo(cx2 + sx * 6, cy2 + sy * 9.6);
      ctx.lineTo(cx2 + sx * 6, cy2 + sy * 6.2);
      ctx.lineTo(cx2 + sx * 9.4, cy2 + sy * 6.2);
      ctx.lineTo(cx2 + sx * 9.4, cy2 + sy * 2.6);
      ctx.stroke();
    }
    /* 上下中点的菱形节点 */
    for (const [px, py] of [[x + w / 2, y], [x + w / 2, y + h]]) {
      ctx.fillStyle = rgba(M.hi, .78);
      ctx.beginPath();
      ctx.moveTo(px, py - 1.5); ctx.lineTo(px + 1.5, py); ctx.lineTo(px, py + 1.5); ctx.lineTo(px - 1.5, py);
      ctx.closePath(); ctx.fill();
    }
  } else {
    ctx.strokeStyle = rgba(M.hi, .64); ctx.lineWidth = .55;
    chamfer(ctx, x, y, w, h, c); ctx.stroke();
    ctx.strokeStyle = rgba(L.c, .55); ctx.lineWidth = .3;
    chamfer(ctx, x + 1.8, y + 1.8, w - 3.6, h - 3.6, c - 1.2); ctx.stroke();
    /* 参考稿 B 的角上小台阶 */
    ctx.strokeStyle = rgba(M.hi, .42); ctx.lineWidth = .34;
    for (const [cx2, cy2, sx, sy] of [[x, y, 1, 1], [x + w, y + h, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx2 + sx * c, cy2 + sy * 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx2 + sx * 1.2, cy2 + sy * 4.4);
      ctx.lineTo(cx2 + sx * 4.4, cy2 + sy * 4.4);
      ctx.stroke();
    }
    if (t >= 3) {
      ctx.strokeStyle = rgba(M.mid, .5); ctx.lineWidth = .4;
      for (const [cx2, cy2, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(cx2 + sx * 1.8, cy2 + sy * 10.4);
        ctx.lineTo(cx2 + sx * 1.8, cy2 + sy * 7.6);
        ctx.lineTo(cx2 + sx * 4.6, cy2 + sy * 7.6);
        ctx.lineTo(cx2 + sx * 4.6, cy2 + sy * 4.8);
        ctx.lineTo(cx2 + sx * 7.4, cy2 + sy * 4.8);
        ctx.stroke();
      }
    }
  }
}

/* ---------------- 中心发散光束（参考稿 A） ----------------
   射线端点落在菱形边界上，整体形成一个菱形爆发 */
function rayBurst(ctx, L, cx, cy, R, ratio) {
  const t = L.tier || 1;
  const n = t >= 5 ? 52 : t >= 4 ? 34 : t >= 3 ? 16 : 0;
  if (!n) return;
  const M = metalOf(L);
  const sc = t >= 4 ? 1 : .82;
  const hw = W * .42 * sc, hh = H * .35 * sc;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(((L.seed || 1) % 100) / 100 * TAU);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + Math.PI / 4;
    const ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
    const d = 1 / (ca / hw + sa / hh);
    const long = i % 2 === 0;
    const r0 = R * .92;
    const r1 = d * (long ? 1 : .84);
    ctx.strokeStyle = rgba(long ? M.mid : L.c, long ? .44 : .26);
    ctx.lineWidth = long ? .32 : .22;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------------- 星盘环（参考稿 A 的双层带刻度环） ---------------- */
function astrolabe(ctx, L, cx, cy, R) {
  const t = L.tier || 1;
  const M = metalOf(L);
  const rings = t >= 4 ? 2 : 1;
  for (let i = 0; i < rings; i++) {
    const rr2 = R * (i ? .9 : 1.08);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(i ? -.5 : .26);
    ctx.strokeStyle = rgba(L.c, t >= 4 ? .58 : .4);
    ctx.lineWidth = .3;
    ctx.beginPath(); ctx.ellipse(0, 0, rr2, rr2 * .92, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(M.hi, .3); ctx.lineWidth = .16;
    ctx.beginPath(); ctx.ellipse(0, 0, rr2 * .93, rr2 * .86, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(M.mid, .3); ctx.lineWidth = .2;
    for (let k = 0; k < 36; k++) {
      const a = k / 36 * TAU;
      const l = k % 3 === 0 ? .1 : .055;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2 * .92);
      ctx.lineTo(Math.cos(a) * rr2 * (1 + l), Math.sin(a) * rr2 * .92 * (1 + l));
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* ---------------- 轨道椭圆 + 行星节点 ---------------- */
function orbitRings(ctx, L, cx, cy, R, r) {
  const M = metalOf(L);
  const nodeA = r() * TAU;
  for (const rot of [.42, -.78]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.strokeStyle = rgba(M.hi, .3); ctx.lineWidth = .22;
    ctx.beginPath(); ctx.ellipse(0, 0, R * 1.5, R * .46, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  const px = cx + Math.cos(nodeA) * R * 1.4, py = cy + Math.sin(nodeA) * R * .5;
  const pg = ctx.createRadialGradient(px - .5, py - .5, 0, px, py, 1.6);
  pg.addColorStop(0, M.hi); pg.addColorStop(.5, M.mid); pg.addColorStop(1, M.lo);
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.arc(px, py, 1.6, 0, TAU); ctx.fill();
  ctx.strokeStyle = rgba(M.hi, .45); ctx.lineWidth = .18;
  ctx.beginPath(); ctx.ellipse(px, py, 2.6, .9, nodeA, 0, TAU); ctx.stroke();
}

/* ---------------- 星座连线 ---------------- */
function constellation(ctx, L, cx, cy, R, r) {
  const nodes = [];
  for (let i = 0; i < 7; i++) {
    const a = r() * TAU, d = R * (1.12 + r() * .28);
    nodes.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * .78]);
  }
  ctx.strokeStyle = rgba(L.c, .5); ctx.lineWidth = .24;
  for (let i = 0; i < nodes.length - 1; i++) {
    if (r() < .35) continue;
    ctx.beginPath(); ctx.moveTo(nodes[i][0], nodes[i][1]); ctx.lineTo(nodes[i + 1][0], nodes[i + 1][1]); ctx.stroke();
  }
  for (const [nx, ny] of nodes) {
    ctx.fillStyle = rgba('#ffffff', .72);
    ctx.beginPath(); ctx.arc(nx, ny, .4, 0, TAU); ctx.fill();
  }
}

/* ---------------- 徽记：四芒星 + 核心 + 星盘环 + 星座 + 放射线 ---------------- */
function emblem(ctx, L, cx, cy, R, small) {
  const M = metalOf(L);
  const t = L.tier || 1;
  const ratio = L.embRatio || 1;
  const r = rng((L.seed || 1) + (small ? 555 : 17));
  if (!small) {
    const g = ctx.createRadialGradient(cx, cy, R * .18, cx, cy, R * 1.95);
    g.addColorStop(0, rgba(L.c, .3));
    g.addColorStop(.44, rgba(L.c, .1));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.95, 0, TAU); ctx.fill();
    rayBurst(ctx, L, cx, cy, R, ratio);
    astrolabe(ctx, L, cx, cy, R);
    if (t >= 4) { orbitRings(ctx, L, cx, cy, R, r); constellation(ctx, L, cx, cy, R, r); }
  }
  /* 主体：内凹曲线四芒星（竖长十字星形，纵横比来自 embRatio） */
  const rx = R * ratio;
  ctx.save();
  astroid(ctx, cx, cy, R, ratio);
  ctx.clip();
  const g = ctx.createLinearGradient(cx - rx, cy - R, cx + rx, cy + R);
  g.addColorStop(0, M.hi);
  g.addColorStop(.32, M.mid);
  g.addColorStop(.7, mix(M.mid, M.hi, .45));
  g.addColorStop(1, M.mid);
  ctx.fillStyle = g;
  ctx.fillRect(cx - rx * 1.3, cy - R * 1.3, rx * 2.6, R * 2.6);
  /* 拉丝 */
  ctx.globalAlpha = .17;
  ctx.strokeStyle = M.hi; ctx.lineWidth = .2;
  for (let i = 0; i < 24; i++) {
    const yy = cy - R + r() * R * 2;
    ctx.beginPath();
    ctx.moveTo(cx - rx * 1.3, yy);
    ctx.lineTo(cx + rx * 1.3, yy + (r() - .5) * 2.4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  /* 明暗：左上受光、右下压暗 */
  const sh2 = ctx.createLinearGradient(cx - rx, cy - R, cx + rx * .4, cy + R);
  sh2.addColorStop(0, 'rgba(255,255,255,.24)');
  sh2.addColorStop(.55, 'rgba(0,0,0,0)');
  sh2.addColorStop(1, 'rgba(0,0,0,.06)');
  ctx.fillStyle = sh2;
  ctx.fillRect(cx - rx * 1.3, cy - R * 1.3, rx * 2.6, R * 2.6);
  /* 金属面上的长条镜面高光：没有它，3D 里星体在暗环境会整块发暗 */
  const hg = ctx.createLinearGradient(cx - rx, cy - R, cx + rx, cy + R);
  hg.addColorStop(0, 'rgba(255,255,255,0)');
  hg.addColorStop(.38, 'rgba(255,255,255,.18)');
  hg.addColorStop(.5, 'rgba(255,255,255,.46)');
  hg.addColorStop(.62, 'rgba(255,255,255,.14)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(cx - rx * 1.3, cy - R * 1.3, rx * 2.6, R * 2.6);
  ctx.restore();
  /* 浮雕厚度：右下暗缘（明暗交界）+ 左上倒角高光 + 外投影 */
  ctx.save();
  ctx.translate(.7, .8);
  astroid(ctx, cx, cy, R, ratio);
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  ctx.fill();
  ctx.restore();
  ctx.save();
  astroid(ctx, cx, cy, R, ratio);
  ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 1;
  astroid(ctx, cx, cy, R, ratio); ctx.stroke();
  ctx.strokeStyle = rgba(M.hi, .82); ctx.lineWidth = .7;
  ctx.translate(-.5, -.6);
  astroid(ctx, cx, cy, R, ratio); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = rgba(M.hi, .88); ctx.lineWidth = .42;
  astroid(ctx, cx, cy, R, ratio); ctx.stroke();
  /* 星心：低档内凹圆盘（参考稿 B），高档发光球核（参考稿 A） */
  if (t <= 2) {
    const cr = R * .26;
    const dg = ctx.createRadialGradient(cx - cr * .3, cy - cr * .35, cr * .1, cx, cy, cr);
    dg.addColorStop(0, mix(M.mid, '#000000', .16));
    dg.addColorStop(1, mix(M.lo, '#000000', .3));
    ctx.fillStyle = dg;
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(M.hi, .5); ctx.lineWidth = .34;
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = .3;
    ctx.beginPath(); ctx.arc(cx, cy, cr, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = .3;
    ctx.beginPath(); ctx.arc(cx, cy, cr, Math.PI * .05, Math.PI * .95); ctx.stroke();
  } else {
    const cr = R * .27;
    const cg = ctx.createRadialGradient(cx - cr * .28, cy - cr * .3, 0, cx, cy, cr);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(.3, '#fffdf4');
    cg.addColorStop(.56, mix(M.hi, L.c, .5));
    cg.addColorStop(.8, L.c);
    cg.addColorStop(1, rgba(L.c, .2));
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(M.hi, .7); ctx.lineWidth = .3;
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    ctx.beginPath(); ctx.ellipse(cx - cr * .3, cy - cr * .34, cr * .2, cr * .13, -.5, 0, TAU); ctx.fill();
  }
}

/* ---------------- 排版件 ---------------- */
function spaced(ctx, text, cx, y, gap) {
  const chars = Array.from(text);
  let total = 0;
  for (const ch of chars) total += ctx.measureText(ch).width + gap;
  total -= gap;
  let x = cx - total / 2;
  ctx.textAlign = 'left';
  for (const ch of chars) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + gap; }
  ctx.textAlign = 'center';
}

/** 顶部字标带：ORRERY（拉丁字标是应用自己的名字，不是参考站的）。
    高档：上方一颗小四芒星 + 竖直中轴线贯穿全幅（参考稿 A）
    低档：两侧短线 + 星光（参考稿 B） */
function wordmark(ctx, L) {
  const M = metalOf(L);
  const t = L.tier || 1;
  const y = 24.8;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = (t >= 4 ? '600 ' : '500 ') + (t >= 4 ? 5.2 : 4.5) + 'px ' + FONT;
  ctx.fillStyle = rgba(M.hi, t >= 4 ? 1 : .88);
  spaced(ctx, 'ORRERY', 46, y, t >= 4 ? 3.4 : 2.7);
  if (t >= 4) {
    const top = SY - (L.embR || 20), bot = SY + (L.embR || 20);
    ctx.strokeStyle = rgba(M.mid, .5); ctx.lineWidth = .3;
    ctx.beginPath(); ctx.moveTo(46, 18.8); ctx.lineTo(46, top - 1.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(46, bot + 1.2); ctx.lineTo(46, 132.4); ctx.stroke();
    star(ctx, 46, 17.2, 1.15, rgba(M.hi, .95));
    star(ctx, 46, 133.9, 1, rgba(M.hi, .85));
  } else {
    for (const d of [-1, 1]) {
      const x0 = 46 + d * 22;
      ctx.strokeStyle = rgba(M.hi, .45); ctx.lineWidth = .3;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + d * 5.4, y); ctx.stroke();
      star(ctx, x0 + d * 7.4, y, .7, rgba(M.hi, .8));
    }
  }
}

/** 右上角张数铭牌：浅底深字的多边形牌（参考稿 A / B 都是浅底黑字） */
function plaque(ctx, L) {
  const M = metalOf(L);
  const t = L.tier || 1;
  const label = L.count + '张';
  ctx.font = '800 5px ' + FONT;
  const w = ctx.measureText(label).width + 7, h = 8.2, x = 84 - w, y = 15.2;
  ctx.beginPath();
  if (t >= 4) {
    const c = 2.4;
    ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h); ctx.lineTo(x, y + h / 2);
    ctx.closePath();
  } else {
    const c = 2.2;
    ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c);
    ctx.closePath();
  }
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(250,248,242,.96)');
  g.addColorStop(1, 'rgba(226,222,212,.92)');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = rgba(t >= 4 ? M.lo : M.mid, .9); ctx.lineWidth = .5; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = .2;
  ctx.stroke();
  ctx.fillStyle = '#14161f';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + .4);
}

/** 底部标题：高档金渐变 + 描边，低档纯白黑体（参考稿 A / B 的层次差） */
function titleBlock(ctx, L) {
  const M = metalOf(L);
  const t = L.tier || 1;
  const words = String(L.name);
  const maxW = 74;
  ctx.font = '800 11.6px ' + FONT;
  let lines = [words];
  /* 先按原字号量一次，太长才拆两行（原来先缩字号再判断，两行分支永远进不去） */
  if (ctx.measureText(words).width > maxW && words.length > 4) {
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid), words.slice(mid)];
  }
  let size = fitText(ctx, lines[0], maxW, 11.6, 800);
  if (lines.length > 1) size = Math.min(size, fitText(ctx, lines[1], maxW, size, 800));
  ctx.font = '800 ' + size.toFixed(2) + 'px ' + FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const base = lines.length > 1 ? 96 : 100;
  /* 标题暗底：参考稿 A 的标题压在深色装饰区上，没有暗底金色标题会糊掉 */
  const top = base - (lines.length - 1) * (size + 1.4) - size;
  const scrim = ctx.createRadialGradient(46, top + size * .5, 3, 46, top + size * .5, 46);
  scrim.addColorStop(0, 'rgba(0,0,0,.52)');
  scrim.addColorStop(.5, 'rgba(0,0,0,.26)');
  scrim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = scrim;
  ctx.fillRect(2, top - 7, W - 4, (base + 2 - top) + 11);
  lines.forEach((ln, i) => {
    const ly = base - (lines.length - 1 - i) * (size + 1.4);
    if (t >= 4) {
      const g = ctx.createLinearGradient(0, ly - size, 0, ly + 1);
      g.addColorStop(0, M.hi); g.addColorStop(.46, M.mid); g.addColorStop(1, M.lo);
      ctx.save();
      ctx.shadowColor = rgba(M.mid, .6); ctx.shadowBlur = 3.2;
      ctx.fillStyle = g; ctx.fillText(ln, 46, ly);
      ctx.restore();
      ctx.strokeStyle = 'rgba(28,10,0,.62)'; ctx.lineWidth = .36;
      ctx.strokeText(ln, 46, ly);
    } else if (t === 3) {
      const g = ctx.createLinearGradient(0, ly - size, 0, ly + 1);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#c3cdde');
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 2.2;
      ctx.fillStyle = g; ctx.fillText(ln, 46, ly);
      ctx.restore();
      ctx.strokeStyle = 'rgba(0,0,0,.34)'; ctx.lineWidth = .26; ctx.strokeText(ln, 46, ly);
    } else {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.78)'; ctx.shadowBlur = 2.4;
      ctx.fillStyle = '#ffffff'; ctx.fillText(ln, 46, ly);
      ctx.restore();
      ctx.strokeStyle = 'rgba(0,0,0,.26)'; ctx.lineWidth = .22; ctx.strokeText(ln, 46, ly);
    }
  });
}

/** 标题下的装饰分隔线（高档：art-deco 尖头分隔线 + 小四芒星） */
function divider(ctx, L) {
  const t = L.tier || 1;
  if (t < 4) return;
  const M = metalOf(L);
  const y = 108;
  ctx.strokeStyle = rgba(M.mid, .6); ctx.lineWidth = .32;
  ctx.beginPath(); ctx.moveTo(23, y); ctx.lineTo(40.5, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(51.5, y); ctx.lineTo(69, y); ctx.stroke();
  ctx.strokeStyle = rgba(M.hi, .7); ctx.lineWidth = .34;
  ctx.beginPath();
  ctx.moveTo(23, y); ctx.lineTo(27, y - 1.5); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(69, y); ctx.lineTo(65, y - 1.5); ctx.stroke();
  star(ctx, 46, y, .95, rgba(M.hi, .95));
}

/** 档位徽章轮廓：低档八边形 / 中档盾形 / 高档六边形。
    正面贴图与遮罩贴图共用同一个函数，否则全息箔的形状会和画出来的对不上 */
function badgePath(ctx, L, cx, cy) {
  const t = L.tier || 1;
  const w2 = 11, h2 = 6.3;
  ctx.beginPath();
  if (t <= 2) {
    const c = 2.3;
    ctx.moveTo(cx - w2 + c, cy - h2); ctx.lineTo(cx + w2 - c, cy - h2);
    ctx.lineTo(cx + w2, cy - h2 + c); ctx.lineTo(cx + w2, cy + h2 - c);
    ctx.lineTo(cx + w2 - c, cy + h2); ctx.lineTo(cx - w2 + c, cy + h2);
    ctx.lineTo(cx - w2, cy + h2 - c); ctx.lineTo(cx - w2, cy - h2 + c);
    ctx.closePath();
  } else if (t === 3) {
    ctx.moveTo(cx - w2, cy - h2); ctx.lineTo(cx + w2, cy - h2);
    ctx.lineTo(cx + w2, cy + h2 * .2);
    ctx.quadraticCurveTo(cx + w2 * .55, cy + h2 * 1.3, cx, cy + h2 * 1.7);
    ctx.quadraticCurveTo(cx - w2 * .55, cy + h2 * 1.3, cx - w2, cy + h2 * .2);
    ctx.closePath();
  } else {
    ctx.moveTo(cx - w2, cy); ctx.lineTo(cx - w2 * .5, cy - h2);
    ctx.lineTo(cx + w2 * .5, cy - h2); ctx.lineTo(cx + w2, cy);
    ctx.lineTo(cx + w2 * .5, cy + h2); ctx.lineTo(cx - w2 * .5, cy + h2);
    ctx.closePath();
  }
}

/** 档位徽章：低档八边形 / 中档盾形 / 高档六边形。
    基础种类显示包自身的档次（罗马数字）；游戏包显示 IP 印记。
    徽章颜色走包体金属色：低档银、高档金，不再借用稀有度色。 */
function tierBadge(ctx, L, cx, cy) {
  const M = metalOf(L);
  const t = L.tier || 1;
  const isIP = L.badgeKind === 'ip';
  const letter = L.badgeTier || 'I';
  const color = isIP ? L.c : M.mid;
  const h2 = 6.3;
  badgePath(ctx, L, cx, cy);
  if (t >= 4 || isIP) {
    const g = ctx.createLinearGradient(0, cy - h2, 0, cy + h2 * 1.4);
    g.addColorStop(0, rgba(color, .95));
    g.addColorStop(1, rgba(color, .45));
    ctx.fillStyle = g; ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(8,10,18,.55)'; ctx.fill();
  }
  ctx.strokeStyle = rgba(t >= 4 ? M.hi : M.mid, .85); ctx.lineWidth = .5; ctx.stroke();
  if (t >= 4) {
    ctx.strokeStyle = rgba(M.lo, .6); ctx.lineWidth = .22; ctx.stroke();
  }
  if (isIP) {
    const gl = Object.assign({}, L, { glyphScale: 1 });
    glyphMark(ctx, gl, cx, cy, 4.3, t >= 4 ? rgba(M.hi, .95) : rgba('#ffffff', .92));
  } else {
    ctx.fillStyle = t >= 4 ? M.hi : rgba('#ffffff', .92);
    ctx.font = '800 ' + (letter.length > 1 ? 5.4 : 6.2) + 'px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(letter, cx, cy - .2);
  }
  /* 低档：徽章两侧的横线 + 星光（参考稿 B） */
  if (t <= 3) {
    ctx.strokeStyle = rgba(M.hi, .42); ctx.lineWidth = .3;
    ctx.beginPath(); ctx.moveTo(17, cy); ctx.lineTo(31.5, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(60.5, cy); ctx.lineTo(75, cy); ctx.stroke();
    star(ctx, 33.4, cy, .62, rgba(M.hi, .8));
    star(ctx, 58.6, cy, .62, rgba(M.hi, .8));
  }
}

/* ---------------- 贴图 ---------------- */
function rainbowFoil(ctx, L, outline) {
  if (L.tier !== 5 || L.badgeKind !== 'tier') return;
  const sw = (L.sealW || .089) * H;
  const gradient = ctx.createLinearGradient(3, sw, 88, H - sw);
  ['#b477ff', '#658fff', '#39d8cf', '#ffe192', '#f17ed2'].forEach((color, i) => gradient.addColorStop(i / 4, color));
  ctx.save();
  if (outline) {
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1.3;
    stairChamfer(ctx, 6, sw + 3.4, W - 12, H - 2 * sw - 6.8, 7, 4);
    ctx.stroke();
    astroid(ctx, SX, SY, L.embR, L.embRatio);
    ctx.lineWidth = .95;
    ctx.stroke();
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = .60;
    ctx.fillStyle = gradient;
    ctx.fillRect(0, sw, W, H - 2 * sw);
  }
  ctx.restore();
}


/* 1.3: bold foil ornament over the original 1.0.4 print and IP identities. */
function carnivalAccent(ctx,L){
 const t=L.tier||1,ip=L.badgeKind==='ip',family=ip?(L.glyph||0)%5:t-1;
 const rnd=rng((L.seed||123)+911),sw=(L.sealW||.089)*H;
 ctx.save();ctx.beginPath();ctx.rect(3,sw+2,W-6,H-sw*2-4);ctx.clip();
 const ink=ctx.createLinearGradient(8,25,86,113);
 (t===5&&!ip?['#c27cff','#41ecf3','#ffe482','#ff82d6']:['#fff9ec',L.d,L.c,'#ffffff']).forEach((c,i)=>ink.addColorStop(i/3,c));
 ctx.strokeStyle=ink;ctx.fillStyle=ink;ctx.globalAlpha=.62;ctx.lineWidth=.7;
 if(family===0){
   for(let i=0;i<7;i++){ctx.beginPath();ctx.moveTo(3,35+i*4);ctx.lineTo(23,18+i*4);ctx.stroke();}
   for(let i=0;i<18;i++){ctx.beginPath();ctx.arc(7+rnd()*11,65+rnd()*45,.45+rnd()*.35,0,Math.PI*2);ctx.fill();}
 }else if(family===1){
   for(let i=0;i<5;i++){ctx.lineWidth=i===2?2.8:.7;ctx.beginPath();ctx.moveTo(-9,91+i*3);ctx.bezierCurveTo(50,79+i*3,37,26+i*4,102,17+i*4);ctx.stroke();}
 }else if(family===2){
   ctx.save();ctx.translate(SX,SY);ctx.rotate(-.35);for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(0,0,35+i*4,17+i*3,0,0,Math.PI*2);ctx.stroke();}ctx.restore();
   star(ctx,15,94,3,ink);star(ctx,79,37,2.4,ink);
 }else if(family===3){
   for(let i=0;i<13;i++){const a=(-140+i*13)*Math.PI/180;ctx.beginPath();ctx.moveTo(SX+Math.cos(a)*29,SY+Math.sin(a)*29);ctx.lineTo(SX+Math.cos(a)*45,SY+Math.sin(a)*45);ctx.stroke();}
   for(const x of [9,83]){ctx.beginPath();ctx.moveTo(x,24);ctx.lineTo(x,102);ctx.stroke();star(ctx,x,30,2.3,ink);star(ctx,x,96,2.3,ink);}
 }else{
   for(let i=0;i<14;i++){const a=i*Math.PI/7,rad=30+rnd()*7;ctx.globalAlpha=.35+rnd()*.4;ctx.beginPath();ctx.moveTo(SX+Math.cos(a)*rad,SY+Math.sin(a)*rad);ctx.lineTo(SX+Math.cos(a+.11)*44,SY+Math.sin(a+.11)*44);ctx.lineTo(SX+Math.cos(a+.27)*34,SY+Math.sin(a+.27)*34);ctx.closePath();ctx.fill();}
   ctx.globalAlpha=.7;ctx.lineWidth=1.1;ctx.strokeRect(5.5,sw+3,W-11,H-sw*2-6);
 }
 // Every pack instance has a visible foil accent, with stable IP hue.
 ctx.globalAlpha=.85;const offset=(L.serial||1)%3;
 for(let i=0;i<3;i++){ctx.fillStyle=L.stripes[(i+offset)%L.stripes.length];ctx.fillRect(6+i*3.4,H-sw-7-offset,2.2,4+offset);}
 ctx.restore();
}

function paintFront(canvas, L) {
  const ctx = canvas.getContext('2d'), s = canvas.width / W;
  ctx.setTransform(s, 0, 0, canvas.height / H, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ground(ctx, L, false);
  rainbowFoil(ctx, L, false);
  seals(ctx, L);
  frame(ctx, L);
  carnivalAccent(ctx,L);
  emblem(ctx, L, SX, SY, L.embR || 19, false);
  rainbowFoil(ctx, L, true);
  wordmark(ctx, L);
  plaque(ctx, L);
  titleBlock(ctx, L);
  divider(ctx, L);
  tierBadge(ctx, L, 46, 115);
}

/** 背面贴图（徽记中心与 3D 压印一致：设计坐标 46,58） */
function paintBack(canvas, L) {
  const ctx = canvas.getContext('2d'), s = canvas.width / W;
  ctx.setTransform(s, 0, 0, canvas.height / H, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ground(ctx, L, true);
  rainbowFoil(ctx, L, false);
  seals(ctx, L);
  frame(ctx, L);
  emblem(ctx, L, SX, SY, (L.embR || 19) * .6, true);
  const M = metalOf(L);
  ctx.fillStyle = rgba(M.hi, .88);
  ctx.font = '600 6px ' + FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  spaced(ctx, L.short || L.name, SX, 92, 1.6);
  ctx.fillStyle = rgba(M.mid, .78);
  ctx.font = '600 4.4px ' + FONT;
  spaced(ctx, '二游万象', SX, 102, 2.2);
}

/** 遮罩贴图：R = 全息箔，G = 金属箔（封口 + 徽记 + 标题 + 边框 + 徽章） */
function paintMask(canvas, L) {
  const ctx = canvas.getContext('2d'), s = canvas.width / W;
  ctx.setTransform(s, 0, 0, canvas.height / H, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  const sw = (L.sealW || .089) * H, t = L.extras || 0;
  if (t >= 1) {
    ctx.globalAlpha = L.tier === 5 && L.badgeKind === 'tier' ? .42 : (t === 1 ? .07 : t === 2 ? .11 : .16);
    ctx.fillStyle = 'rgb(255,0,0)';
    ctx.fillRect(0, sw, W, H - 2 * sw);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = 'rgb(0,255,0)';
  ctx.fillRect(0, 0, W, sw); ctx.fillRect(0, H - sw, W, sw);
  ctx.globalAlpha = .1;
  ctx.strokeStyle = 'rgb(0,255,0)'; ctx.lineWidth = 1.4;
  const sh = sw + 3.4, fw = W - 12, fh = H - 2 * sw - 6.8;
  chamfer(ctx, 6, sh, fw, fh, 7); ctx.stroke();
  ctx.globalAlpha = .34;
  ctx.fillStyle = 'rgb(0,255,0)';
  astroid(ctx, SX, SY, L.embR || 20, L.embRatio || 1); ctx.fill();
  ctx.globalAlpha = .5;
  ctx.fillStyle = 'rgb(255,0,0)';
  astroid(ctx, SX, SY, (L.embR || 20) * .27, L.embRatio || 1); ctx.fill();
  /* 档位徽章：填充走全息 + 金属（形状必须和正面画的一致） */
  if (L.tier >= 4 || L.badgeKind === 'ip') {
    ctx.globalAlpha = .5;
    ctx.fillStyle = 'rgb(255,0,0)';
    badgePath(ctx, L, 46, 115); ctx.fill();
    ctx.globalAlpha = .3;
    ctx.fillStyle = 'rgb(0,255,0)';
    badgePath(ctx, L, 46, 115); ctx.fill();
  }
  ctx.globalAlpha = .4;
  ctx.fillStyle = 'rgb(0,255,0)';
  const words = String(L.name);
  let size = fitText(ctx, words, 74, 11.6, 800);
  ctx.font = '800 ' + size.toFixed(2) + 'px ' + FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  if (ctx.measureText(words).width > 74 && words.length > 4) {
    const mid = Math.ceil(words.length / 2);
    size = fitText(ctx, words.slice(0, mid), 74, 11.6, 800);
    ctx.font = '800 ' + size.toFixed(2) + 'px ' + FONT;
    ctx.fillText(words.slice(0, mid), 46, 96);
    ctx.fillText(words.slice(mid), 46, 100);
  } else {
    ctx.fillText(words, 46, 100);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** 摄影棚环境（等距柱状）：主柔光箱 + 侧条灯 + 底部反光板
    打光方案（顾问未给结论，按参考稿的布光自己定的）：
      主光：顶部大柔光箱，负责箔面的长条镜面高光（横向拉长的高光带）
      轮廓光：左右两条窄条灯，把封口珠脊和包边「切」出来
      补光：右下冷蓝，压住暗部但保留饱和度
      反光板：底部一块，把包体下缘提亮，避免死黑 */
function paintEnv(canvas) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  ctx.fillStyle = '#05060c'; ctx.fillRect(0, 0, w, h);
  const box = (cx, cy, bw, bh, col, a) => {
    const g = ctx.createRadialGradient(cx * w, cy * h, 0, cx * w, cy * h, Math.max(bw, bh) * w);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(.55, rgba(col, a * .45)); g.addColorStop(1, rgba(col, 0));
    ctx.save();
    ctx.translate(cx * w, cy * h); ctx.scale(bw / Math.max(bw, bh), bh / Math.max(bw, bh));
    ctx.translate(-cx * w, -cy * h);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.restore();
  };
  box(.5, .06, .52, .1, '#ffffff', 1);         // 主柔光箱（横长 → 箔面长条高光）
  box(.5, .015, .3, .03, '#ffffff', 1);        // 主光核心（更亮的窄条）
  box(.12, .2, .05, .2, '#fff6e8', 1);         // 左轮廓灯（窄条）
  box(.88, .2, .05, .2, '#e6f0ff', 1);         // 右轮廓灯（窄条）
  box(.2, .26, .14, .1, '#fff4e2', .9);        // 左上补光
  box(.84, .34, .04, .2, '#9fc4ff', .95);      // 右侧冷条灯
  box(.34, .46, .03, .14, '#ffd9a8', .6);      // 右下暖条
  box(.5, .9, .56, .08, '#1b2440', .95);       // 底部反光板
  box(.06, .62, .03, .12, '#ff9fd4', .3);      // 一点点品红环境
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(60,74,120,.35)'); g.addColorStop(.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(20,26,48,.5)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}

const thumbs = new Map();
/* 缩略图尺寸：货架/市场只显示到 76px 宽，用小图省掉大半绘制与编码开销（单张 12ms → 约 5ms）；
   自选弹窗的卡片更大，用大图。贴图按画布尺寸等比缩放，构图不受影响。 */
const THUMB_SIZES = { sm: [176, 287], md: [288, 470] };
/** 货架 / 卡槽用的平面缩略图（data URL，缓存） */
function thumb(L, size) {
  const dim = THUMB_SIZES[size] || THUMB_SIZES.md;
  const k = [L.key, L.serial, L.tier, L.count, L.pattern, L.badgeKind, L.embR, size || 'md'].join('|');
  if (!thumbs.has(k)) {
    if (thumbs.size >= 96) thumbs.delete(thumbs.keys().next().value);
    const c = document.createElement('canvas');
    c.width = dim[0]; c.height = dim[1];
    paintFront(c, L);
    thumbs.set(k, c.toDataURL('image/webp', size === 'sm' ? .82 : .9));
  }
  return thumbs.get(k);
}

window.PackArt = { look, paintFront, paintBack, paintMask, paintEnv, thumb, TIERS, PATTERNS, TIER_LOOK, rgba, mix, rotate, rr, star, rng, hash, FONT, metalOf, astroid, diamond, glyphMark, PROFILE_BY_ID, GAME_PROFILES, profileOf: id => PROFILE_BY_ID[id] || null };
})();
