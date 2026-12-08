import { expect, test } from "@playwright/test";
import { adminClient, messages, signIn } from "./helpers";

// Phase 8: admin CSV import with preview, OpenStreetMap attribution on the card.
// Needs the local Supabase stack (see README).

function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    String(values[key]),
  );
}

test("an admin imports places from a CSV file after a preview", async ({
  page,
}) => {
  test.slow();
  const m = messages.fr;
  const run = Date.now();
  // A random spot so earlier runs never count as duplicates.
  const lat = (-19.66 + Math.random() * 0.02).toFixed(6);
  const lng = (-43.28 + Math.random() * 0.02).toFixed(6);
  const osmName = `Restaurante OSM e2e ${run}`;
  const osmRef = `node/${run}`;
  // Brazilian Excel style: semicolons and decimal commas.
  const csv = [
    "name;category;lat;lng;osm_ref",
    `${osmName};restaurante;${lat.replace(".", ",")};${lng.replace(".", ",")};${osmRef}`,
    `Duplicado e2e ${run};restaurante;${lat};${lng};`,
    `Lugar e2e ${run};church;${lat};${lng};`,
  ].join("\n");

  const adminEmail = await signIn(page, "fr", "/admin", "admin8");
  const admin = adminClient();
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const adminId = users.users.find((u) => u.email === adminEmail)?.id;
  await admin.from("profiles").update({ role: "admin" }).eq("id", adminId);
  await page.reload();

  await page.getByLabel(m.AdminImport.fileLabel).setInputFiles({
    name: "places.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf8"),
  });

  const status = page.locator("#import-status");
  await expect(status).toContainText(
    fill(m.AdminImport.summary, {
      add: 1,
      exists: 0,
      duplicate: 1,
      invalid: 1,
    }),
  );
  await expect(status).toContainText(
    fill(m.AdminImport.outcome.duplicate, { match: osmName }),
  );
  await expect(status).toContainText(m.AdminImport.reason.invalid_category);

  // Nothing is saved before the confirmation.
  const before = await admin.from("places").select("id").eq("osm_ref", osmRef);
  expect(before.data).toEqual([]);

  await page
    .getByRole("button", { name: fill(m.AdminImport.confirm, { count: 1 }) })
    .click();
  await expect(status).toContainText(fill(m.AdminImport.done, { count: 1 }));

  const { data } = await admin
    .from("places")
    .select("id, source, status")
    .eq("osm_ref", osmRef)
    .single();
  expect(data).toMatchObject({ source: "osm", status: "unverified" });

  // The card credits OpenStreetMap and links to the object.
  await page.goto(`/fr/place/${data?.id}-restaurante`);
  const source = page.getByRole("link", {
    name: "contributeurs OpenStreetMap",
  });
  await expect(source).toHaveAttribute(
    "href",
    `https://www.openstreetmap.org/${osmRef}`,
  );
});

test("the about page states the data licence", async ({ page }) => {
  for (const locale of ["pt-BR", "fr", "tr", "en"] as const) {
    await page.goto(`/${locale}/about`);
    await expect(
      page.getByRole("heading", {
        name: messages[locale].About.sections.data.title,
      }),
    ).toBeVisible();
  }
});
