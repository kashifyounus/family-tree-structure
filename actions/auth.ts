"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { AUTH_COOKIE_NAME, type AuthContext } from "@/lib/auth";
import {
  AuthConfigError,
  createSessionToken,
  SESSION_MAX_AGE_SECONDS,
  verifyCredentials,
} from "@/lib/session";
import { getAuthContext } from "@/lib/auth.server";

export async function getSession(): Promise<AuthContext> {
  return getAuthContext();
}

export async function signIn(
  email: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  let token: string;
  try {
    const session = verifyCredentials(email, password);
    if (!session) {
      return { ok: false, error: "Invalid email or password" };
    }
    token = createSessionToken(session);
  } catch (err) {
    if (err instanceof AuthConfigError) {
      console.error(`[auth] ${err.message}`);
      return { ok: false, error: "Sign-in is not configured on this server" };
    }
    throw err;
  }
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  revalidatePath("/", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/login");
  return { ok: true };
}

export async function signOut(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_COOKIE_NAME);
  revalidatePath("/", "layout");
}
