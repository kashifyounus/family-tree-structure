import { GUEST_CONTEXT, type AuthContext } from "@/lib/auth";
import {
  createSessionToken,
  verifyCredentials,
  verifySessionToken,
} from "@/lib/session";

export function authFromAuthorizationHeader(
  header: string | null,
): AuthContext | null {
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return verifySessionToken(token);
}

export function loginMobile(
  email: string,
  password: string,
): { token: string; session: AuthContext } | null {
  const session = verifyCredentials(email, password);
  if (!session) return null;
  return { token: createSessionToken(session), session };
}

export function requireMobileAuth(header: string | null): AuthContext {
  const ctx = authFromAuthorizationHeader(header);
  if (!ctx?.isAuthenticated) {
    throw new Error("Unauthorized");
  }
  return ctx;
}

export function optionalMobileAuth(header: string | null): AuthContext {
  return authFromAuthorizationHeader(header) ?? { ...GUEST_CONTEXT };
}
