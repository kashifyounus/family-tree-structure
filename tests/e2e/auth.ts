import type { BrowserContext } from "@playwright/test";
import { AUTH_COOKIE_NAME } from "../../lib/auth";
import { createSessionToken } from "../../lib/session";

/** Signs in with a real signed session (AUTH_SECRET/AUTH_USERS come from playwright.config.ts). */
export async function signInAsContributor(context: BrowserContext) {
  const token = createSessionToken({
    isAuthenticated: true,
    role: "CONTRIBUTOR",
    userId: "user-contributor",
    displayName: "Family Contributor",
  });
  await context.addCookies([
    {
      name: AUTH_COOKIE_NAME,
      value: token,
      url: "http://127.0.0.1:3000",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}
