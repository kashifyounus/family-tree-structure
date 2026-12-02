/**
 * Client-safe auth types and helpers. Credentials and session signing live in
 * lib/session.ts, which is server-only.
 */
export type UserRole = "GUEST" | "VIEWER" | "CONTRIBUTOR" | "ADMIN";

export type AuthContext = {
  isAuthenticated: boolean;
  role: UserRole;
  userId: string | null;
  displayName: string | null;
};

export const AUTH_COOKIE_NAME = "kinship_auth";

export const GUEST_CONTEXT: AuthContext = {
  isAuthenticated: false,
  role: "GUEST",
  userId: null,
  displayName: null,
};

export const AUTH_HINT =
  "Accounts are set up by the family admin. Ask them if you need access.";

export function canEditTree(role: UserRole): boolean {
  return role === "CONTRIBUTOR" || role === "ADMIN";
}
