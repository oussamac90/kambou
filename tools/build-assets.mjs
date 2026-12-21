#!/usr/bin/env node
// Generates every Kambou brand asset (SVG, Android vector drawables, PNG, ICO)
// from brand/logo/kambou-logo-original.svg + brand/brand.json.
//
//   node tools/build-assets.mjs
//
// Output goes to brand/generated/ and is committed, so platform builds do not
// need Node/Chromium. Re-run it whenever the logo or brand colors change.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const brand = JSON.parse(readFileSync(join(ROOT, 'brand/brand.json'), 'utf8'));
const C = brand.colors;
const OUT = join(ROOT, 'brand/generated');

const original = readFileSync(join(ROOT, 'brand/logo/kambou-logo-original.svg'), 'utf8');
const WORD_PATHS = [...original.matchAll(/<path class="st3" d="([\s\S]*?)"\/>/g)]
  .map((m) => m[1].replace(/\s+/g, ' ').trim());
if (WORD_PATHS.length !== 6) throw new Error(`expected 6 wordmark paths, got ${WORD_PATHS.length}`);

// --- Mark geometry (from the official logo) ---------------------------------
// Three circles, all tangent at the bottom (y = 278). Bounding box 7..278.
const CIRCLES = [
  { cx: 142.5, cy: 142.5, r: 135.5, color: C.light },
  { cx: 142.5, cy: 162.5, r: 115.5, color: C.accent },
  { cx: 142.5, cy: 182.5, r: 95.5, color: C.primary },
];
const MARK_BOX = { x: 7, y: 7, w: 271, h: 271 };
// white-on-green variant: increasing opacity toward the centre
const WHITE_ALPHA = [0.28, 0.5, 1];

const files = new Map(); // relative path -> string | Buffer
const put = (p, c) => files.set(p, c);

// --- SVG helpers -------------------------------------------------------------
const svg = (vb, body, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${extra}>${body}</svg>\n`;
const markColor = () => CIRCLES.map((c) => `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="${c.color}"/>`).join('');
const markWhite = () =>
  CIRCLES.map((c, i) => `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="#fff" fill-opacity="${WHITE_ALPHA[i]}"/>`).join('');
const wordmark = (fill) => WORD_PATHS.map((d) => `<path fill="${fill}" d="${d}"/>`).join('');
// Coloured mark on a white disc (header logo, legacy launcher icon)
const badge = (size, markPx) => svg(`0 0 ${size} ${size}`,
  `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/><g transform="translate(${size / 2} ${size / 2}) scale(${markPx / 271}) translate(-142.5 -142.5)">${markColor()}</g>`);

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();

  // Measure the wordmark's exact bounding box with the browser.
  await page.setContent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 917 286"><g id="w">${wordmark('#000')}</g></svg>`);
  const bb = await page.evaluate(() => {
    const b = document.getElementById('w').getBBox();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  const pad = 4;
  const r1 = (n) => Math.round(n * 100) / 100;
  const WB = { x: r1(bb.x - pad), y: r1(bb.y - pad), w: r1(bb.w + 2 * pad), h: r1(bb.h + 2 * pad) };
  // Full horizontal logo: mark + wordmark
  const LB = { x: 0, y: 0, w: r1(WB.x + WB.w + 7), h: 286 };

  // --- SVG sources -------------------------------------------------------------
  const vbMark = `${MARK_BOX.x} ${MARK_BOX.y} ${MARK_BOX.w} ${MARK_BOX.h}`;
  const vbLogo = `${LB.x} ${LB.y} ${LB.w} ${LB.h}`;
  const vbWord = `${WB.x} ${WB.y} ${WB.w} ${WB.h}`;
  const S = {
    'svg/kambou-mark.svg': svg(vbMark, markColor()),
    'svg/kambou-mark-white.svg': svg(vbMark, markWhite()),
    'svg/kambou-logo.svg': svg(vbLogo, markColor() + wordmark(C.ink)),
    'svg/kambou-logo-white.svg': svg(vbLogo, markWhite() + wordmark('#fff')),
    'svg/kambou-wordmark.svg': svg(vbWord, wordmark(C.ink)),
    'svg/kambou-wordmark-white.svg': svg(vbWord, wordmark('#fff')),
    // App icon: white square (stores apply their own mask), mark at ~62 %
    'svg/kambou-app-icon.svg': svg('0 0 1024 1024',
      `<rect width="1024" height="1024" fill="#fff"/><g transform="translate(512 512) scale(${(1024 * 0.62) / 271}) translate(-142.5 -142.5)">${markColor()}</g>`),
    // Favicon: mark only, transparent background
    'svg/favicon.svg': svg(vbMark, markColor()),
    // Login / hero background
    'svg/background.svg': svg('0 0 1920 1080',
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.accent}"/><stop offset="1" stop-color="${C.primary}"/></linearGradient></defs>` +
      `<rect width="1920" height="1080" fill="url(#g)"/>` +
      `<g opacity=".10" fill="#fff"><circle cx="1620" cy="860" r="620"/><circle cx="1620" cy="940" r="520"/><circle cx="1620" cy="1020" r="420"/>` +
      `<circle cx="180" cy="120" r="260"/><circle cx="180" cy="160" r="220"/></g>`,
      ' preserveAspectRatio="xMidYMid slice"'),
  };
  for (const [k, v] of Object.entries(S)) put(k, v);

  // iOS intro illustrations (white line art; shown on the brand colour)
  const ico = {
    files: '<path d="M60 70h60l14 16h66a10 10 0 0 1 10 10v84a10 10 0 0 1-10 10H60a10 10 0 0 1-10-10V80a10 10 0 0 1 10-10z"/><path d="M90 140h80M90 160h50"/>',
    share: '<circle cx="80" cy="130" r="22"/><circle cx="180" cy="80" r="22"/><circle cx="180" cy="180" r="22"/><path d="M100 120l60-30M100 140l60 30"/>',
    sync: '<path d="M70 130a60 60 0 0 1 104-41M190 130a60 60 0 0 1-104 41"/><path d="M174 60v30h-30M86 200v-30h30"/>',
    lock: '<rect x="70" y="115" width="120" height="85" rx="12"/><path d="M95 115V95a35 35 0 0 1 70 0v20"/><circle cx="130" cy="158" r="10"/>',
  };
  Object.values(ico).forEach((body, i) =>
    put(`ios/intro${i + 1}.svg`, svg('0 0 260 260', `<g fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">${body}</g>`)));
  put('ios/logo.svg', S['svg/kambou-logo-white.svg']);

  // --- Android vector drawables -----------------------------------------------
  const HDR = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by tools/build-assets.mjs from brand/brand.json. Do not edit. -->\n';
  const circlePath = (c) => `M${c.cx - c.r},${c.cy}a${c.r},${c.r} 0 1,0 ${2 * c.r},0a${c.r},${c.r} 0 1,0 ${-2 * c.r},0z`;
  const avCircles = (mode) => CIRCLES.map((c, i) => {
    const fill = mode === 'color' ? `android:fillColor="${c.color}"` : `android:fillColor="#FFFFFF" android:fillAlpha="${WHITE_ALPHA[i]}"`;
    return `        <path ${fill} android:pathData="${circlePath(c)}"/>`;
  }).join('\n');
  // Adaptive icon: 108dp canvas, safe zone 66dp -> mark at 56dp
  const s = 56 / 271;
  const t = Math.round((54 - 142.5 * s) * 1000) / 1000;
  const adaptiveGroup = (inner) =>
    `    <group android:translateX="${t}" android:translateY="${t}" android:scaleX="${s.toFixed(5)}" android:scaleY="${s.toFixed(5)}">\n${inner}\n    </group>`;
  const vec = (w, h, vw, vh, body) =>
    `${HDR}<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="${w}dp" android:height="${h}dp"\n    android:viewportWidth="${vw}" android:viewportHeight="${vh}">\n${body}\n</vector>\n`;

  const A = 'android/res/';
  put(A + 'drawable/ic_launcher_foreground.xml', vec(108, 108, 108, 108, adaptiveGroup(avCircles('color'))));
  put(A + 'drawable/ic_launcher_monochrome.xml', vec(108, 108, 108, 108, adaptiveGroup(avCircles('white'))));
  put(A + 'drawable/ic_launcher_background.xml', vec(108, 108, 108, 108, '    <path android:fillColor="#FFFFFF" android:pathData="M0,0h108v108h-108z"/>'));
  put(A + 'mipmap-anydpi/ic_launcher.xml', `${HDR}<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@drawable/ic_launcher_background"/>\n    <foreground android:drawable="@drawable/ic_launcher_foreground"/>\n    <monochrome android:drawable="@drawable/ic_launcher_monochrome"/>\n</adaptive-icon>\n`);
  // White logo shown on the primary colour (login, splash, drawer header)
  const wordAV = WORD_PATHS.map((d) => `        <path android:fillColor="#FFFFFF" android:pathData="${d}"/>`).join('\n');
  const logoBody = `    <group android:translateX="${-LB.x}" android:translateY="${-LB.y}">\n${avCircles('white')}\n${wordAV}\n    </group>`;
  const logoH = 100, logoW = r1((LB.w / LB.h) * logoH);
  put(A + 'drawable/logo.xml', vec(logoW, logoH, LB.w, LB.h, logoBody));
  put(A + 'drawable/nextcloud_logo.xml', vec(logoW, logoH, LB.w, LB.h, logoBody));

  // --- Rasterise --------------------------------------------------------------
  async function png(svgText, w, h, { bg = null } = {}) {
    await page.setViewportSize({ width: w, height: h });
    const b64 = Buffer.from(svgText).toString('base64');
    await page.setContent(`<html><body style="margin:0;${bg ? `background:${bg}` : 'background:transparent'}"><img src="data:image/svg+xml;base64,${b64}" style="display:block;width:${w}px;height:${h}px;object-fit:contain"></body></html>`);
    await page.waitForFunction(() => document.images[0].complete);
    return page.screenshot({ omitBackground: !bg, type: 'png', clip: { x: 0, y: 0, width: w, height: h } });
  }
  // Legacy (pre-adaptive) launcher icon: white disc with the mark
  const legacy = badge(192, 112);
  for (const [dpi, px] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
    put(`${A}mipmap-${dpi}/ic_launcher.png`, await png(legacy, px, px));
  }
  put(A + 'drawable-xxxhdpi/background.png', await png(S['svg/background.svg'], 984, 656));
  put('android/play-store-icon-512.png', await png(S['svg/kambou-app-icon.svg'], 512, 512, { bg: '#fff' }));

  // iOS: App Store icon must be opaque
  put('ios/Icon-App-1024x1024@1x.png', await png(S['svg/kambou-app-icon.svg'], 1024, 1024, { bg: '#fff' }));
  for (const i of [2, 3, 4]) put(`ios/intro${i}.png`, await png(files.get(`ios/intro${i}.svg`), 520, 520));

  // Server (Nextcloud theming)
  put('server/logo.svg', S['svg/kambou-logo-white.svg']);
  put('server/logoheader.svg', badge(192, 132));
  put('server/favicon.svg', S['svg/favicon.svg']);
  put('server/background.png', await png(S['svg/background.svg'], 2560, 1440));
  put('server/logo.png', await png(S['svg/kambou-logo.svg'], 916, Math.round(916 * LB.h / LB.w)));
  put('server/logo-icon.svg', S['svg/kambou-mark.svg']);
  put('server/favicon-touch.png', await png(S['svg/kambou-app-icon.svg'], 512, 512, { bg: '#fff' }));
  const icoPngs = [];
  for (const px of [16, 32, 48]) icoPngs.push([px, await png(S['svg/favicon.svg'], px, px)]);
  const icoBuf = makeIco(icoPngs);
  put('server/favicon.ico', icoBuf);
  put('server/favicon.png', await png(S['svg/favicon.svg'], 128, 128));

  // Web / landing
  put('web/favicon.ico', icoBuf);
  put('web/apple-touch-icon.png', await png(S['svg/kambou-app-icon.svg'], 180, 180, { bg: '#fff' }));
  put('web/icon-512.png', await png(S['svg/kambou-app-icon.svg'], 512, 512, { bg: '#fff' }));

  // Previews for humans
  put('preview/logo.png', await png(S['svg/kambou-logo.svg'], 1200, Math.round(1200 * LB.h / LB.w)));
  put('preview/logo-white-on-primary.png', await png(S['svg/kambou-logo-white.svg'], 1200, Math.round(1200 * LB.h / LB.w), { bg: C.primary }));

  await browser.close();

  for (const [rel, content] of files) {
    const p = join(OUT, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content);
  }
  console.log(`wrote ${files.size} files to brand/generated/`);
}

// Minimal ICO container with embedded PNG images (supported by all browsers).
function makeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach(([px, buf], i) => {
    const o = i * 16;
    dir.writeUInt8(px >= 256 ? 0 : px, o); dir.writeUInt8(px >= 256 ? 0 : px, o + 1);
    dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(buf.length, o + 8); dir.writeUInt32LE(offset, o + 12);
    offset += buf.length;
  });
  return Buffer.concat([header, dir, ...images.map(([, b]) => b)]);
}

main().catch((e) => { console.error(e); process.exit(1); });
