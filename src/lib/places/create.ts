import { z } from "zod";
import { ITABIRA } from "@/lib/geo";
import { isNetworkError } from "@/lib/offline/store";
import { getSupabase } from "@/lib/supabase/client";
import { containsLink } from "@/lib/text";
import {
  FAIXA_PRECO_TYPES,
  HOURS_TYPES,
  PLACE_CATEGORIES,
  type OpeningRange,
  type PlaceCategory,
} from "./schema";

/**
 * Validation messages are translation keys under "Add.validation" (SPEC 11: no text in code).
 * "tooLong:500" means key "tooLong" with {max: 500}.
 */
const text = (max: number) =>
  z
    .string()
    .max(max, `tooLong:${max}`)
    .refine((v) => !containsLink(v), "noLinks");

const time = z.string().regex(/^\d{2}:\d{2}$/);

/** Digits only, 10–15 digits once spaces, "+" and dashes are stripped. */
const phone = z
  .string()
  .max(20, "tooLong:20")
  .refine(
    (v) => v.trim() === "" || /^\d{10,15}$/.test(v.replace(/\D/g, "")),
    "invalidPhone",
  );

/** Empty, or exactly 14 digits (CNPJ). */
const cnpj = z
  .string()
  .max(18, "tooLong:18")
  .refine(
    (v) => v.trim() === "" || /^\d{14}$/.test(v.replace(/\D/g, "")),
    "cnpjInvalid",
  );

export const draftSchema = z
  .object({
    lng: z.number().min(-180).max(180),
    lat: z.number().min(-90).max(90),
    address: text(300),
    bairro: text(120),
    cep: text(9),
    city: z.string().max(120),
    country_code: z.string().max(2),
    name: z
      .string()
      .trim()
      .min(2, "nameLength")
      .max(120, "nameLength")
      .refine((v) => !containsLink(v), "noLinks"),
    category: z
      .enum(PLACE_CATEGORIES)
      .nullable()
      .refine((v) => v !== null, "categoryRequired"),
    not_private_home: z.boolean().refine((v) => v, "notPrivateHomeRequired"),
    whatsapp: phone,
    telefone: phone,
    instagram: z
      .string()
      .max(100, "tooLong:100")
      .refine((v) => !containsLink(v), "noLinks"),
    website: z.string().max(300, "tooLong:300"),
    delivery: z.boolean(),
    cnpj,
    faixa_preco: z.enum(FAIXA_PRECO_TYPES),
    hours_type: z.enum(HOURS_TYPES),
    hours: z.array(
      z.object({
        weekday: z.number().int().min(0).max(6),
        opens: time,
        closes: time,
      }),
    ),
    directions: z.object({
      "pt-BR": text(500),
      fr: text(500),
      tr: text(500),
      en: text(500),
    }),
    notes: text(1000),
  })
  .refine(
    (d) =>
      d.hours_type !== "custom" || d.hours.every((r) => r.opens !== r.closes),
    { message: "hoursInvalid", path: ["hours"] },
  );

export type PlaceDraft = z.input<typeof draftSchema>;

/** Fields validated before leaving each wizard step (SPEC 8.5: max 4 steps). */
export const STEP_FIELDS = [
  ["lng", "lat", "address", "bairro", "cep", "city"],
  ["name", "category", "not_private_home"],
  [
    "whatsapp",
    "telefone",
    "instagram",
    "website",
    "delivery",
    "cnpj",
    "faixa_preco",
    "hours_type",
    "hours",
  ],
  ["directions", "notes"],
] as const satisfies readonly (readonly (keyof PlaceDraft)[])[];

export const DEFAULT_HOURS: OpeningRange[] = [0, 1, 2, 3, 4, 5, 6].map(
  (weekday) => ({
    weekday,
    opens: "09:00",
    closes: "21:00",
  }),
);

export function emptyDraft(): PlaceDraft {
  return {
    lng: ITABIRA.lng,
    lat: ITABIRA.lat,
    address: "",
    bairro: "",
    cep: "",
    city: "",
    country_code: "",
    name: "",
    category: null,
    not_private_home: false,
    whatsapp: "",
    telefone: "",
    instagram: "",
    website: "",
    delivery: false,
    cnpj: "",
    faixa_preco: "unknown",
    hours_type: "unknown",
    hours: DEFAULT_HOURS,
    directions: { "pt-BR": "", fr: "", tr: "", en: "" },
    notes: "",
  };
}

/** Draft → payload for the create_place RPC (empty strings dropped). */
export function toCreatePayload(draft: PlaceDraft) {
  const clean = (v: string) => (v.trim() === "" ? null : v.trim());
  const digits = (v: string) => (v.trim() === "" ? null : v.replace(/\D/g, ""));
  return {
    name: draft.name.trim(),
    category: draft.category as PlaceCategory,
    lng: Math.round(draft.lng * 1e6) / 1e6,
    lat: Math.round(draft.lat * 1e6) / 1e6,
    address: clean(draft.address),
    bairro: clean(draft.bairro),
    cep: clean(draft.cep),
    city: clean(draft.city),
    country_code: clean(draft.country_code),
    whatsapp: digits(draft.whatsapp),
    telefone: digits(draft.telefone),
    instagram: clean(draft.instagram)?.replace(/^@/, "") ?? null,
    website: clean(draft.website),
    delivery: draft.delivery,
    cnpj: digits(draft.cnpj),
    faixa_preco: draft.faixa_preco === "unknown" ? null : draft.faixa_preco,
    hours_type: draft.hours_type,
    hours: draft.hours_type === "custom" ? draft.hours : [],
    directions: {
      "pt-BR": clean(draft.directions["pt-BR"]),
      fr: clean(draft.directions.fr),
      tr: clean(draft.directions.tr),
      en: clean(draft.directions.en),
    },
    notes: clean(draft.notes),
    not_private_home: draft.not_private_home,
  };
}

/** Error keys raised by the database (see supabase/migrations/*_add_place.sql). */
export const CREATE_ERROR_KEYS = [
  "rate_limited",
  "contains_link",
  "muted",
  "private_home_not_confirmed",
  "invalid_location",
  "not_authenticated",
] as const;
export type CreateErrorKey =
  (typeof CREATE_ERROR_KEYS)[number] | "offline" | "generic";

export class CreatePlaceError extends Error {
  constructor(public readonly key: CreateErrorKey) {
    super(key);
  }
}

export function toCreateErrorKey(message: string | undefined): CreateErrorKey {
  return (CREATE_ERROR_KEYS as readonly string[]).includes(message ?? "")
    ? (message as CreateErrorKey)
    : "generic";
}

export async function createPlace(draft: PlaceDraft): Promise<string> {
  const { data, error } = await getSupabase().rpc("create_place", {
    payload: toCreatePayload(draft),
  });
  if (error) {
    throw new CreatePlaceError(
      isNetworkError(error) ? "offline" : toCreateErrorKey(error.message),
    );
  }
  return z.uuid().parse(data);
}

export const duplicateSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  status: z.string(),
  distance_m: z.number(),
});

export async function findDuplicates(
  lat: number,
  lng: number,
  category: PlaceCategory,
) {
  const { data, error } = await getSupabase().rpc("nearby_duplicates", {
    lat,
    lng,
    category,
  });
  if (error) throw error;
  return z.array(duplicateSchema).parse(data);
}
