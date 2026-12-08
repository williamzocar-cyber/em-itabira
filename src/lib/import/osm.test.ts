import { describe, expect, it } from "vitest";
import {
  addressFromTags,
  categoryFromTags,
  chunkRows,
  osmElementToRow,
  overpassCountryQuery,
  overpassQuery,
  overpassToRows,
  splitBbox,
  withMunicipalities,
} from "./osm.ts";

describe("overpassQuery", () => {
  it("limits the search to one municipality of one country", () => {
    const q = overpassQuery('Saint "X"', "fr");
    expect(q).toContain('area["ISO3166-1"="FR"]');
    expect(q).toContain('["admin_level"="8"]["name"="Saint \\"X\\""]');
    expect(q).toContain('nwr["shop"](area.city)');
    expect(q).toContain(
      'nwr["amenity"~"^(restaurant|fast_food|cafe|pharmacy|clinic|doctors|dentist|hospital|bank|fuel|marketplace|veterinary)$"](area.city)',
    );
    expect(q).toContain(
      'nwr["tourism"~"^(hotel|guest_house|hostel)$"](area.city)',
    );
    expect(q).toContain('nwr["leisure"="fitness_centre"](area.city)');
  });
});

describe("categoryFromTags", () => {
  it("maps shops, amenities, crafts and tourism to Em Itabira categories", () => {
    expect(categoryFromTags({ shop: "supermarket" })).toBe(
      "mercado_supermercado",
    );
    expect(categoryFromTags({ shop: "bakery" })).toBe("padaria");
    expect(categoryFromTags({ shop: "clothes" })).toBe("loja_roupas");
    expect(categoryFromTags({ shop: "hardware" })).toBe("construcao");
    expect(categoryFromTags({ shop: "car_repair" })).toBe("oficina_mecanica");
    expect(categoryFromTags({ shop: "tyres" })).toBe("oficina_mecanica");
    expect(categoryFromTags({ shop: "car_parts" })).toBe("oficina_mecanica");
    expect(categoryFromTags({ shop: "pet" })).toBe("pet");
    expect(categoryFromTags({ shop: "beauty" })).toBe("salao_beleza");
    expect(categoryFromTags({ shop: "gift" })).toBe("loja_geral");
    expect(categoryFromTags({ amenity: "restaurant" })).toBe("restaurante");
    expect(categoryFromTags({ amenity: "fast_food" })).toBe("lanchonete");
    expect(categoryFromTags({ amenity: "cafe" })).toBe("lanchonete");
    expect(categoryFromTags({ amenity: "pharmacy" })).toBe("farmacia");
    expect(categoryFromTags({ amenity: "clinic" })).toBe("clinica_saude");
    expect(categoryFromTags({ amenity: "doctors" })).toBe("clinica_saude");
    expect(categoryFromTags({ amenity: "dentist" })).toBe("clinica_saude");
    expect(categoryFromTags({ amenity: "hospital" })).toBe("clinica_saude");
    expect(categoryFromTags({ amenity: "bank" })).toBe("banco");
    expect(categoryFromTags({ amenity: "fuel" })).toBe("outro");
    expect(categoryFromTags({ amenity: "marketplace" })).toBe(
      "mercado_supermercado",
    );
    expect(categoryFromTags({ amenity: "veterinary" })).toBe("pet");
    expect(categoryFromTags({ tourism: "hotel" })).toBe("hotel_pousada");
    expect(categoryFromTags({ tourism: "guest_house" })).toBe("hotel_pousada");
    expect(categoryFromTags({ tourism: "hostel" })).toBe("hotel_pousada");
    expect(categoryFromTags({ leisure: "fitness_centre" })).toBe("academia");
    expect(categoryFromTags({ craft: "beautician" })).toBe("salao_beleza");
    expect(categoryFromTags({ craft: "hairdresser" })).toBe("salao_beleza");
    expect(categoryFromTags({ craft: "electrician" })).toBe("eletricista");
    expect(categoryFromTags({ craft: "plumber" })).toBe("encanador");
    expect(categoryFromTags({ craft: "carpenter" })).toBe("servicos_gerais");
    expect(categoryFromTags({ office: "government" })).toBe("outro");
    expect(categoryFromTags({})).toBe(null);
    expect(categoryFromTags({ amenity: "place_of_worship" })).toBe(null);
  });
});

describe("addressFromTags", () => {
  it("builds a one-line address", () => {
    expect(
      addressFromTags(
        {
          "addr:housenumber": "123",
          "addr:street": "Rua das Flores",
          "addr:postcode": "35900-000",
        },
        "Itabira",
      ),
    ).toBe("123 Rua das Flores, 35900-000 Itabira");
    expect(addressFromTags({ "addr:postcode": "35900-000" }, "Itabira")).toBe(
      undefined,
    );
  });
});

describe("osmElementToRow", () => {
  it("maps a way with its center and keeps the OSM reference", () => {
    const result = osmElementToRow(
      {
        type: "way",
        id: 151771572,
        center: { lat: -19.6239, lon: -43.2312 },
        tags: {
          shop: "supermarket",
          name: "Supermercado Itabira",
          "addr:street": "Rua das Flores",
          "addr:suburb": "Centro",
          "addr:postcode": "35900-000",
          phone: "+55 31 3831-0000",
          website: "https://example.com",
        },
      },
      "Itabira",
      "br",
    );
    expect(result).toEqual({
      ok: true,
      row: {
        name: "Supermercado Itabira",
        category: "mercado_supermercado",
        lat: "-19.6239000",
        lng: "-43.2312000",
        city: "Itabira",
        country_code: "BR",
        address: "Rua das Flores, 35900-000 Itabira",
        bairro: "Centro",
        cep: "35900-000",
        telefone: "+55 31 3831-0000",
        website: "https://example.com",
        osm_ref: "way/151771572",
      },
    });
  });

  it("skips unnamed places instead of inventing a name", () => {
    const result = osmElementToRow(
      {
        type: "node",
        id: 1,
        lat: -19.62,
        lon: -43.23,
        tags: { amenity: "fuel", "addr:street": "Av. Brasil" },
      },
      "Itabira",
      "BR",
    );
    expect(result).toEqual({ ok: false, ref: "node/1", reason: "no_name" });

    const blank = osmElementToRow(
      {
        type: "node",
        id: 5,
        lat: -19.62,
        lon: -43.23,
        tags: { shop: "bakery", name: " ", "name:pt": "Padaria Pão Dourado" },
      },
      "Itabira",
      "BR",
    );
    expect(blank.ok && blank.row.name).toBe("Padaria Pão Dourado");
  });

  it("skips private places, non-commerce and objects without a position", () => {
    const base = { type: "node" as const, id: 2, lat: -19.62, lon: -43.23 };
    expect(
      osmElementToRow(
        { ...base, tags: { shop: "bakery", access: "private", name: "Xx" } },
        "Itabira",
        "BR",
      ),
    ).toEqual({ ok: false, ref: "node/2", reason: "private" });
    expect(
      osmElementToRow(
        { ...base, tags: { amenity: "place_of_worship", name: "Xx" } },
        "Itabira",
        "BR",
      ),
    ).toEqual({ ok: false, ref: "node/2", reason: "not_commerce" });
    expect(
      osmElementToRow(
        { type: "relation", id: 3, tags: { shop: "bakery", name: "Xx" } },
        "Itabira",
        "BR",
      ),
    ).toEqual({ ok: false, ref: "relation/3", reason: "no_location" });
  });
});

describe("overpassToRows", () => {
  it("returns rows sorted by name and the skipped objects", () => {
    const { rows, skipped } = overpassToRows(
      [
        {
          type: "node",
          id: 1,
          lat: 1,
          lon: 1,
          tags: { shop: "bakery", name: "Padaria Z" },
        },
        {
          type: "node",
          id: 2,
          lat: 1,
          lon: 1,
          tags: { shop: "bakery", name: "Padaria A" },
        },
        { type: "node", id: 3, tags: { shop: "bakery", name: "Padaria B" } },
      ],
      { countryCode: "BR", city: "Itabira" },
    );
    expect(rows.map((r) => r.name)).toEqual(["Padaria A", "Padaria Z"]);
    expect(skipped).toEqual([{ ref: "node/3", reason: "no_location" }]);
  });
});

describe("country import", () => {
  it("asks for the municipality of every place, inside an optional box", () => {
    const q = overpassCountryQuery("BR", [-19.71, -43.5, -19.5, -43.2]);
    expect(q).toContain("(area.country)(-19.71,-43.5,-19.5,-43.2)");
    expect(q).toContain("is_in");
    expect(q).toContain('["admin_level"="8"]');
  });

  it("splits a box into a grid", () => {
    const tiles = splitBbox([40, 0, 50, 9], 2, 3);
    expect(tiles).toHaveLength(6);
    expect(tiles[0]).toEqual([40, 0, 45, 3]);
    expect(tiles[5]).toEqual([45, 6, 50, 9]);
  });

  it("reads each place's municipality and drops tile-border duplicates", () => {
    const place = (id: number) => ({
      type: "node" as const,
      id,
      lat: -19.62,
      lon: -43.23,
      tags: { shop: "bakery", name: `P${id}` },
    });
    const area = (name: string) => ({
      type: "area" as const,
      id: 1,
      tags: { name },
    });
    const { elements, cityByRef } = withMunicipalities([
      place(1),
      area("Ipoema"),
      area("Ignored"),
      place(2),
      place(1),
      area("Ipoema"),
    ]);
    expect(elements.map((e) => e.id)).toEqual([1, 2]);
    expect(cityByRef).toEqual(new Map([["node/1", "Ipoema"]]));
  });

  it("uses the municipality, else addr:city, and skips places outside the box", () => {
    const { rows, skipped } = overpassToRows(
      [
        {
          type: "node",
          id: 1,
          lat: -19.62,
          lon: -43.23,
          tags: { shop: "bakery", name: "Bb" },
        },
        {
          type: "node",
          id: 2,
          lat: -19.62,
          lon: -43.23,
          tags: { shop: "bakery", name: "Aa", "addr:city": "Ipoema" },
        },
        {
          type: "node",
          id: 3,
          lat: -19.62,
          lon: -43.23,
          tags: { shop: "bakery", name: "Cc" },
        },
        {
          type: "node",
          id: 4,
          lat: -21,
          lon: 55.5,
          tags: { shop: "bakery", name: "Longe" },
        },
      ],
      {
        countryCode: "BR",
        cityByRef: new Map([["node/1", "Itabira"]]),
        bbox: [-19.71, -43.5, -19.5, -43.2],
      },
    );
    // Sorted by city, then name; no city sorts first.
    expect(rows.map((r) => [r.city, r.name])).toEqual([
      [undefined, "Cc"],
      ["Ipoema", "Aa"],
      ["Itabira", "Bb"],
    ]);
    expect(skipped).toEqual([{ ref: "node/4", reason: "out_of_area" }]);
  });

  it("cuts rows into files of at most 500", () => {
    const rows = Array.from({ length: 1001 }, (_, i) => ({ name: `P${i}` }));
    expect(chunkRows(rows).map((c) => c.length)).toEqual([500, 500, 1]);
  });
});
