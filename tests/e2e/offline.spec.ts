import { expect, test, type Page } from "@playwright/test";
import fr from "../../messages/fr.json";
import { adminClient, openPlaceList, signIn } from "./helpers";

// Phase 6 acceptance (SPEC 14): in airplane mode the last area's list and cards open,
// and a place added offline is sent once the connection is back.

const FIRST_SEED = "Academia Pratique Fitness";

/** Waits until the service worker is active and has precached the app shell. */
async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => resolve(),
          { once: true },
        ),
      );
    }
    return registration.active?.state;
  });
}

function openList(page: Page) {
  return openPlaceList(page, fr.List.title);
}

test("airplane mode: the last area's list and an opened card still work", async ({
  page,
  context,
}) => {
  test.slow();
  await page.goto("/fr");
  await waitForServiceWorker(page);
  let list = await openList(page);
  await list.getByRole("button", { name: new RegExp(FIRST_SEED) }).click();
  await expect(page.getByRole("article", { name: FIRST_SEED })).toBeVisible();
  // The card is now saved on the device.
  await page.waitForTimeout(500);

  await context.setOffline(true);
  await page.goto("/fr"); // served by the service worker
  await expect(page.getByText(/^Hors ligne/)).toBeVisible();
  list = await openList(page);
  await expect(
    list.getByRole("button", { name: new RegExp(FIRST_SEED) }),
  ).toBeVisible();
  await list.getByRole("button", { name: new RegExp(FIRST_SEED) }).click();
  const card = page.getByRole("article", { name: FIRST_SEED });
  await expect(card).toBeVisible();
  await expect(card.getByText(fr.Card.hours)).toBeVisible();

  await context.setOffline(false);
});

test("a place added offline is sent when the connection comes back", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page, "fr", "/add", "offline");
  await waitForServiceWorker(page);
  const name = `Loja offline ${Date.now()}`;
  const next = page.getByRole("button", { name: fr.Add.next });

  await next.click(); // location: default
  await page.getByLabel(fr.Add.basics.name).fill(name);
  await page.getByText(fr.Categories.loja_geral, { exact: true }).click();
  await page.getByText(fr.Add.basics.notPrivateHome).click();
  await next.click();
  const differentPlace = page.getByRole("button", {
    name: fr.Add.duplicates.continue,
  });
  const contact = page.getByRole("heading", {
    name: new RegExp(fr.Add.steps.contact),
  });
  await expect(differentPlace.or(contact)).toBeVisible();
  if (await differentPlace.isVisible()) await differentPlace.click();
  await next.click();

  // No connection when saving.
  await context.setOffline(true);
  await page.getByRole("button", { name: fr.Add.save }).click();
  await expect(page.getByText(fr.Offline.queuedPlace)).toBeVisible();
  await expect(page.getByText(/1 envoi en attente/)).toBeVisible();

  const admin = adminClient();
  const before = await admin.from("places").select("id").eq("name", name);
  expect(before.data).toHaveLength(0);

  // Back online: the waiting place is sent automatically.
  await context.setOffline(false);
  await expect(page.getByText(/1 envoi effectué/)).toBeVisible({
    timeout: 15_000,
  });
  const after = await admin.from("places").select("status").eq("name", name);
  expect(after.data).toEqual([{ status: "unverified" }]);
});

test("the app can be installed (manifest per language)", async ({
  page,
  request,
}) => {
  await page.goto("/tr");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBe("/manifest-tr.webmanifest");
  const manifest = await (await request.get(href as string)).json();
  expect(manifest).toMatchObject({
    name: "Em Itabira – Comércios de Itabira",
    start_url: "/tr",
    display: "standalone",
  });
  expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toContain(
    "maskable",
  );
});
