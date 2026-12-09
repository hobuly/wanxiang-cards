/* 分享图：把角色卡与礼物码画到一张 4:5 的图上 */
(() => {
'use strict';
const C = window.Core;
const IMG = 'assets/portraits/';
const W = 1080, H = 1350;
const SANS = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif';
const MONO = 'ui-monospace,Consolas,"Courier New",monospace';

function load(src) {
  return new Promise(res => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function fitText(ctx, text, maxWidth, size, weight, family) {
  let px = size;
  do {
    ctx.font = weight + ' ' + px + 'px ' + family;
    if (ctx.measureText(text).width <= maxWidth) break;
    px -= 4;
  } while (px > 20);
  return px;
}

async function make(char, form, code, skin) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const tier = C.TIERS[char.r];

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1c1630');
  bg.addColorStop(1, '#2a2246');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, 520, 40, W / 2, 520, 640);
  glow.addColorStop(0, tier.c + 'cc');
  glow.addColorStop(1, tier.c + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const skinEntry = skin != null && skin >= 0 && (char.sk || [])[skin] ? char.sk[skin] : null;
  const entry = skinEntry || char.fm[Math.min(form, char.fm.length - 1)] || char.fm[0];
  const im = entry ? await load(IMG + entry[1]) : null;
  if (im) {
    const box = { x: 100, y: 130, w: W - 200, h: 700 };
    const s = Math.min(box.w / im.width, box.h / im.height);
    const w = im.width * s, h = im.height * s;
    ctx.drawImage(im, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  fitText(ctx, char.n, W - 200, 78, '700', SANS);
  ctx.fillText(char.n, W / 2, 950);

  ctx.fillStyle = 'rgba(255,255,255,.78)';
  const sub = [C.GAMES[char.g].name, skinEntry ? skinEntry[0] : [char.c, char.s].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
  fitText(ctx, sub, W - 240, 34, '400', SANS);
  ctx.fillText(sub, W / 2, 1006);

  const label = tier.k + ' · ' + char.rr;
  ctx.font = '700 30px ' + SANS;
  const lw = ctx.measureText(label).width + 56;
  roundRect(ctx, W / 2 - lw / 2, 1036, lw, 56, 28);
  ctx.fillStyle = tier.c;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, W / 2, 1076);

  if (code) {
    roundRect(ctx, 90, 1130, W - 180, 112, 26);
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    fitText(ctx, code, W - 240, 44, '600', MONO);
    ctx.fillText(code, W / 2, 1202);
  }

  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.font = '400 26px ' + SANS;
  ctx.fillText('二游万象 · 撕开封印，与他们相遇', W / 2, 1300);
  return cv;
}

window.Share = { make, W, H };
})();
