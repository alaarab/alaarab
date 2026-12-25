/**
 * Draws the pictures the site is known by elsewhere, in the site's own type,
 * linen and stitching: the link preview cards (public/og.png and one per project
 * in public/og/) and the icons (public/favicon.ico and public/icons/).
 *
 * Run with `bun run og` after changing a project's title, summary or main
 * screenshot, and commit the results. Needs Playwright's Chromium, which the
 * tests use too.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Page, chromium } from "@playwright/test";
import { projects, siteMeta } from "../src/data/siteContent";
import { themeFor } from "../src/site/themes";
import { oneLine } from "../src/site/util";
import { visuals } from "../src/site/visuals";
import type { Project } from "../src/types";

const root = join(import.meta.dir, "..");
const INK = "#3b2b1f";
const MUTED = "#5c4837";
const MADDER = "#a3412d";
const LABEL = "#f1ebdc";

const dataUrl = (file: string, type: string) => `data:${type};base64,${readFileSync(file).toString("base64")}`;
const font = (name: string) => dataUrl(join(root, "src/site/assets/fonts", name), "font/woff2");
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const FACES = `
  @font-face { font-family: Alegreya; font-weight: 400 600; src: url(${font("alegreya.woff2")}); }
  @font-face { font-family: Alegreya; font-style: italic; font-weight: 400 500; src: url(${font("alegreya-italic.woff2")}); }`;

// --- Link preview cards -----------------------------------------------------

/** A summary short enough to read in a small preview: its first sentence, or
 *  the opening clause of a long one. */
function cardLine(p: Project): string {
  const line = oneLine(p);
  if (line.length <= 110) return line;
  const clause = line.split(/: |, (?=with |this time |plus )/)[0];
  return /[.!?]$/.test(clause) ? clause : `${clause}.`;
}

interface Card {
  title: string;
  line: string;
  sign: string;
  thread: string;
  ground: string;
  shot?: { file: string; w: number; h: number };
}

function cardHtml({ title, line, sign, thread, ground, shot }: Card): string {
  const shape = !shot ? "words" : shot.w / shot.h > 3 ? "strip" : shot.h > shot.w ? "phone" : "wide";
  return `<style>${FACES}
    * { box-sizing: border-box; margin: 0; }
    body { width: 1200px; height: 630px; background: ${ground}; color: ${INK}; font-family: Alegreya; }
    svg { position: absolute; inset: 20px; width: 1160px; height: 590px; overflow: visible; }
    main { position: absolute; inset: 20px; padding: 0 44px; display: flex; align-items: center; gap: 44px; }
    div { flex: 1; min-width: 0; }
    h1 { font-weight: 500; font-size: 92px; line-height: 1; text-wrap: balance; }
    p { margin-top: 22px; font-size: 38px; line-height: 1.25; text-wrap: balance; }
    p.sign { margin-top: 28px; font-size: 30px; font-style: italic; color: ${MUTED}; }
    img { display: block; flex: none; border: 14px solid #f4efe3; box-shadow: 0 14px 26px -12px rgba(59,43,31,.5), 0 3px 8px -2px rgba(59,43,31,.25); }
    .words h1 { font-size: ${title.length > 18 ? 88 : 116}px; }
    .words p { font-size: 42px; max-width: 980px; }
    .words p.sign { font-size: 32px; }
    .wide img { width: 610px; }
    .wide p { font-size: 34px; }
    .wide p.sign { font-size: 28px; }
    .phone { padding-right: 70px; }
    .phone img { height: 500px; }
    .strip { flex-direction: column; align-items: stretch; justify-content: center; gap: 34px; }
    .strip div { flex: none; }
    .strip h1 { font-size: 84px; }
    .strip p { margin-top: 14px; font-size: 32px; }
    .strip p.sign { margin-top: 16px; font-size: 28px; }
    .strip img { width: 880px; }
  </style>
  <svg><rect width="100%" height="100%" rx="4" fill="none" stroke="${thread}" stroke-width="4" stroke-dasharray="16 11" stroke-linecap="round"/></svg>
  <main class="${shape}">
    <div><h1>${escape(title)}</h1><p>${escape(line)}</p><p class="sign">${escape(sign)}</p></div>
    ${shot ? `<img src="${dataUrl(shot.file, "image/webp")}">` : ""}
  </main>`;
}

// --- Icons ------------------------------------------------------------------

/** A linen A on madder. The stitched edge only appears where there is room for
 *  it, and `bleed` squares the corners for systems that cut their own. */
function iconSvg(size: number, bleed: boolean): string {
  const stitch = size >= 32;
  const large = size >= 100;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" style="display:block">
    <rect width="64" height="64" rx="${bleed ? 0 : 10}" fill="${MADDER}"/>
    ${stitch ? `<rect x="5" y="5" width="54" height="54" rx="5" fill="none" stroke="${LABEL}" stroke-width="${large ? 1.6 : 2.6}" stroke-dasharray="${large ? "5 4" : "7 5.3"}" stroke-linecap="round"/>` : ""}
    <text x="32" y="${stitch ? 48.5 : 53}" text-anchor="middle" font-family="Alegreya" font-weight="600" font-size="${stitch ? 50 : 62}" fill="${LABEL}" stroke="${LABEL}" stroke-width="${stitch ? 0 : 1.6}">A</text>
  </svg>`;
}

/** An .ico holding PNG images, which every current browser reads. */
function ico(images: { size: number; png: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
}

// --- Draw -------------------------------------------------------------------

async function draw(page: Page, html: string, width: number, height: number): Promise<Buffer> {
  await page.setViewportSize({ width, height });
  await page.setContent(html);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) => img.decode()));
  });
  return page.screenshot({ omitBackground: true });
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const card = async (file: string, c: Card) => Bun.write(join(root, "public", file), await draw(page, cardHtml(c), 1200, 630));

  await card("og.png", {
    title: siteMeta.name,
    line: "Full-stack developer, Los Angeles",
    sign: "alaarab.com",
    thread: MADDER,
    ground: "#e9e1cf",
  });
  for (const p of projects) {
    const shot = visuals[p.slug]?.hero[0];
    await card(`og/${p.slug}.png`, {
      title: p.title,
      line: cardLine(p),
      sign: `${siteMeta.name}, alaarab.com`,
      ...themeFor(p.slug),
      shot: shot && { file: shot.src, w: shot.w, h: shot.h },
    });
    console.log(`${p.title}: ${cardLine(p)}`);
  }

  const icon = (size: number, bleed = false) =>
    draw(page, `<style>${FACES} body { margin: 0; }</style>${iconSvg(size, bleed)}`, size, size);
  const favicon = [];
  for (const size of [16, 32, 48]) favicon.push({ size, png: await icon(size) });
  await Bun.write(join(root, "public/favicon.ico"), ico(favicon));
  for (const size of [180, 192, 512]) await Bun.write(join(root, `public/icons/icon-${size}.png`), await icon(size, true));
} finally {
  await browser.close();
}
