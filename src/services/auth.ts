import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { query } from "../db";
import { CITY_CENTRES } from "../domain/geo";
import { AppError, type Allergen, type City, type Diet, type User } from "../domain/types";

export interface NewUser {
  diet: Diet;
  allergens: Allergen[];
  city: City;
  budget?: number | null;
  name?: string;
  email?: string | null;
  password?: string;
  address?: string;
  lat?: number;
  lng?: number;
  approval_lock?: boolean;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
}

function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 32));
}

function toUser(row: Record<string, unknown>): User {
  const { password_hash: _p, created_at: _c, ...u } = row;
  return { ...u, allergens: JSON.parse(row.allergens as string) } as User;
}

export async function createUser(input: NewUser): Promise<User> {
  const centre = CITY_CENTRES[input.city];
  const email = input.email?.trim().toLowerCase() || null;
  if (email && (await query("SELECT 1 FROM users WHERE email=$1", [email])).length) {
    throw new AppError("EMAIL_TAKEN", "That email already has an account.", 409);
  }
  const rows = await query(
    `INSERT INTO users (id,email,password_hash,name,diet,allergens,city,lat,lng,address,budget,approval_lock,created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [
      randomUUID(), email, input.password ? hashPassword(input.password) : null, input.name || "Guest",
      input.diet, JSON.stringify(input.allergens), input.city, input.lat ?? centre.lat, input.lng ?? centre.lng,
      input.address || `City centre, ${input.city}`, input.budget ?? null, input.approval_lock ?? false, Date.now(),
    ],
  );
  return toUser(rows[0]);
}

export async function updateProfile(user: User, patch: Partial<NewUser>): Promise<User> {
  const city = patch.city ?? user.city;
  const moved = city !== user.city ? CITY_CENTRES[city] : null;
  const rows = await query(
    `UPDATE users SET name=$2, diet=$3, allergens=$4, city=$5, lat=$6, lng=$7, address=$8, budget=$9, approval_lock=$10
     WHERE id=$1 RETURNING *`,
    [
      user.id, patch.name ?? user.name, patch.diet ?? user.diet, JSON.stringify(patch.allergens ?? user.allergens), city,
      patch.lat ?? moved?.lat ?? user.lat, patch.lng ?? moved?.lng ?? user.lng, patch.address ?? user.address,
      patch.budget === undefined ? user.budget : patch.budget, patch.approval_lock ?? user.approval_lock,
    ],
  );
  return toUser(rows[0]);
}

export async function logIn(email: string, password: string): Promise<User> {
  const [row] = await query("SELECT * FROM users WHERE email=$1", [email.trim().toLowerCase()]);
  if (!row?.password_hash || !verifyPassword(password, row.password_hash as string)) {
    throw new AppError("BAD_LOGIN", "Wrong email or password.", 401);
  }
  return toUser(row);
}

/** Only the hash is stored; the raw token is shown once. */
export async function issueToken(userId: string, kind: "session" | "api", days = 30): Promise<string> {
  const token = `tg_${randomBytes(24).toString("base64url")}`;
  await query("INSERT INTO tokens (hash,user_id,kind,expires_at) VALUES ($1,$2,$3,$4)", [
    sha(token), userId, kind, Date.now() + days * 86_400_000,
  ]);
  return token;
}

/** Pass kind="session" for things only a person on the website may do. */
export async function userForToken(token: string | null | undefined, kind?: "session"): Promise<User | null> {
  if (!token) return null;
  const [row] = await query(
    "SELECT u.* FROM tokens t JOIN users u ON u.id=t.user_id WHERE t.hash=$1 AND t.expires_at>$2 AND t.kind=COALESCE($3,t.kind)",
    [sha(token), Date.now(), kind ?? null],
  );
  return row ? toUser(row) : null;
}

export async function userById(id: string): Promise<User | null> {
  const [row] = await query("SELECT * FROM users WHERE id=$1", [id]);
  return row ? toUser(row) : null;
}

export async function revokeToken(token: string) {
  await query("DELETE FROM tokens WHERE hash=$1", [sha(token)]);
}
