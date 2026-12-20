import { hmacSign, safeEqual, sha256 } from "@/lib/crypto";

export function sessionSecret(): string {
  return process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || "dev-insecure-session";
}

export function createAdminToken(): string {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = `admin.${exp}`;
  return `${payload}.${hmacSign(payload, sessionSecret())}`;
}

export function verifyAdminToken(token?: string | null): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [role, exp, sig] = parts;
  const payload = `${role}.${exp}`;
  if (!safeEqual(sig, hmacSign(payload, sessionSecret()))) return false;
  if (role !== "admin") return false;
  return Number(exp) > Date.now();
}

export function verifyAdminPassword(password: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  return safeEqual(sha256(password), sha256(expected));
}

export const ADMIN_COOKIE = "deski_admin";
