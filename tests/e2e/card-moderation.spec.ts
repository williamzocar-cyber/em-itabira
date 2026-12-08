import { expect, test } from "@playwright/test";
import {
  adminClient,
  createModerator,
  createTestPlace,
  messages,
  signInAs,
} from "./helpers";

// Moderators hide and un-hide any place from its card, verified ones included.
// Needs the local Supabase stack (see README).
test("a moderator hides a verified place from its card, then brings it back", async ({
  page,
  browser,
}) => {
  test.slow();
  const m = messages.fr;
  const name = `Salle carte ${Date.now()}`;
  const id = await createTestPlace(name);
  // Verified places are in no panel queue: the card is the way to reach them.
  await adminClient()
    .from("places")
    .update({ status: "verified" })
    .eq("id", id);

  // A visitor, in a separate browser session.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/fr/place/${id}-salle`);
  await expect(visitor.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(
    visitor.getByRole("heading", { name: m.PlaceModeration.title }),
  ).toHaveCount(0);

  const moderator = await createModerator();
  await signInAs(page, "fr", moderator, `/place/${id}-salle`);
  const tools = page.getByRole("region", { name: m.PlaceModeration.title });
  await expect(tools).toBeVisible();

  page.once("dialog", (dialog) => void dialog.accept());
  await tools.getByRole("button", { name: m.Moderation.hide }).click();
  await expect(tools.getByRole("status")).toHaveText(m.PlaceModeration.done);
  await expect(tools).toContainText(m.Status.hidden);

  // Gone for the visitor; still there for the moderator.
  await visitor.reload();
  await expect(visitor.getByText(m.PlaceDetail.notFound)).toBeVisible();
  await page.reload();
  await expect(tools).toContainText(m.Status.hidden);

  await tools.getByRole("button", { name: m.PlaceModeration.unhide }).click();
  await expect(tools.getByRole("status")).toHaveText(m.PlaceModeration.done);
  await expect(tools).toContainText(m.Status.unverified);
  await visitor.reload();
  await expect(visitor.getByRole("heading", { level: 1, name })).toBeVisible();

  // The same tools on the edit screen, so a moderator never has to go looking.
  await page.goto(`/fr/place/${id}/edit`);
  await expect(tools).toBeVisible();
  await tools.getByRole("button", { name: m.Moderation.verify }).click();
  await expect(tools.getByRole("status")).toHaveText(m.PlaceModeration.done);
  await expect(tools).toContainText(m.Status.verified);
});
