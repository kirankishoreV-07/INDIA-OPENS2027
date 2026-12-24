// Lists are stored as JSON text and times as epoch milliseconds, so both
// drivers return identical values.
export const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS restaurants (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, cuisine TEXT NOT NULL,
    description TEXT NOT NULL, lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL,
    rating DOUBLE PRECISION NOT NULL, open_hours TEXT NOT NULL, is_open BOOLEAN NOT NULL,
    price_band INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS dishes (
    id TEXT PRIMARY KEY, restaurant_id TEXT NOT NULL REFERENCES restaurants(id), name TEXT NOT NULL,
    veg_type TEXT NOT NULL CHECK (veg_type IN ('veg','egg','nonveg')), jain_friendly BOOLEAN NOT NULL,
    spice_level INTEGER NOT NULL, allergens TEXT NOT NULL, price INTEGER NOT NULL,
    prep_minutes INTEGER NOT NULL, rating DOUBLE PRECISION NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS dishes_restaurant ON dishes (restaurant_id)`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT UNIQUE, password_hash TEXT, name TEXT NOT NULL,
    diet TEXT NOT NULL CHECK (diet IN ('veg','jain','eggetarian','nonveg')), allergens TEXT NOT NULL,
    city TEXT NOT NULL, lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL,
    address TEXT NOT NULL, budget DOUBLE PRECISION, approval_lock BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DOUBLE PRECISION NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS tokens (
    hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, expires_at DOUBLE PRECISION NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS carts (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, restaurant_id TEXT,
    items TEXT NOT NULL, constraints TEXT NOT NULL, group_code TEXT UNIQUE)`,
  `CREATE TABLE IF NOT EXISTS confirmations (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cart_hash TEXT NOT NULL, total INTEGER NOT NULL, expires_at DOUBLE PRECISION NOT NULL,
    used_at DOUBLE PRECISION, approval TEXT NOT NULL, snapshot TEXT NOT NULL,
    genie_yes INTEGER NOT NULL DEFAULT -1)`,
  `CREATE INDEX IF NOT EXISTS confirmations_user ON confirmations (user_id)`,
  `CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(id), items TEXT NOT NULL, total INTEGER NOT NULL,
    eta_minutes INTEGER NOT NULL, placed_at DOUBLE PRECISION NOT NULL, cancelled_at DOUBLE PRECISION,
    confirmation_id TEXT NOT NULL UNIQUE)`,
  `CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id, placed_at)`,
];
