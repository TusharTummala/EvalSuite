import { defineConfig } from "@playwright/test";

// Expects the full stack to be running: MongoDB + `cargo run` (port 8080) + `npm run dev` (port 3000).
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
