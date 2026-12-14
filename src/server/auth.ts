import { createHash, randomBytes, randomUUID } from "node:crypto";
import { argon2id, hash, verify } from "argon2";
import type { Store } from "./db.ts";
import { DomainError } from "./access.ts";
import { credentials, registration } from "./validation.ts";

export const sessionCookie = "partfleet_session";
export const sessionSeconds = 12 * 60 * 60;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const now = () => Math.floor(Date.now() / 1000);
export const hashPassword = (password: string) => hash(password, { type: argon2id, timeCost: 3, memoryCost: 65536 });
const missingUserHash = "$argon2id$v=19$m=65536,t=3,p=4$RUFZUk5OUlJVQ1dIUFFFWQ$KF31H5NVwH0zSRAtbr8DytRIX2igMS0zkQ0XvJbN74A";

type User = { id: string; email: string; name: string; password_hash: string; verified_at: string | null };

function createAccountToken(db: Store, userId: string, purpose: "verify" | "reset", seconds: number) {
  const token = secret();
  db.run("DELETE FROM account_tokens WHERE user_id=? AND purpose=?", userId, purpose);
  db.run("INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at) VALUES(?,?,?,?)", digest(token), userId, purpose, now() + seconds);
  return token;
}

export async function register(db: Store, raw: unknown) {
  const input = registration.parse(raw);
  const password = await hashPassword(input.password);
  return db.transaction(() => {
    if (db.one("SELECT id FROM users WHERE email=?", input.email)) {
      throw new DomainError("An account already exists for this email.", 409);
    }
    const userId = randomUUID(), orgId = randomUUID(), warehouseId = randomUUID();
    db.run("INSERT INTO users(id,email,name,password_hash) VALUES(?,?,?,?)", userId, input.email, input.name, password);
    db.run("INSERT INTO organizations(id,name) VALUES(?,?)", orgId, input.organization);
    db.run("INSERT INTO memberships(org_id,user_id,role) VALUES(?,?,'owner')", orgId, userId);
    db.run("INSERT INTO warehouses(org_id,id,name,code) VALUES(?,?,?,'MAIN')", orgId, warehouseId, input.warehouse);
    return { token: createAccountToken(db, userId, "verify", 86400) };
  });
}

function consumeAccountToken(db: Store, token: string, purpose: "verify" | "reset") {
  const key = digest(token);
  const row = db.one<{ user_id: string }>("SELECT user_id FROM account_tokens WHERE token_hash=? AND purpose=? AND expires_at>?", key, purpose, now());
  if (!row) throw new DomainError("This link has expired or has already been used.", 400);
  db.run("DELETE FROM account_tokens WHERE token_hash=?", key);
  return row.user_id;
}

export function verifyEmail(db: Store, token: string) {
  return db.transaction(() => {
    const userId = consumeAccountToken(db, token, "verify");
    db.run("UPDATE users SET verified_at=CURRENT_TIMESTAMP WHERE id=?", userId);
  });
}

export function requestReset(db: Store, email: string) {
  return db.transaction(() => {
    const user = db.one<{ id: string }>("SELECT id FROM users WHERE email=? AND verified_at IS NOT NULL", email);
    return user ? createAccountToken(db, user.id, "reset", 1800) : undefined;
  });
}

export async function resetPassword(db: Store, token: string, password: string) {
  const encoded = await hashPassword(password);
  db.transaction(() => {
    const user = consumeAccountToken(db, token, "reset");
    db.run("UPDATE users SET password_hash=? WHERE id=?", encoded, user);
    db.run("DELETE FROM sessions WHERE user_id=?", user);
  });
}

export function limitAttempt(db: Store, scope: string, identifier: string, max: number, windowSeconds: number) {
  const key = digest(`${scope}:${identifier}`);
  db.transaction(() => {
    const time = now();
    const limit = db.one<{ attempts: number; resets_at: number }>("SELECT attempts,resets_at FROM login_limits WHERE address_key=?", key);
    if (limit && limit.resets_at > time && limit.attempts >= max) {
      throw new DomainError("Too many attempts. Please wait before trying again.", 429);
    }
    db.run(`INSERT INTO login_limits(address_key,attempts,resets_at) VALUES(?,1,?)
      ON CONFLICT(address_key) DO UPDATE SET
      attempts=CASE WHEN resets_at>? THEN attempts+1 ELSE 1 END,
      resets_at=CASE WHEN resets_at>? THEN resets_at ELSE excluded.resets_at END`,
      key, time + windowSeconds, time, time);
  });
}

export async function login(db: Store, raw: unknown) {
  const input = credentials.parse(raw);
  limitAttempt(db, "login", input.email, 8, 15 * 60);
  const user = db.one<User>("SELECT * FROM users WHERE email=?", input.email);
  const valid = await verify(user?.password_hash ?? missingUserHash, input.password);
  if (!user || !valid) throw new DomainError("The email or password is incorrect.", 401);
  if (!user.verified_at) throw new DomainError("Verify your email before signing in.", 403);

  return db.transaction(() => {
    const latest = db.one<{ password_hash: string }>("SELECT password_hash FROM users WHERE id=?", user.id);
    if (latest?.password_hash !== user.password_hash) throw new DomainError("Your password changed. Sign in again.", 401);
    const token = secret();
    db.run("DELETE FROM login_limits WHERE address_key=?", digest(`login:${input.email}`));
    db.run("DELETE FROM sessions WHERE user_id=? AND expires_at<=?", user.id, now());
    db.run("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)", digest(token), user.id, now() + sessionSeconds);
    return token;
  });
}

export function sessionUser(db: Store, token: string | undefined) {
  if (!token || !/^[\w-]{43}$/.test(token)) return;
  return db.one<{ id: string; name: string; email: string }>(`SELECT u.id,u.name,u.email FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.verified_at IS NOT NULL`, digest(token), now());
}

export function revokeSession(db: Store, token: string | undefined) {
  if (token) db.run("DELETE FROM sessions WHERE token_hash=?", digest(token));
}

export function workspaces(db: Store, userId: string) {
  return db.rows<{ id: string; name: string; demo: number }>(`SELECT o.id,o.name,o.demo FROM organizations o
    JOIN memberships m ON m.org_id=o.id WHERE m.user_id=? AND m.active=1 ORDER BY o.name`, userId);
}
