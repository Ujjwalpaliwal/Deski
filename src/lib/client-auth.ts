import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { hmacSign, safeEqual } from "@/lib/crypto";
import { sessionSecret } from "@/lib/auth-token";
import { ClientAccount } from "@/lib/models";

export const CLIENT_COOKIE = "deski_client";
export const CLIENT_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashClientPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyClientPassword(password: string, storedHash?: string | null): boolean {
  if (!storedHash || !password) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derived = scryptSync(password, salt, keyBuf.length);
    return keyBuf.length === derived.length && timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function createClientToken(email: string): { token: string; expiresAt: number } {
  const normalized = normalizeEmail(email);
  const exp = Date.now() + CLIENT_SESSION_TTL_MS;
  const encodedEmail = Buffer.from(normalized, "utf8").toString("base64url");
  const payload = `client.${encodedEmail}.${exp}`;
  return { token: `${payload}.${hmacSign(payload, sessionSecret())}`, expiresAt: exp };
}

export function verifyClientToken(token?: string | null): { email: string; expiresAt: number } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [role, encodedEmail, expRaw, sig] = parts;
  if (role !== "client") return null;
  const payload = `${role}.${encodedEmail}.${expRaw}`;
  if (!safeEqual(sig, hmacSign(payload, sessionSecret()))) return null;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Date.now()) return null;
  try {
    const email = Buffer.from(encodedEmail, "base64url").toString("utf8");
    if (!email || !email.includes("@")) return null;
    return { email, expiresAt: exp };
  } catch {
    return null;
  }
}

function shouldUseSecureCookie(request?: Request): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  if (!request) return true;
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  try {
    const url = new URL(request.url);
    return url.protocol === "https:" || (url.hostname !== "localhost" && url.hostname !== "127.0.0.1");
  } catch {
    return true;
  }
}

export async function setClientCookie(email: string, request?: Request): Promise<number> {
  const { token, expiresAt } = createClientToken(email);
  const jar = await cookies();
  jar.set(CLIENT_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(request),
    path: "/",
    maxAge: Math.floor(CLIENT_SESSION_TTL_MS / 1000),
  });
  return expiresAt;
}

export async function clearClientCookie() {
  const jar = await cookies();
  jar.delete(CLIENT_COOKIE);
}

export function clientFromRequest(request: Request): { email: string; expiresAt: number } | null {
  const header = request.headers.get("cookie") || "";
  const part = header.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${CLIENT_COOKIE}=`));
  return verifyClientToken(part ? decodeURIComponent(part.slice(CLIENT_COOKIE.length + 1)) : null);
}

export async function ensureOrVerifyClientAccount(input: {
  email: string;
  password: string;
  name?: string;
}): Promise<{ ok: true; created: boolean } | { ok: false; error: string }> {
  const email = normalizeEmail(input.email);
  const existing = await ClientAccount.findOne({ email }).lean() as { passwordHash?: string } | null;
  if (!existing) {
    await ClientAccount.create({
      email,
      passwordHash: hashClientPassword(input.password),
      name: input.name?.trim() || undefined,
      lastLoginAt: new Date(),
    });
    return { ok: true, created: true };
  }
  if (!verifyClientPassword(input.password, existing.passwordHash)) {
    return {
      ok: false,
      error: "An account already exists for this email. Enter the correct password to continue.",
    };
  }
  await ClientAccount.updateOne({ email }, { $set: { lastLoginAt: new Date() } });
  return { ok: true, created: false };
}

export async function verifyClientLogin(
  emailRaw: string,
  password: string,
): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const email = normalizeEmail(emailRaw);
  const account = await ClientAccount.findOne({ email }).lean() as { passwordHash?: string } | null;
  if (!account || !verifyClientPassword(password, account.passwordHash)) {
    return { ok: false, error: "Invalid email or password." };
  }
  await ClientAccount.updateOne({ email }, { $set: { lastLoginAt: new Date() } });
  return { ok: true, email };
}
