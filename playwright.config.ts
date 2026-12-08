import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Tests talk to Supabase directly too (test setup): use the same settings as the app.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PORT = 3100;

// E2E tests run against the real static export (out/), like Cloudflare Pages serves it.
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  // Map rendering uses software WebGL: too many browsers at once slow each other down.
  workers: process.env.CI ? 2 : 4,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
    // Software WebGL so MapLibre can render in headless CI.
    launchOptions: {
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "pnpm build && node scripts/serve-out.mjs",
    env: { PORT: String(PORT) },
    url: `http://localhost:${PORT}/fr`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
