import "server-only";

import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, GUEST_CONTEXT, type AuthContext } from "@/lib/auth";
import { verifySessionToken } from "@/lib/session";

export async function getAuthContext(): Promise<AuthContext> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  return verifySessionToken(raw) ?? { ...GUEST_CONTEXT };
}
