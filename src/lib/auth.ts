import { cookies } from "next/headers";
import { ADMIN_COOKIE, createAdminToken, verifyAdminToken, verifyAdminPassword } from "@/lib/auth-token";

export { createAdminToken, verifyAdminToken, verifyAdminPassword, ADMIN_COOKIE };

export async function getAdminSession(): Promise<boolean> {
  const jar = await cookies();
  return verifyAdminToken(jar.get(ADMIN_COOKIE)?.value);
}

function shouldUseSecureCookie(request?: Request): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  if (!request) return true;
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  try {
    const url = new URL(request.url);
    const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "https:" || !isLocal;
  } catch {
    return true;
  }
}

export async function setAdminCookie(request?: Request) {
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, createAdminToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(request),
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function clearAdminCookie() {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
}

export function adminFromRequest(request: Request): boolean {
  const header = request.headers.get("cookie") || "";
  const part = header.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${ADMIN_COOKIE}=`));
  return verifyAdminToken(part?.slice(ADMIN_COOKIE.length + 1));
}
