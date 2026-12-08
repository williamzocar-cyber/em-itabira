import { expect, test, type Page } from "@playwright/test";
import fr from "../../messages/fr.json";
import tr from "../../messages/tr.json";
import { createTestPlace, signIn, signOutLocally } from "./helpers";

// Phase 3 acceptance (SPEC 14): 3 different users confirm -> verified,
// 2 "no longer valid" -> maybe closed. Each user signs in for real (Mailpit code).

// New places have no static page yet: this also exercises the 404 fallback.
const placeUrl = (locale: string, id: string) => `/${locale}/place/${id}-test`;

async function voteAsNewUser(page: Page, id: string, stillValid: boolean) {
  await signOutLocally(page);
  await signIn(page, "fr", `/place/${id}-test`, "voter");
  const card = page.getByRole("article");
  const button = page.getByRole("button", {
    name: stillValid ? fr.Community.stillValid : fr.Community.noLongerValid,
  });
  await expect(card).toBeVisible();
  await button.click();
  await expect(
    page.getByText(
      stillValid ? fr.Community.thanksConfirm : fr.Community.thanksNegative,
    ),
  ).toBeVisible();
}

test("three confirmations from different users verify a place", async ({
  page,
}) => {
  test.slow();
  const name = `Salle à vérifier ${Date.now()}`;
  const id = await createTestPlace(name);

  await page.goto(placeUrl("fr", id));
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(
    page.getByText(fr.Status.unverified, { exact: true }),
  ).toBeVisible();

  for (let i = 0; i < 3; i++) await voteAsNewUser(page, id, true);

  await page.goto(placeUrl("fr", id));
  await expect(page.getByText(/^Vérifié/)).toBeVisible();
});

test("two 'no longer valid' votes mark a place as maybe closed", async ({
  page,
}) => {
  test.slow();
  const name = `Salle peut-être fermée ${Date.now()}`;
  const id = await createTestPlace(name);

  await voteAsNewUser(page, id, false);
  await page.reload();
  await expect(
    page.getByText(fr.Status.maybe_closed, { exact: true }),
  ).toHaveCount(0);

  await voteAsNewUser(page, id, false);
  await page.goto(placeUrl("fr", id));
  await expect(
    page.getByText(fr.Status.maybe_closed, { exact: true }),
  ).toBeVisible();
});

test("a member can rate, report and suggest an edit", async ({ page }) => {
  test.slow();
  const name = `Salle à noter ${Date.now()}`;
  const id = await createTestPlace(name);
  await signIn(page, "fr", `/place/${id}-test`, "rater");
  const card = page.getByRole("article");
  await expect(card).toBeVisible();

  // Rate
  await page.getByRole("button", { name: fr.Community.rate }).click();
  for (const criterion of [
    fr.Card.cleanliness,
    fr.Card.accessibility,
    fr.Card.safety,
  ]) {
    await page.getByLabel(`${criterion}: 4 étoiles`).check({ force: true });
  }
  await page.getByRole("button", { name: fr.Community.saveRating }).click();
  await expect(page.getByText(fr.Community.ratingSaved)).toBeVisible();
  await expect(card.getByText("1 avis")).toBeVisible();

  // Report
  await page.getByRole("button", { name: fr.Community.report }).click();
  const dialog = page.getByRole("dialog", { name: fr.Community.reportTitle });
  await dialog.getByLabel(fr.Community.reasons.wrong_info).check();
  await dialog.getByRole("button", { name: fr.Community.sendReport }).click();
  await expect(dialog.getByText(fr.Community.reportSent)).toBeVisible();
  await dialog.getByRole("button", { name: fr.Community.cancel }).click();

  // Suggest an edit (members' edits are checked before going live)
  await page.getByRole("link", { name: fr.Community.edit }).click();
  await expect(page.getByText(fr.Edit.introMember)).toBeVisible();
  await page.getByLabel(fr.Add.details.notes).fill("Proposition de note e2e");
  await page.getByRole("button", { name: fr.Edit.save }).click();
  await expect(
    page.getByRole("heading", { name: fr.Edit.suggested }),
  ).toBeVisible();
});

test("download my data, then delete my account", async ({ page }) => {
  const email = await signIn(page, "tr", "/profile", "gdpr");
  await expect(page.getByText(email)).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: tr.ProfileData.download }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^em-itabira-my-data-.*\.json$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).toString("utf8")).toContain(email);

  await page.getByRole("button", { name: tr.ProfileData.delete }).click();
  await page
    .getByRole("button", { name: tr.ProfileData.deleteConfirmButton })
    .click();
  await expect(page).toHaveURL(/\/tr$/);
  await expect(page.getByRole("link", { name: tr.Auth.title })).toBeVisible();
});
