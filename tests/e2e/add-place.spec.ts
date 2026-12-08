import { expect, test } from "@playwright/test";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import tr from "../../messages/tr.json";

import { signIn, uniqueEmail } from "./helpers";

test("visitors are asked to sign in before adding a place", async ({
  page,
}) => {
  await page.goto("/fr");
  await page.getByRole("link", { name: fr.Add.title }).click();
  await expect(page.getByText(fr.Auth.requiredToAdd)).toBeVisible();
  await page.getByRole("link", { name: fr.Auth.title }).click();
  await expect(page).toHaveURL(/\/fr\/login\?next=%2Fadd/);
});

test("a wrong code shows an error", async ({ page }) => {
  await page.goto("/en/login");
  await page.getByLabel(en.Auth.emailLabel).fill(uniqueEmail("wrong"));
  await page.getByRole("button", { name: en.Auth.sendLink }).click();
  await page.getByLabel(en.Auth.codeLabel).fill("000000");
  await page.getByRole("button", { name: en.Auth.verify }).click();
  // (Next.js also renders a hidden role="alert" route announcer, so match the text.)
  await expect(page.getByText(en.Auth.invalidCode)).toBeVisible();
});

test("sign in with the emailed code, then set a display name", async ({
  page,
}) => {
  const email = await signIn(page, "tr", "/profile");
  await expect(page).toHaveURL(/\/tr\/profile$/);
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText(tr.Profile.welcome)).toBeVisible();

  await page.getByLabel(tr.Profile.displayName).fill("Deneme Gönüllüsü");
  await page.getByRole("button", { name: tr.Profile.save }).click();
  await expect(page.getByText(tr.Profile.saved)).toBeVisible();

  await page.getByRole("button", { name: tr.Auth.signOut }).click();
  await expect(page).toHaveURL(/\/tr$/);
  await expect(page.getByRole("link", { name: tr.Auth.title })).toBeVisible();
});

test("a new member adds a place and it shows on the map as unverified", async ({
  page,
}) => {
  await signIn(page, "fr", "/add");
  await expect(page).toHaveURL(/\/fr\/add$/);
  const name = `Salle e2e ${Date.now()}`;
  const next = page.getByRole("button", { name: fr.Add.next });

  // Step 1: location (default position is fine here)
  await expect(
    page.getByRole("heading", { name: new RegExp(fr.Add.steps.location) }),
  ).toBeVisible();
  await next.click();

  // Step 2: basics — the box is required
  await page.getByLabel(fr.Add.basics.name).fill(name);
  await page.getByText(fr.Categories.loja_geral, { exact: true }).click();
  await next.click();
  await expect(
    page.getByText(fr.Add.validation.notPrivateHomeRequired),
  ).toBeVisible();
  await page.getByText(fr.Add.basics.notPrivateHome).click();
  await next.click();
  // Earlier test runs may have left a place of the same type nearby.
  const differentPlace = page.getByRole("button", {
    name: fr.Add.duplicates.continue,
  });
  const contact = page.getByRole("heading", {
    name: new RegExp(fr.Add.steps.contact),
  });
  await expect(differentPlace.or(contact)).toBeVisible();
  if (await differentPlace.isVisible()) await differentPlace.click();

  // Step 3: contact
  await expect(contact).toBeVisible();
  await page.getByLabel(fr.Add.contact.telefone).fill("3138310000");
  await page.getByText(fr.Add.hours.custom, { exact: true }).click();
  await expect(page.getByText(fr.Add.hours.copyToAll)).toBeVisible();
  await next.click();

  // Step 4: details, then save (the step-3 click must not save directly)
  await expect(
    page.getByRole("heading", { name: new RegExp(fr.Add.steps.details) }),
  ).toBeVisible();
  await page
    .getByLabel(fr.Add.details.directions)
    .fill("Deuxième étage, porte B.");
  await page.getByRole("button", { name: fr.Add.save }).click();

  await expect(
    page.getByRole("heading", { name: fr.Add.thanks.title }),
  ).toBeVisible();
  await page.getByRole("link", { name: fr.Add.thanks.viewPlace }).click();

  const card = page.getByRole("article", { name });
  await expect(card).toBeVisible();
  await expect(card.getByText(fr.Status.unverified)).toBeVisible();
  await expect(card.getByText("Deuxième étage, porte B.")).toBeVisible();
});

test("links in the text are refused before saving", async ({ page }) => {
  await signIn(page, "en", "/add");
  await page.getByRole("button", { name: en.Add.next }).click();
  await page.getByLabel(en.Add.basics.name).fill("See www.spam.com");
  await page.getByRole("button", { name: en.Add.next }).click();
  await expect(page.getByText(en.Add.validation.noLinks)).toBeVisible();
});
