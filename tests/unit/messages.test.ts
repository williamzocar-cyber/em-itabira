import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import ptBR from "../../messages/pt-BR.json";
import tr from "../../messages/tr.json";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out[path] = value;
    else Object.assign(out, flatten(value, path));
  }
  return out;
}

const files: Record<string, Record<string, string>> = {
  "pt-BR": flatten(ptBR),
  fr: flatten(fr),
  tr: flatten(tr),
  en: flatten(en),
};

// SPEC 11 / CLAUDE.md: the four languages must always be complete.
describe("messages", () => {
  const reference = Object.keys(files["pt-BR"]).sort();

  for (const [locale, messages] of Object.entries(files)) {
    it(`${locale} has exactly the same keys as pt-BR`, () => {
      expect(Object.keys(messages).sort()).toEqual(reference);
    });

    it(`${locale} has no empty strings`, () => {
      const empty = Object.entries(messages).filter(([, v]) => !v.trim());
      expect(empty).toEqual([]);
    });
  }
});
