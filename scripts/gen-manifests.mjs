// Writes one web app manifest per language (SPEC 10: "start_url per language"),
// with names taken from messages/*.json so no UI text lives in code.
// Runs before `dev` and `build` (output is git-ignored).
import { readFile, writeFile } from "node:fs/promises";

const LOCALES = ["pt-BR", "fr", "tr", "en"];
const THEME = "#0f766e";

for (const locale of LOCALES) {
  const messages = JSON.parse(
    await readFile(`messages/${locale}.json`, "utf8"),
  );
  const manifest = {
    name: messages.Install.appName,
    short_name: "Em Itabira",
    description: messages.Metadata.description,
    lang: locale,
    dir: "ltr",
    start_url: `/${locale}`,
    scope: "/",
    id: `/${locale}`,
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: THEME,
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
  await writeFile(
    `public/manifest-${locale}.webmanifest`,
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
}
console.log("Wrote public/manifest-{pt-BR,fr,tr,en}.webmanifest");
