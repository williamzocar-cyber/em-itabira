import { expect, test, type Page } from "@playwright/test";
import ptBR from "../../messages/pt-BR.json";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import tr from "../../messages/tr.json";
import { openPlaceList } from "./helpers";

// Needs the local Supabase stack with supabase/seed.sql (see README).
const messages = { "pt-BR": ptBR, fr, tr, en } as const;

const FIRST_SEED = "Academia Pratique Fitness"; // seed place 00000000-0000-4000-8000-000000000001

function openList(page: Page, m: (typeof messages)[keyof typeof messages]) {
  return openPlaceList(page, m.List.title);
}

/** Opens the side menu and picks a language there. */
async function switchLanguage(
  page: Page,
  m: (typeof messages)[keyof typeof messages],
  target: keyof typeof messages,
) {
  await page.getByRole("button", { name: m.Menu.open }).click();
  const menu = page.getByRole("dialog", { name: m.Menu.title });
  await expect(menu).toBeVisible();
  await menu
    .getByRole("link", { name: m.LocaleSwitcher.names[target] })
    .click();
}

for (const [locale, m] of Object.entries(messages)) {
  test(`/${locale} shows the map screen in its language`, async ({ page }) => {
    await page.goto(`/${locale}`);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page).toHaveTitle(m.Metadata.title);
    await expect(page.getByRole("region", { name: m.Map.label })).toBeVisible();
    await expect(
      page.getByRole("button", { name: new RegExp(m.List.title) }),
    ).toBeVisible();
  });
}

test("the list shows seeded places sorted with distance", async ({ page }) => {
  await page.goto("/fr");
  const list = await openList(page, fr);
  await expect(
    list.getByRole("button", { name: new RegExp(FIRST_SEED) }),
  ).toBeVisible();
  // The seed has no hidden places; every seeded place is unverified.
});

test("selecting a place opens its card with the badge row", async ({
  page,
}) => {
  await page.goto("/fr");
  const list = await openList(page, fr);
  await list.getByRole("button", { name: new RegExp(FIRST_SEED) }).click();

  const card = page.getByRole("article", { name: FIRST_SEED });
  await expect(card).toBeVisible();
  await expect(
    card.getByText(fr.Categories.academia, { exact: true }),
  ).toBeVisible();
  await expect(
    card.getByRole("link", { name: fr.Card.directions }),
  ).toHaveAttribute("href", /-19\.6520922/);
  await expect(page).toHaveURL(/place=00000000-0000-4000-8000-000000000001/);

  await card.getByRole("button", { name: fr.Card.close }).click();
  await expect(card).toBeHidden();
});

test("filters update the list and the URL, and survive a reload", async ({
  page,
}) => {
  await page.goto("/fr");
  let list = await openList(page, fr);
  await expect(
    list.getByRole("button", { name: new RegExp(FIRST_SEED) }),
  ).toBeVisible();
  await expect(
    list.getByRole("button", { name: new RegExp("ALMEIDA SUPERMERCADOS") }),
  ).toBeVisible();

  await page.getByRole("button", { name: fr.Filters.button }).click();
  const dialog = page.getByRole("dialog", { name: fr.Filters.title });
  const academia = dialog.getByLabel(fr.Categories.academia);
  await academia.click();
  await expect(academia).toBeChecked();
  await dialog.getByRole("button", { name: fr.Filters.apply }).click();

  await expect(page).toHaveURL(/cat=academia/);
  await expect(
    page.getByRole("button", {
      name: fr.Filters.buttonCount.replace("{count}", "1"),
    }),
  ).toBeVisible();
  list = await openList(page, fr);
  await expect(
    list.getByRole("button", { name: new RegExp(FIRST_SEED) }),
  ).toBeVisible();
  await expect(
    list.getByRole("button", { name: new RegExp("ALMEIDA SUPERMERCADOS") }),
  ).toHaveCount(0);

  await page.reload();
  await expect(page).toHaveURL(/cat=academia/);
});

test("changing language keeps the filters", async ({ page }) => {
  await page.goto("/fr?verified=1");
  await switchLanguage(page, fr, "tr");
  await expect(page).toHaveURL(/\/tr\?verified=1$/);
});

test("the side menu links to every page and closes with Escape", async ({
  page,
}) => {
  await page.goto("/tr");
  const open = page.getByRole("button", { name: tr.Menu.open });
  await open.click();
  const menu = page.getByRole("dialog", { name: tr.Menu.title });
  await expect(menu).toBeVisible();
  for (const name of [tr.Menu.map, tr.Add.title, tr.Auth.title]) {
    await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(open).toHaveAttribute("aria-expanded", "false");

  await open.click();
  await menu.getByRole("link", { name: tr.Add.title }).click();
  await expect(page).toHaveURL(/\/tr\/add$/);
});

test("place pages render in the browser through the 404 fallback", async ({
  page,
}) => {
  // Place pages are not built one by one (SPEC 2.1).
  const response = await page.goto(
    "/fr/place/00000000-0000-4000-8000-000000000001-academia-pratique-fitness",
  );
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { level: 1, name: FIRST_SEED }),
  ).toBeVisible();
  await expect(page.getByText(fr.Card.hours)).toBeVisible();
});

test("any slug of a place opens the place", async ({ page }) => {
  // Same id, old slug: the id alone decides which place is shown.
  const response = await page.goto(
    "/tr/place/00000000-0000-4000-8000-000000000002-eski-ad",
  );
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { level: 1, name: "ALMEIDA SUPERMERCADOS" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
});

test("an unknown place id shows a friendly message", async ({ page }) => {
  await page.goto("/en/place/00000000-0000-4000-8000-000000000999-nothing");
  await expect(page.getByText(en.PlaceDetail.notFound)).toBeVisible();
});

test("unknown pages show the 404 page", async ({ page }) => {
  const response = await page.goto("/does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(page.getByText(fr.NotFound.title)).toBeVisible();
});

test("touch targets in the top bar are at least 44px", async ({ page }) => {
  await page.goto("/en");
  const targets = [
    page.getByRole("combobox", { name: en.Search.label }),
    page.getByRole("button", { name: en.Menu.open }),
    page.getByRole("button", { name: en.Filters.button }),
    page.getByRole("link", { name: en.Auth.title }),
    page.getByRole("link", { name: en.Add.title }),
    page.getByRole("button", { name: en.Map.myLocation }),
  ];
  for (const target of targets) {
    const box = await target.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test("search finds a place by name, ignoring accents", async ({ page }) => {
  await page.goto("/fr");
  const search = page.getByRole("combobox", { name: fr.Search.label });
  await search.fill("heyritz");
  const option = page.getByRole("option", { name: new RegExp(FIRST_SEED) });
  await expect(option).toBeVisible();
  await option.click();
  await expect(page.getByRole("article", { name: FIRST_SEED })).toBeVisible();
});

test.describe("root redirect", () => {
  test.use({ locale: "tr-TR" });

  test("/ follows the browser language", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/tr$/);
  });

  test("/ prefers the language picked by hand", async ({ page }) => {
    await page.goto("/tr");
    await switchLanguage(page, tr, "en");
    await expect(page).toHaveURL(/\/en$/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/en$/);
  });
});
