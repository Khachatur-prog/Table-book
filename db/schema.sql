-- TableBook տվյալների բազայի կառուցվածքը (SQLite)
-- Սերվերը այս ֆայլից ստեղծում է data/tablebook.db-ն առաջին գործարկման ժամանակ։
-- Բոլոր հրամանները «IF NOT EXISTS» են, ուստի գոյություն ունեցող բազայում դրանք ոչինչ չեն ջնջում։
-- Հին բազային role սյունակը ավելացնում է db/database.js-ի միգրացիան։

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name    TEXT    NOT NULL,
  last_name     TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  telephone     TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  -- Դերը՝ սովորական օգտատեր (user) կամ ադմինիստրատոր (admin)
  role          TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Ամրագրումներ։ Ամեն ամրագրում պատկանում է մեկ օգտատիրոջ (user_id)
CREATE TABLE IF NOT EXISTS bookings (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guest_name    TEXT    NOT NULL,
  telephone     TEXT    NOT NULL,
  booking_date  TEXT    NOT NULL,   -- ՏՏՏՏ-ԱԱ-ՕՕ
  booking_time  TEXT    NOT NULL,   -- ԺԺ:ՐՐ
  guests        INTEGER NOT NULL CHECK (guests BETWEEN 1 AND 8),
  table_number  INTEGER NOT NULL CHECK (table_number BETWEEN 1 AND 10),
  status        TEXT    NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'confirmed', 'rejected', 'cancelled')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Նույն սեղանը նույն օրը և ժամին չի կարող ունենալ երկու ակտիվ (սպասող կամ հաստատված) ամրագրում։
-- Մերժված և չեղարկված ամրագրումները սեղանը չեն զբաղեցնում։
CREATE UNIQUE INDEX IF NOT EXISTS bookings_active_slot
  ON bookings (table_number, booking_date, booking_time)
  WHERE status IN ('pending', 'confirmed');

CREATE INDEX IF NOT EXISTS bookings_user ON bookings (user_id);
CREATE INDEX IF NOT EXISTS bookings_date ON bookings (booking_date, booking_time);
