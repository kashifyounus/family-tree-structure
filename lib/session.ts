/**
 * Server-side credentials and signed sessions.
 *
 * Never import this from a client component: it reads secrets from the
 * environment and uses node:crypto.
 *
 * - Accounts come from `AUTH_USERS` (JSON), never from source code.
 * - Sessions are `<payload>.<signature>` where the signature is
 *   HMAC-SHA256(payload, AUTH_SECRET). A cookie or bearer token that was
 *   edited, forged, or signed with another secret is rejected.
 * - Role and display name are re-read from `AUTH_USERS` on every request,
 *   so removing or demoting an account takes effect immediately.
 */
import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { AuthContext, UserRole } from "@/lib/auth";

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

const MIN_SECRET_LENGTH = 32;
const ROLES: readonly UserRole[] = ["VIEWER", "CONTRIBUTOR", "ADMIN"];

export type ConfiguredUser = {
  email: string;
  /** Plain text, or `scrypt:<saltHex>:<hashHex>` from scripts/hash-password.mjs. */
  password: string;
  role: UserRole;
  userId: string;
  displayName: string;
};

type SessionPayload = {
  sub: string;
  iat: number;
  exp: number;
};

export class AuthConfigError extends Error {}

function getSecret(): string {
  const secret = process.env.AUTH_SECRET ?? "";
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new AuthConfigError(
      `AUTH_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters (see .env.example).`,
    );
  }
  return secret;
}

export function loadConfiguredUsers(): ConfiguredUser[] {
  const raw = process.env.AUTH_USERS;
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AuthConfigError("AUTH_USERS is not valid JSON.");
  }
  if (!Array.isArray(parsed)) {
    throw new AuthConfigError("AUTH_USERS must be a JSON array.");
  }
  return parsed.map((entry, i) => {
    const u = entry as Partial<ConfiguredUser>;
    if (
      typeof u.email !== "string" ||
      typeof u.password !== "string" ||
      !u.password ||
      typeof u.userId !== "string" ||
      !u.userId ||
      !ROLES.includes(u.role as UserRole)
    ) {
      throw new AuthConfigError(
        `AUTH_USERS[${i}] needs email, password, userId and role (VIEWER, CONTRIBUTOR or ADMIN).`,
      );
    }
    return {
      email: u.email.trim().toLowerCase(),
      password: u.password,
      role: u.role as UserRole,
      userId: u.userId,
      displayName:
        typeof u.displayName === "string" && u.displayName
          ? u.displayName
          : u.email,
    };
  });
}

function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

function passwordMatches(stored: string, given: string): boolean {
  if (stored.startsWith("scrypt:")) {
    const [, saltHex, hashHex] = stored.split(":");
    if (!saltHex || !hashHex) return false;
    const expected = Buffer.from(hashHex, "hex");
    const actual = scryptSync(given, Buffer.from(saltHex, "hex"), expected.length);
    return safeEqual(actual, expected);
  }
  return safeEqual(Buffer.from(stored, "utf8"), Buffer.from(given, "utf8"));
}

function toContext(user: ConfiguredUser): AuthContext {
  return {
    isAuthenticated: true,
    role: user.role,
    userId: user.userId,
    displayName: user.displayName,
  };
}

export function verifyCredentials(
  email: string,
  password: string,
): AuthContext | null {
  const user = loadConfiguredUsers().find(
    (u) => u.email === email.trim().toLowerCase(),
  );
  if (!user || !passwordMatches(user.password, password)) return null;
  return toContext(user);
}

function sign(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function createSessionToken(
  ctx: AuthContext,
  nowMs: number = Date.now(),
): string {
  if (!ctx.userId) throw new Error("Cannot create a session without a user");
  const iat = Math.floor(nowMs / 1000);
  const payload: SessionPayload = {
    sub: ctx.userId,
    iat,
    exp: iat + SESSION_MAX_AGE_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `${body}.${sign(body, getSecret())}`;
}

/** Returns the session for a valid, unexpired, correctly signed token; otherwise null. */
export function verifySessionToken(
  token: string | null | undefined,
  nowMs: number = Date.now(),
): AuthContext | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [body, signature] = parts;

  let secret: string;
  try {
    secret = getSecret();
  } catch {
    return null;
  }
  if (!safeEqual(Buffer.from(signature), Buffer.from(sign(body, secret)))) {
    return null;
  }

  let payload: SessionPayload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (
    typeof payload.sub !== "string" ||
    typeof payload.exp !== "number" ||
    payload.exp <= Math.floor(nowMs / 1000)
  ) {
    return null;
  }

  let users: ConfiguredUser[];
  try {
    users = loadConfiguredUsers();
  } catch {
    return null;
  }
  const user = users.find((u) => u.userId === payload.sub);
  return user ? toContext(user) : null;
}
