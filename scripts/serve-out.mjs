// Tiny static server for the `out/` folder, mimicking Cloudflare Pages:
// "/fr" -> out/fr.html, "/a/" -> out/a/index.html, unknown -> out/404.html (status 404).
// Also applies out/_headers (written by scripts/gen-headers.mjs) like Cloudflare does,
// so the e2e tests run under the real Content Security Policy.
// Used by `pnpm start` and the Playwright tests. No dependencies on purpose.
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const ROOT = resolve("out");
const PORT = Number(process.env.PORT ?? 3000);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

/** Cloudflare `_headers` format: a path pattern line, then indented "Name: value" lines. */
async function loadHeaderRules() {
  let text = "";
  try {
    text = await readFile(join(ROOT, "_headers"), "utf8");
  } catch {
    return [];
  }
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      // Only "*" is special in _headers paths; escape everything else.
      const pattern = line
        .trim()
        .split("*")
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*");
      rules.push({ test: new RegExp(`^${pattern}$`), headers: {} });
    } else if (rules.length > 0) {
      const index = line.indexOf(":");
      rules.at(-1).headers[line.slice(0, index).trim()] = line
        .slice(index + 1)
        .trim();
    }
  }
  return rules;
}

const headerRules = await loadHeaderRules();
const headersFor = (pathname) =>
  Object.assign(
    {},
    ...headerRules.filter((r) => r.test.test(pathname)).map((r) => r.headers),
  );

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function resolveFile(urlPath) {
  const safe = normalize(decodeURIComponent(urlPath)).replace(/^([/\\])+/, "");
  const base = join(ROOT, safe);
  if (!base.startsWith(ROOT)) return null; // path traversal guard
  for (const candidate of [base, `${base}.html`, join(base, "index.html")]) {
    if (await isFile(candidate)) return candidate;
  }
  return null;
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  const file = await resolveFile(pathname);
  const target = file ?? join(ROOT, "404.html");
  res.writeHead(file ? 200 : 404, {
    ...headersFor(pathname),
    "Content-Type": TYPES[extname(target)] ?? "application/octet-stream",
  });
  createReadStream(target).pipe(res);
}).listen(PORT, () => {
  console.log(`Serving ${ROOT} at http://localhost:${PORT}`);
});
