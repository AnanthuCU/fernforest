// Creates the database tables. Run with: npm run migrate (from the repo root).
// Schema changes use the direct (unpooled) Neon connection; fall back to the pooled one.
import pg from "pg";

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL_UNPOOLED or DATABASE_URL must be set");
  process.exit(1);
}

const client = new pg.Client({ connectionString });

try {
  console.log("Running database migrations...");
  await client.connect();
  await client.query("BEGIN");

  // Leads table
  await client.query(`
    CREATE TABLE IF NOT EXISTS leads (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // Orders table
  await client.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      notes TEXT,
      total NUMERIC(10,2) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // Order Items table
  await client.query(`
    CREATE TABLE IF NOT EXISTS order_items (
      id SERIAL PRIMARY KEY,
      order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL,
      name TEXT NOT NULL,
      price NUMERIC(10,2) NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      size TEXT
    );
  `);

  // Customer login (Better Auth). Table and column names are Better Auth's
  // defaults, so they are quoted camelCase; "phone" is our additional field.
  await client.query(`
    CREATE TABLE IF NOT EXISTS "user" (
      "id" TEXT PRIMARY KEY,
      "name" TEXT NOT NULL,
      "email" TEXT NOT NULL UNIQUE,
      "emailVerified" BOOLEAN NOT NULL DEFAULT FALSE,
      "image" TEXT,
      "phone" TEXT,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS "session" (
      "id" TEXT PRIMARY KEY,
      "expiresAt" TIMESTAMPTZ NOT NULL,
      "token" TEXT NOT NULL UNIQUE,
      "ipAddress" TEXT,
      "userAgent" TEXT,
      "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS session_user_id_idx ON "session"("userId");
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS "account" (
      "id" TEXT PRIMARY KEY,
      "accountId" TEXT NOT NULL,
      "providerId" TEXT NOT NULL,
      "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
      "accessToken" TEXT,
      "refreshToken" TEXT,
      "idToken" TEXT,
      "accessTokenExpiresAt" TIMESTAMPTZ,
      "refreshTokenExpiresAt" TIMESTAMPTZ,
      "scope" TEXT,
      "password" TEXT,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS account_user_id_idx ON "account"("userId");
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS "verification" (
      "id" TEXT PRIMARY KEY,
      "identifier" TEXT NOT NULL,
      "value" TEXT NOT NULL,
      "expiresAt" TIMESTAMPTZ NOT NULL,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS verification_identifier_idx ON "verification"("identifier");
  `);

  // Saved delivery addresses for signed-in customers
  await client.query(`
    CREATE TABLE IF NOT EXISTS customer_addresses (
      id SERIAL PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT 'Home',
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      is_default BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS customer_addresses_user_id_idx ON customer_addresses(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS customer_addresses_one_default_idx
      ON customer_addresses(user_id) WHERE is_default;
  `);

  // Orders placed while signed in belong to that customer; guest orders stay NULL.
  await client.query(`
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES "user"("id") ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS orders_user_id_idx ON orders(user_id);
  `);

  // Grow planner (admin). Crops carry the defaults; each plan line copies them
  // when it is created, so editing a crop later doesn't move existing plans.
  await client.query(`
    CREATE TABLE IF NOT EXISTS grow_crops (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      grow_days INTEGER NOT NULL CHECK (grow_days BETWEEN 1 AND 90),
      soak_hours INTEGER NOT NULL DEFAULT 0 CHECK (soak_hours BETWEEN 0 AND 48),
      seed_grams_per_tray NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (seed_grams_per_tray >= 0),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS grow_plans (
      id SERIAL PRIMARY KEY,
      market_date DATE NOT NULL,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS grow_plans_market_date_idx ON grow_plans(market_date);

    CREATE TABLE IF NOT EXISTS grow_plan_items (
      id SERIAL PRIMARY KEY,
      plan_id INTEGER NOT NULL REFERENCES grow_plans(id) ON DELETE CASCADE,
      crop_id INTEGER NOT NULL REFERENCES grow_crops(id),
      trays INTEGER NOT NULL CHECK (trays > 0),
      grow_days INTEGER NOT NULL,
      soak_hours INTEGER NOT NULL DEFAULT 0,
      seed_grams_per_tray NUMERIC(8,2) NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'planned'
        CHECK (status IN ('planned', 'soaked', 'sown', 'harvested')),
      yield_grams NUMERIC(10,2) CHECK (yield_grams >= 0),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (plan_id, crop_id)
    );
  `);

  // Seed in tablespoons (measured separately from grams: density differs per
  // crop) and watering. Waterings per day depend on conditions, so each crop
  // has a count for cool/humid, normal and hot/dry weather. 0 = not set yet.
  await client.query(`
    ALTER TABLE grow_crops
      ADD COLUMN IF NOT EXISTS seed_tbsp_per_tray NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (seed_tbsp_per_tray >= 0),
      ADD COLUMN IF NOT EXISTS waterings_cool SMALLINT NOT NULL DEFAULT 1 CHECK (waterings_cool BETWEEN 0 AND 6),
      ADD COLUMN IF NOT EXISTS waterings_normal SMALLINT NOT NULL DEFAULT 2 CHECK (waterings_normal BETWEEN 0 AND 6),
      ADD COLUMN IF NOT EXISTS waterings_hot SMALLINT NOT NULL DEFAULT 3 CHECK (waterings_hot BETWEEN 0 AND 6);

    -- Plan lines keep their own copy of the seed amount, like grams.
    ALTER TABLE grow_plan_items
      ADD COLUMN IF NOT EXISTS seed_tbsp_per_tray NUMERIC(6,2) NOT NULL DEFAULT 0;
  `);

  // Water per tray depends on the weather too (e.g. 1x 350 ml when cool,
  // 3x 150 ml when hot), so each condition gets its own amount. The earlier
  // single amount, if any, is copied into all three and then removed.
  await client.query(`
    ALTER TABLE grow_crops
      ADD COLUMN IF NOT EXISTS water_ml_cool INTEGER NOT NULL DEFAULT 0 CHECK (water_ml_cool >= 0),
      ADD COLUMN IF NOT EXISTS water_ml_normal INTEGER NOT NULL DEFAULT 0 CHECK (water_ml_normal >= 0),
      ADD COLUMN IF NOT EXISTS water_ml_hot INTEGER NOT NULL DEFAULT 0 CHECK (water_ml_hot >= 0);

    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_name = 'grow_crops' AND column_name = 'water_ml_per_tray') THEN
        UPDATE grow_crops
          SET water_ml_cool = water_ml_per_tray,
              water_ml_normal = water_ml_per_tray,
              water_ml_hot = water_ml_per_tray
          WHERE water_ml_per_tray > 0;
        ALTER TABLE grow_crops DROP COLUMN water_ml_per_tray;
      END IF;
    END $$;
  `);

  // Real-life dates and harvests:
  // - sow_date: the day a line was actually sown, when it differs from the plan.
  // - "harvesting": a tray is being picked over several days (some crops are
  //   kept for weeks after market day); "harvested" means the tray is cleared.
  // - grow_harvests: each picking from a line. grow_packs: boxes packed on a
  //   day ("12 x Mix box"); its pickings say which trays it came from.
  // The old single yield number becomes one picking on market day. The column
  // stays (emptied) so the previous app version keeps working during deploy.
  await client.query(`
    ALTER TABLE grow_plan_items ADD COLUMN IF NOT EXISTS sow_date DATE;

    ALTER TABLE grow_plan_items DROP CONSTRAINT IF EXISTS grow_plan_items_status_check;
    ALTER TABLE grow_plan_items ADD CONSTRAINT grow_plan_items_status_check
      CHECK (status IN ('planned', 'soaked', 'sown', 'harvesting', 'harvested'));

    CREATE TABLE IF NOT EXISTS grow_packs (
      id SERIAL PRIMARY KEY,
      packed_on DATE NOT NULL,
      label TEXT NOT NULL,
      boxes INTEGER NOT NULL CHECK (boxes > 0),
      grams_per_box NUMERIC(8,2) CHECK (grams_per_box > 0),
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS grow_packs_packed_on_idx ON grow_packs(packed_on);

    CREATE TABLE IF NOT EXISTS grow_harvests (
      id SERIAL PRIMARY KEY,
      item_id INTEGER NOT NULL REFERENCES grow_plan_items(id) ON DELETE CASCADE,
      pack_id INTEGER REFERENCES grow_packs(id) ON DELETE CASCADE,
      harvested_on DATE NOT NULL,
      grams NUMERIC(10,2) CHECK (grams > 0),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS grow_harvests_item_idx ON grow_harvests(item_id);
    CREATE INDEX IF NOT EXISTS grow_harvests_pack_idx ON grow_harvests(pack_id);

    INSERT INTO grow_harvests (item_id, harvested_on, grams)
      SELECT i.id, p.market_date, i.yield_grams
      FROM grow_plan_items i JOIN grow_plans p ON p.id = i.plan_id
      WHERE i.yield_grams > 0;
    UPDATE grow_plan_items SET yield_grams = NULL WHERE yield_grams IS NOT NULL;
  `);

  // harvest_date: the day you want to harvest a line. It comes first in the
  // calendar; when it's empty the optimal day (sow date + grow days) is used.
  await client.query(`
    ALTER TABLE grow_plan_items ADD COLUMN IF NOT EXISTS harvest_date DATE;
  `);

  // Starting values for the shop's varieties (10x20" trays). Edit them in
  // admin to match your own setup; existing crops are never overwritten.
  await client.query(`
    INSERT INTO grow_crops (name, grow_days, soak_hours, seed_grams_per_tray) VALUES
      ('White Radish', 8, 0, 25),
      ('China Rose Radish', 8, 0, 25),
      ('Purple Tsango Radish', 9, 0, 25),
      ('Sunflower', 10, 8, 100),
      ('Green Amaranthus', 12, 0, 10),
      ('Red Garnet Amaranthus', 12, 0, 10),
      ('Beetroot', 12, 8, 30),
      ('Broccoli', 9, 0, 15),
      ('Bok Choy', 10, 0, 12),
      ('Basil', 18, 0, 8)
    ON CONFLICT (name) DO NOTHING;
  `);

  await client.query("COMMIT");
  console.log("Database migrations completed successfully!");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("Migration failed:", error);
  process.exitCode = 1;
} finally {
  await client.end();
}
