import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import ptBR from "../../messages/pt-BR.json";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import tr from "../../messages/tr.json";

// Needs the local Supabase stack: sign-in emails land in Mailpit (no real email is sent).
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
export const messages = { "pt-BR": ptBR, fr, tr, en } as const;
export type Locale = keyof typeof messages;

export function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
}

/** Waits for the sign-in email in Mailpit and returns the 6-digit code. */
export async function readCode(email: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
    );
    const { messages: found } = (await search.json()) as {
      messages: { ID: string }[];
    };
    if (found.length > 0) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${found[0].ID}`);
      const { Text } = (await message.json()) as { Text: string };
      const code = /^\s*(\d{6})\s*$/m.exec(Text)?.[1];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No sign-in email for ${email}`);
}

/** Signs in through the real UI with the emailed code. Returns the email used. */
export async function signIn(
  page: Page,
  locale: Locale,
  next = "/",
  prefix: string = locale,
) {
  const m = messages[locale];
  const email = uniqueEmail(prefix);
  await page.goto(`/${locale}/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel(m.Auth.emailLabel).fill(email);
  await page.getByRole("button", { name: m.Auth.sendLink }).click();
  await expect(
    page.getByRole("heading", { name: m.Auth.checkEmail }),
  ).toBeVisible();
  await page.getByLabel(m.Auth.codeLabel).fill(await readCode(email));
  await page.getByRole("button", { name: m.Auth.verify }).click();
  return email;
}

/** Forgets the session in this browser (like using another phone). */
export async function signOutLocally(page: Page) {
  // Nothing to clear before the first visit (about:blank has no storage).
  if (!page.url().startsWith("http")) return;
  await page.evaluate(() => window.localStorage.clear());
}

/** A fresh, unverified place created by a separate API user (fast test setup). */
export async function createTestPlace(name: string): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase env vars missing for e2e tests");
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const email = uniqueEmail("creator");
  const { error: otpError } = await supabase.auth.signInWithOtp({ email });
  if (otpError) throw otpError;
  const { error: verifyError } = await supabase.auth.verifyOtp({
    email,
    token: await readCode(email),
    type: "email",
  });
  if (verifyError) throw verifyError;
  // Random spot in the pilot area so test places never count as duplicates.
  const { data, error } = await supabase.rpc("create_place", {
    payload: {
      name,
      category: "loja_geral",
      lng: -43.28 + Math.random() * 0.05,
      lat: -19.68 + Math.random() * 0.03,
      not_private_home: true,
    },
  });
  if (error) throw error;
  return data as string;
}

/** Service-role client for test setup only (local default key, never in app code). */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new Error("SUPABASE_SERVICE_ROLE_KEY missing for e2e tests");
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Creates a regional moderator account and returns its email (sign in with signInAs). */
export async function createModerator(): Promise<string> {
  const admin = adminClient();
  const email = uniqueEmail("moderator");
  const { error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (error) throw error;
  const { error: rpcError } = await admin.rpc("admin_assign_moderator", {
    target_email: email,
    region_name: "Itabira",
  });
  if (rpcError) throw rpcError;
  return email;
}

/** Signs in through the UI with a given (existing) email. */
export async function signInAs(
  page: Page,
  locale: Locale,
  email: string,
  next = "/",
) {
  const m = messages[locale];
  await page.goto(`/${locale}/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel(m.Auth.emailLabel).fill(email);
  await page.getByRole("button", { name: m.Auth.sendLink }).click();
  await expect(
    page.getByRole("heading", { name: m.Auth.checkEmail }),
  ).toBeVisible();
  await page.getByLabel(m.Auth.codeLabel).fill(await readCode(email));
  await page.getByRole("button", { name: m.Auth.verify }).click();
}

/**
 * Opens the "nearby places" list (bottom sheet on phones, chip on larger
 * screens). Retries the click: the static page can be visible a moment before
 * React has hydrated it, and a click in that moment does nothing.
 */
export async function openPlaceList(page: Page, title: string) {
  const toggle = page.getByRole("button", { name: new RegExp(title) });
  await expect(async () => {
    if ((await toggle.getAttribute("aria-expanded")) !== "true")
      await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true", {
      timeout: 1_000,
    });
  }).toPass({ timeout: 10_000 });
  const list = page.getByRole("list", { name: title });
  await expect(list).toBeVisible();
  return list;
}
