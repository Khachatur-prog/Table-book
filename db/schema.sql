-- TableBook տվյալների բազայի կառուցվածքը (SQLite), տարբերակ 2՝ շատ ռեստորաններ։
-- Նոր բազան ստեղծվում է այս ֆայլից, իսկ հին բազան թարմացնում է db/database.js-ի միգրացիան։
-- Բոլոր հրամանները «IF NOT EXISTS» են, ուստի գոյություն ունեցող բազայում դրանք ոչինչ չեն ջնջում։

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name    TEXT    NOT NULL,
  last_name     TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  telephone     TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  -- Դերը՝ սովորական օգտատեր (user), ռեստորանի տեր (owner) կամ ադմինիստրատոր (admin)
  role          TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'owner', 'admin')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Ռեստորաններ։ owner_id-ն այն օգտատերն է, ով կառավարում է ռեստորանը (կարող է չլինել)
CREATE TABLE IF NOT EXISTS restaurants (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  description   TEXT    NOT NULL DEFAULT '',
  cuisine       TEXT    NOT NULL DEFAULT '',
  city          TEXT    NOT NULL DEFAULT '',
  district      TEXT    NOT NULL DEFAULT '',
  address       TEXT    NOT NULL DEFAULT '',
  phone         TEXT    NOT NULL DEFAULT '',
  price_level   INTEGER NOT NULL DEFAULT 2 CHECK (price_level BETWEEN 1 AND 3),
  open_time     TEXT    NOT NULL DEFAULT '10:00',   -- ԺԺ:00
  close_time    TEXT    NOT NULL DEFAULT '22:00',   -- ԺԺ:00 (վերջին ամրագրումը՝ մեկ ժամ առաջ)
  features      TEXT    NOT NULL DEFAULT '[]',      -- JSON զանգված՝ ["terrace","wifi",...]
  image_path    TEXT,
  owner_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS restaurants_owner ON restaurants (owner_id);

-- Ռեստորանի սեղանները և դրանց դիրքը սրահի սխեմայում (x, y՝ տոկոսներով)։
-- Սեղանը, որն արդեն ունի ամրագրումներ, չի ջնջվում, այլ արխիվացվում է (archived = 1)
CREATE TABLE IF NOT EXISTS restaurant_tables (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  label         TEXT    NOT NULL,
  seats         INTEGER NOT NULL CHECK (seats BETWEEN 1 AND 20),
  shape         TEXT    NOT NULL DEFAULT 'square' CHECK (shape IN ('round', 'square', 'rect')),
  x             REAL    NOT NULL DEFAULT 50 CHECK (x BETWEEN 0 AND 100),
  y             REAL    NOT NULL DEFAULT 50 CHECK (y BETWEEN 0 AND 100),
  rotation      INTEGER NOT NULL DEFAULT 0 CHECK (rotation IN (0, 90)),
  archived      INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))
);

CREATE UNIQUE INDEX IF NOT EXISTS restaurant_tables_label
  ON restaurant_tables (restaurant_id, label) WHERE archived = 0;

-- Ամրագրումներ։ user_id-ն այն հաշիվն է, որից արված է ամրագրումը։
-- source = 'staff'՝ ամրագրումն ավելացրել է ադմինիստրատորը կամ ռեստորանի տերը (օր.՝ հեռախոսազանգով)
CREATE TABLE IF NOT EXISTS bookings (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  table_id      INTEGER NOT NULL REFERENCES restaurant_tables(id),
  guest_name    TEXT    NOT NULL,
  telephone     TEXT    NOT NULL,
  booking_date  TEXT    NOT NULL,   -- ՏՏՏՏ-ԱԱ-ՕՕ
  booking_time  TEXT    NOT NULL,   -- ԺԺ:ՐՐ
  guests        INTEGER NOT NULL CHECK (guests BETWEEN 1 AND 20),
  status        TEXT    NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'confirmed', 'rejected', 'cancelled')),
  source        TEXT    NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'staff')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Նույն սեղանը նույն օրը և ժամին չի կարող ունենալ երկու ակտիվ (սպասող կամ հաստատված) ամրագրում։
-- Մերժված և չեղարկված ամրագրումները սեղանը չեն զբաղեցնում։
CREATE UNIQUE INDEX IF NOT EXISTS bookings_active_slot
  ON bookings (table_id, booking_date, booking_time)
  WHERE status IN ('pending', 'confirmed');

CREATE INDEX IF NOT EXISTS bookings_user ON bookings (user_id);
CREATE INDEX IF NOT EXISTS bookings_restaurant ON bookings (restaurant_id, booking_date, booking_time);
