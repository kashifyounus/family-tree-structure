import { createHmac } from "node:crypto";
import {
  AuthConfigError,
  createSessionToken,
  hashPassword,
  SESSION_MAX_AGE_SECONDS,
  verifyCredentials,
  verifySessionToken,
} from "@/lib/session";
import {
  authFromAuthorizationHeader,
  loginMobile,
  requireMobileAuth,
} from "@/lib/mobileApiAuth";

const SECRET = "test-secret-that-is-at-least-32-characters-long";

const USERS = [
  {
    email: "Owner@Example.test",
    password: "owner-pass",
    role: "ADMIN",
    userId: "user-owner",
    displayName: "Owner",
  },
  {
    email: "viewer@example.test",
    password: hashPassword("viewer-pass"),
    role: "VIEWER",
    userId: "user-viewer",
    displayName: "Viewer",
  },
];

const originalSecret = process.env.AUTH_SECRET;
const originalUsers = process.env.AUTH_USERS;

beforeEach(() => {
  process.env.AUTH_SECRET = SECRET;
  process.env.AUTH_USERS = JSON.stringify(USERS);
});

afterAll(() => {
  process.env.AUTH_SECRET = originalSecret ?? "";
  process.env.AUTH_USERS = originalUsers ?? "";
});

function b64(obj: unknown) {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
}

function viewerToken() {
  const session = verifyCredentials("viewer@example.test", "viewer-pass");
  return createSessionToken(session!);
}

describe("verifyCredentials", () => {
  it("accepts plain and scrypt-hashed passwords from AUTH_USERS", () => {
    expect(verifyCredentials("owner@example.test", "owner-pass")?.role).toBe("ADMIN");
    expect(verifyCredentials("viewer@example.test", "viewer-pass")?.role).toBe("VIEWER");
  });

  it("rejects wrong passwords and unknown users", () => {
    expect(verifyCredentials("owner@example.test", "nope")).toBeNull();
    expect(verifyCredentials("viewer@example.test", "nope")).toBeNull();
    expect(verifyCredentials("nobody@example.test", "owner-pass")).toBeNull();
  });

  it("no longer accepts the old hardcoded demo passwords", () => {
    expect(verifyCredentials("kashifyounus@mughals.local", "mughal")).toBeNull();
    expect(verifyCredentials("admin@kinship.local", "admin")).toBeNull();
  });

  it("has no accounts when AUTH_USERS is empty", () => {
    process.env.AUTH_USERS = "";
    expect(verifyCredentials("owner@example.test", "owner-pass")).toBeNull();
  });

  it("refuses to issue sessions without a strong AUTH_SECRET", () => {
    process.env.AUTH_SECRET = "short";
    const session = verifyCredentials("owner@example.test", "owner-pass");
    expect(() => createSessionToken(session!)).toThrow(AuthConfigError);
  });
});

describe("verifySessionToken", () => {
  it("round-trips a signed session", () => {
    expect(verifySessionToken(viewerToken())).toEqual({
      isAuthenticated: true,
      role: "VIEWER",
      userId: "user-viewer",
      displayName: "Viewer",
    });
  });

  it("rejects the old unsigned JSON cookie format", () => {
    const forged = JSON.stringify({
      role: "ADMIN",
      userId: "user-owner",
      displayName: "Owner",
    });
    expect(verifySessionToken(forged)).toBeNull();
  });

  it("rejects a token whose payload was swapped to another user", () => {
    const [, signature] = viewerToken().split(".");
    const now = Math.floor(Date.now() / 1000);
    const forgedBody = b64({ sub: "user-owner", iat: now, exp: now + 3600 });
    expect(verifySessionToken(`${forgedBody}.${signature}`)).toBeNull();
  });

  it("rejects a token signed with a different secret", () => {
    const now = Math.floor(Date.now() / 1000);
    const body = b64({ sub: "user-owner", iat: now, exp: now + 3600 });
    const sig = createHmac("sha256", "attacker-guess-attacker-guess-attacker")
      .update(body)
      .digest("base64url");
    expect(verifySessionToken(`${body}.${sig}`)).toBeNull();
  });

  it("rejects tokens after the server secret is rotated", () => {
    const token = viewerToken();
    process.env.AUTH_SECRET = "a-completely-different-secret-of-32-plus-chars";
    expect(verifySessionToken(token)).toBeNull();
  });

  it("rejects all tokens when AUTH_SECRET is missing", () => {
    const token = viewerToken();
    process.env.AUTH_SECRET = "";
    expect(verifySessionToken(token)).toBeNull();
  });

  it("rejects expired tokens", () => {
    const session = verifyCredentials("viewer@example.test", "viewer-pass")!;
    const issuedAt = Date.now() - (SESSION_MAX_AGE_SECONDS + 60) * 1000;
    expect(verifySessionToken(createSessionToken(session, issuedAt))).toBeNull();
  });

  it("rejects sessions for accounts removed from AUTH_USERS", () => {
    const token = viewerToken();
    process.env.AUTH_USERS = JSON.stringify([USERS[0]]);
    expect(verifySessionToken(token)).toBeNull();
  });

  it("takes the role from server config, not from the token", () => {
    const token = viewerToken();
    process.env.AUTH_USERS = JSON.stringify([
      USERS[0],
      { ...USERS[1], role: "CONTRIBUTOR" },
    ]);
    expect(verifySessionToken(token)?.role).toBe("CONTRIBUTOR");
  });

  it("rejects malformed input", () => {
    for (const bad of [undefined, "", ".", "abc", "a.b.c", "%%%.%%%"]) {
      expect(verifySessionToken(bad)).toBeNull();
    }
  });
});

describe("mobile bearer auth", () => {
  it("issues a signed token that the API accepts", () => {
    const result = loginMobile("owner@example.test", "owner-pass");
    expect(result).not.toBeNull();
    expect(requireMobileAuth(`Bearer ${result!.token}`).role).toBe("ADMIN");
  });

  it("rejects a forged base64 JSON bearer token (old format)", () => {
    const forged = b64({ role: "ADMIN", userId: "user-owner", displayName: "x" });
    expect(authFromAuthorizationHeader(`Bearer ${forged}`)).toBeNull();
    expect(() => requireMobileAuth(`Bearer ${forged}`)).toThrow("Unauthorized");
  });
});
