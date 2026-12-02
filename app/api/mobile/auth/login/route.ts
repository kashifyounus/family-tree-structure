import { loginMobile } from "@/lib/mobileApiAuth";
import { AuthConfigError } from "@/lib/session";

export async function POST(request: Request) {
  const body = (await request.json()) as { email?: string; password?: string };
  const email = body.email?.trim() ?? "";
  const password = body.password ?? "";

  let result: ReturnType<typeof loginMobile>;
  try {
    result = loginMobile(email, password);
  } catch (err) {
    if (err instanceof AuthConfigError) {
      console.error(`[auth] ${err.message}`);
      return Response.json(
        { ok: false, error: "Sign-in is not configured on this server" },
        { status: 503 },
      );
    }
    throw err;
  }
  if (!result) {
    return Response.json({ ok: false, error: "Invalid email or password" }, { status: 401 });
  }

  return Response.json({
    ok: true,
    token: result.token,
    role: result.session.role,
    displayName: result.session.displayName,
  });
}
