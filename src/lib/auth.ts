import { cookies } from "next/headers";
import { ADMIN_COOKIE, createAdminToken, verifyAdminToken, verifyAdminPassword } from "@/lib/auth-token";

export { createAdminToken, verifyAdminToken, verifyAdminPassword, ADMIN_COOKIE };

export async function getAdminSession(): Promise<boolean> {
  const jar = await cookies();
  return verifyAdminToken(jar.get(ADMIN_COOKIE)?.value);
}

export async function setAdminCookie() {
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, createAdminToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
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
