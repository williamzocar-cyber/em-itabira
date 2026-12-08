import { z } from "zod";

// Mirrors the Postgres enums in supabase/migrations (SPEC 4 and 5).
export const PLACE_CATEGORIES = [
  "restaurante",
  "lanchonete",
  "padaria",
  "mercado_supermercado",
  "farmacia",
  "clinica_saude",
  "pet",
  "oficina_mecanica",
  "salao_beleza",
  "construcao",
  "eletricista",
  "encanador",
  "diarista_limpeza",
  "hotel_pousada",
  "banco",
  "academia",
  "loja_roupas",
  "loja_geral",
  "servicos_gerais",
  "outro",
] as const;
/** "$", "$$" or "$$$"; "unknown" in the form means "not filled in" (null). */
export const FAIXA_PRECO_TYPES = ["$", "$$", "$$$", "unknown"] as const;
export const HOURS_TYPES = ["always", "custom", "unknown"] as const;
export const PLACE_STATUSES = [
  "unverified",
  "verified",
  "maybe_closed",
  "closed",
  "hidden",
] as const;

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];
export type FaixaPrecoType = (typeof FAIXA_PRECO_TYPES)[number];
export type HoursType = (typeof HOURS_TYPES)[number];
export type PlaceStatus = (typeof PLACE_STATUSES)[number];

/** Light row returned by places_in_bbox (and nearby_places without distance). */
export const placePinSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  category: z.enum(PLACE_CATEGORIES),
  lng: z.number(),
  lat: z.number(),
  status: z.enum(PLACE_STATUSES),
  is_open: z.boolean().nullable(),
  is_stale: z.boolean(),
});
export type PlacePin = z.infer<typeof placePinSchema>;

const timeString = z.string().regex(/^\d{2}:\d{2}$/);

export const openingRangeSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  opens: timeString,
  closes: timeString,
});
export type OpeningRange = z.infer<typeof openingRangeSchema>;

const localizedText = z
  .object({
    "pt-BR": z.string().optional(),
    fr: z.string().optional(),
    tr: z.string().optional(),
    en: z.string().optional(),
  })
  .nullable();
export type LocalizedText = z.infer<typeof localizedText>;

// Postgres numeric comes back as number via JSON.
const rating = z.number().nullable();

export const placeDetailSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  category: z.enum(PLACE_CATEGORIES),
  lng: z.number(),
  lat: z.number(),
  address: z.string().nullable(),
  bairro: z.string().nullable(),
  cep: z.string().nullable(),
  city: z.string().nullable(),
  country_code: z.string().nullable(),
  timezone: z.string(),
  whatsapp: z.string().nullable(),
  telefone: z.string().nullable(),
  instagram: z.string().nullable(),
  website: z.string().nullable(),
  delivery: z.boolean(),
  cnpj: z.string().nullable(),
  faixa_preco: z.enum(["$", "$$", "$$$"]).nullable(),
  hours_type: z.enum(HOURS_TYPES),
  directions: localizedText,
  notes: z.string().nullable(),
  status: z.enum(PLACE_STATUSES),
  confirm_count: z.number().int(),
  last_confirmed_at: z.string().nullable(),
  avg_cleanliness: rating,
  avg_accessibility: rating,
  avg_safety: rating,
  rating_count: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
  created_by_name: z.string().nullable(),
  // Optional: cards saved offline before Phase 8 do not have them.
  source: z.enum(["community", "osm", "csv"]).optional(),
  osm_ref: z.string().nullable().optional(),
  is_open: z.boolean().nullable(),
  is_stale: z.boolean(),
  hours: z.array(openingRangeSchema),
  photos: z.array(
    z.object({
      id: z.uuid(),
      storage_path: z.string(),
      thumb_path: z.string().nullable().optional(),
      is_cover: z.boolean().optional(),
      width: z.number().nullable(),
      height: z.number().nullable(),
    }),
  ),
});
export type PlaceDetail = z.infer<typeof placeDetailSchema>;
