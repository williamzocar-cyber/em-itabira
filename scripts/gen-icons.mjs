// Generates the app icons from one SVG, using the Chromium that Playwright
// already installs (no image library needed). Run once after changing the design:
//   node scripts/gen-icons.mjs
// Design: calm — a white map pin with a water drop on the teal accent colour.
//
// Browser tab icons use Next.js file conventions in src/app/ (icon.svg,
// favicon.ico, apple-icon.png): Next adds the <link> tags to every page itself.
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const TEAL = "#0f766e";

/** @param {{ maskable: boolean, sized?: boolean }} options */
function svg({ maskable, sized = true }) {
  // Maskable icons need the content inside the central 80 % "safe zone".
  const scale = maskable ? 0.62 : 0.78;
  const offset = (1 - scale) / 2;
  const radius = maskable ? 0 : 22; // maskable: the OS applies its own shape
  const size = sized ? ' width="100%" height="100%"' : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${size}>
  <rect width="100" height="100" rx="${radius}" fill="${TEAL}"/>
  <g transform="translate(${offset * 100} ${offset * 100}) scale(${scale})">
    <path d="M50 8c-17.7 0-32 14-32 31.4C18 62.5 50 92 50 92s32-29.5 32-52.6C82 22 67.7 8 50 8z" fill="#ffffff"/>
    <path d="M50 24c-6 8.2-11 14.6-11 20.3a11 11 0 0 0 22 0C61 38.6 56 32.2 50 24z" fill="${TEAL}"/>
  </g>
</svg>
`;
}

/** An .ico file that embeds PNG images (supported by every current browser). */
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, entry); // width
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1); // height
    header.writeUInt16LE(1, entry + 4); // colour planes
    header.writeUInt16LE(32, entry + 6); // bits per pixel
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

const outputs = [
  { file: "public/icons/icon-192.png", size: 192, maskable: false },
  { file: "public/icons/icon-512.png", size: 512, maskable: false },
  { file: "public/icons/icon-maskable-512.png", size: 512, maskable: true },
  { file: "public/icons/apple-touch-icon.png", size: 180, maskable: true },
  { file: "src/app/apple-icon.png", size: 180, maskable: true },
  { file: "src/app/icon.png", size: 64, maskable: false },
];

await mkdir("public/icons", { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();

async function render(size, maskable) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg({ maskable })}</body></html>`,
  );
  return page.screenshot({ omitBackground: true });
}

for (const { file, size, maskable } of outputs) {
  await writeFile(file, await render(size, maskable));
  console.log(`Wrote ${file}`);
}

// Vector tab icon (sharp at any size) + favicon.ico for older browsers and crawlers.
await writeFile("src/app/icon.svg", svg({ maskable: false, sized: false }));
console.log("Wrote src/app/icon.svg");
const sizes = [16, 32, 48];
const pngs = [];
for (const size of sizes) pngs.push({ size, data: await render(size, false) });
await writeFile("src/app/favicon.ico", ico(pngs));
console.log("Wrote src/app/favicon.ico");

// Open Graph image (link previews, SPEC 8.1): icon + brand name in the wordmark
// typeface (Readex Pro, loaded from Google Fonts only while this script runs).
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`
<html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Readex+Pro:wght@600&display=block">
</head><body style="margin:0;width:1200px;height:630px;display:flex;align-items:center;justify-content:center;gap:56px;background:#f0fdfa;font-family:'Readex Pro',sans-serif">
  <div style="width:240px;height:240px">${svg({ maskable: false })}</div>
  <div style="font-size:168px;font-weight:600;color:${TEAL};letter-spacing:-4px">Em Itabira</div>
</body></html>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: "public/og.png" });
console.log("Wrote public/og.png");
await browser.close();
