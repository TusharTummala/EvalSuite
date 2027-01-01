
/*
============================================================================
Authentication and Authorization E2E Tests
============================================================================

Purpose:
  Validates the application's authentication workflows and role-based
  access restrictions through browser-based integration tests.

Test Coverage:
  - Redirects unauthenticated users from private pages to sign-in.
  - Rejects invalid login credentials.
  - Allows administrators to sign in and access the dashboard.
  - Allows student registration while preventing access to admin pages.

Configuration:
  - ADMIN_EMAIL: Administrator account email.
  - ADMIN_PASSWORD: Administrator account password.
  - Uses development defaults when environment variables are not provided.

============================================================================
*/

import { expect, test } from "@playwright/test";

// Uses configured administrator credentials or the development defaults.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@evalsuite.local";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "Admin@12345";

// Verifies that unauthenticated users are redirected from private admin pages.
test("private pages redirect to the sign-in page", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

// Verifies that the login flow rejects incorrect administrator credentials.
test("rejects wrong credentials", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill("definitely-wrong-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("invalid email or password")).toBeVisible();
});

// Verifies that an administrator can authenticate and access the dashboard.
test("admin can sign in and reach the dashboard", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

// Verifies student registration and prevents the registered student from
// accessing administrator-only pages.
test("a new student can register and is kept out of admin pages", async ({ page }) => {
  const email = `student-${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Test Student");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Passw0rd!");
  await page.getByLabel("Confirm password").fill("Passw0rd!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/student$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/student$/);
});
