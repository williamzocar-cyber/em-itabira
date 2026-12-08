import { describe, expect, it } from "vitest";
import { formatAddress } from "@/lib/geocode";
import { containsLink } from "@/lib/text";
import {
  draftSchema,
  emptyDraft,
  toCreateErrorKey,
  toCreatePayload,
  type PlaceDraft,
} from "./create";

const validDraft = (): PlaceDraft => ({
  ...emptyDraft(),
  name: "  Restaurante teste  ",
  category: "restaurante",
  not_private_home: true,
});

describe("containsLink (same examples as the SQL tests)", () => {
  it("detects links", () => {
    expect(containsLink("see https://spam.example")).toBe(true);
    expect(containsLink("visit www.spam")).toBe(true);
    expect(containsLink("buy at cheap-stuff.com now")).toBe(true);
  });
  it("allows normal text", () => {
    expect(containsLink("Entrada pela lateral, pergunte no balcão.")).toBe(
      false,
    );
    expect(containsLink("Kat 2, oda 204")).toBe(false);
    expect(containsLink("")).toBe(false);
  });
});

describe("draftSchema", () => {
  it("accepts a minimal valid draft", () => {
    expect(draftSchema.safeParse(validDraft()).success).toBe(true);
  });

  it("returns translation keys as messages", () => {
    const result = draftSchema.safeParse({
      ...emptyDraft(),
      name: "x",
      notes: "a".repeat(1001),
    });
    expect(result.success).toBe(false);
    const messages = Object.fromEntries(
      (result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]),
    );
    expect(messages).toMatchObject({
      name: "nameLength",
      category: "categoryRequired",
      not_private_home: "notPrivateHomeRequired",
      notes: "tooLong:1000",
    });
  });

  it("rejects links and equal opening/closing times", () => {
    const result = draftSchema.safeParse({
      ...validDraft(),
      directions: { "pt-BR": "ver www.spam", fr: "", tr: "", en: "" },
      hours_type: "custom",
      hours: [{ weekday: 0, opens: "10:00", closes: "10:00" }],
    });
    const messages = (result.error?.issues ?? []).map((i) => i.message);
    expect(messages).toContain("noLinks");
    expect(messages).toContain("hoursInvalid");
  });
});

describe("toCreatePayload", () => {
  it("trims text, drops empty values and only sends hours for 'custom'", () => {
    const payload = toCreatePayload({
      ...validDraft(),
      lng: -43.2312123456,
      lat: -19.6239456789,
      whatsapp: "(31) 98888-7777",
      telefone: "3138310000",
      instagram: "@restaurante.teste",
      faixa_preco: "$$",
      directions: { "pt-BR": " Entrada lateral ", fr: "", tr: "", en: "  " },
    });
    expect(payload).toMatchObject({
      name: "Restaurante teste",
      category: "restaurante",
      lng: -43.231212,
      lat: -19.623946,
      address: null,
      notes: null,
      hours: [],
      whatsapp: "31988887777",
      telefone: "3138310000",
      instagram: "restaurante.teste",
      faixa_preco: "$$",
      directions: { "pt-BR": "Entrada lateral", fr: null, tr: null, en: null },
      not_private_home: true,
    });
  });
});

describe("toCreateErrorKey", () => {
  it("maps database error messages to translation keys", () => {
    expect(toCreateErrorKey("rate_limited")).toBe("rate_limited");
    expect(toCreateErrorKey("contains_link")).toBe("contains_link");
    expect(
      toCreateErrorKey("duplicate key value violates unique constraint"),
    ).toBe("generic");
    expect(toCreateErrorKey(undefined)).toBe("generic");
  });
});

describe("formatAddress", () => {
  it("builds a short address from Nominatim parts", () => {
    expect(
      formatAddress({
        house_number: "123",
        road: "Rua das Flores",
        postcode: "35900-000",
        city: "Itabira",
        country_code: "br",
      }),
    ).toEqual({
      address: "123 Rua das Flores, 35900-000 Itabira",
      city: "Itabira",
      countryCode: "BR",
    });
    expect(formatAddress({ village: "Ipoema", country_code: "br" })).toEqual({
      address: "Ipoema",
      city: "Ipoema",
      countryCode: "BR",
    });
  });
});
