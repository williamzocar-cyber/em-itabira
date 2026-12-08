import { expect, test } from "@playwright/test";
import fr from "../../messages/fr.json";
import {
  containsMetadata,
  jpegSegments,
  webpChunks,
} from "../../src/lib/photos/process";
import { addGpsExif } from "../fixtures/exif";
import {
  adminClient,
  createModerator,
  createTestPlace,
  signIn,
  signInAs,
  signOutLocally,
} from "./helpers";

// Phase 4 acceptance (SPEC 14): a photo is invisible until approved, and the
// uploaded file provably carries no GPS data.

test("photo: GPS removed on the device, hidden until a moderator approves it", async ({
  page,
}) => {
  test.slow();
  const name = `Salle photo ${Date.now()}`;
  const placeId = await createTestPlace(name);

  // A 2000×1500 JPEG with a phone-style GPS EXIF block.
  await page.goto("/fr");
  const baseJpeg = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 2000;
    canvas.height = 1500;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(0, 0, 2000, 1500);
    ctx.fillStyle = "#fff";
    ctx.fillRect(400, 300, 1200, 900);
    const blob = await new Promise<Blob>((r) =>
      canvas.toBlob((b) => r(b!), "image/jpeg", 0.9),
    );
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  const original = addGpsExif(Uint8Array.from(baseJpeg));
  expect(jpegSegments(original)).toContain("APP1");
  expect(containsMetadata(original)).toBe(true);

  // Member uploads it from the place card.
  await signIn(page, "fr", `/place/${placeId}-test`, "photographer");
  await page.getByRole("button", { name: fr.Photos.add }).click();
  await expect(page.getByText(fr.Photos.warning)).toBeVisible();
  await page.getByLabel(fr.Photos.choose).setInputFiles({
    name: "gps.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(original),
  });
  await expect(page.getByText(fr.Photos.uploaded)).toBeVisible();

  // What reached the server: resized, re-encoded, no EXIF/GPS.
  const admin = adminClient();
  const { data: rows } = await admin
    .from("photos")
    .select("storage_path, thumb_path, width, height, status")
    .eq("place_id", placeId);
  expect(rows).toHaveLength(1);
  const row = rows![0];
  expect(row.status).toBe("pending");
  expect(Math.max(row.width, row.height)).toBe(1600);
  for (const path of [row.storage_path, row.thumb_path]) {
    const { data: file, error } = await admin.storage
      .from("photos-pending")
      .download(path);
    expect(error).toBeNull();
    const bytes = new Uint8Array(await file!.arrayBuffer());
    expect(containsMetadata(bytes)).toBe(false);
    expect(webpChunks(bytes).length > 0 || jpegSegments(bytes).length > 0).toBe(
      true,
    );
  }

  // Not visible to visitors before approval.
  await signOutLocally(page);
  await page.goto(`/fr/place/${placeId}-test`);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByRole("img", { name: `Photo de ${name}` })).toHaveCount(
    0,
  );

  // A regional moderator approves it in the panel.
  const moderator = await createModerator();
  await signInAs(page, "fr", moderator, "/moderation");
  await expect(
    page.getByRole("heading", { name: fr.Moderation.title }),
  ).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: name });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: fr.Moderation.approve }).click();
  // Handled items leave the queue; the panel confirms it.
  await expect(page.locator("#moderation-status")).toHaveText(
    fr.Moderation.done,
  );
  await expect(item).toHaveCount(0);

  // Now public, served from the public bucket.
  await signOutLocally(page);
  await page.goto(`/fr/place/${placeId}-test`);
  const photo = page.getByRole("img", { name: `Photo de ${name}` });
  await expect(photo).toBeVisible();
  await expect(photo).toHaveAttribute("src", /photos-public/);
});

test("moderators verify places and work only in their region", async ({
  page,
}) => {
  test.slow();
  const name = `Salle à modérer ${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const placeId = await createTestPlace(name);

  // Members never see the panel.
  await signIn(page, "fr", "/moderation", "member");
  await expect(page.getByText(fr.Moderation.notAllowed)).toBeVisible();

  await signOutLocally(page);
  const moderator = await createModerator();
  await signInAs(page, "fr", moderator, "/moderation");
  await page
    .getByRole("tab", { name: new RegExp(fr.Moderation.tabs.unverified) })
    .click();
  const item = page.getByRole("listitem").filter({ hasText: name });
  await item.getByRole("button", { name: fr.Moderation.verify }).click();
  await expect(page.locator("#moderation-status")).toHaveText(
    fr.Moderation.done,
  );
  await expect(item).toHaveCount(0);

  await page.goto(`/fr/place/${placeId}-test`);
  await expect(page.getByText(/^Vérifié/)).toBeVisible();

  // Every action is logged.
  const { data: log } = await adminClient()
    .from("moderation_log")
    .select("action")
    .eq("target_id", placeId);
  expect(log?.map((l) => l.action)).toContain("place_verified");
});
