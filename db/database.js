'use strict';

// Տվյալների բազայի բացում և կառուցվածքի թարմացում (միգրացիա)՝ առանց հին տվյալները կորցնելու։
// Օգտագործում են server.js-ը, scripts/set-role.js-ը և scripts/seed.js-ը։

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT_DIR = path.join(__dirname, '..');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

// Բազայի կառուցվածքի տարբերակը (պահվում է PRAGMA user_version-ում)
// 0/1՝ մեկ սրճարան 10 սեղանով, 2՝ շատ ռեստորաններ, սրահի սխեմա և «owner» դեր
const SCHEMA_VERSION = 2;

// Հին տարբերակի 10 սեղանները (համար → տարողություն), որոնք դառնում են «TableBook Café»-ի սեղաններ
const LEGACY_TABLE_SEATS = { 1: 2, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 4, 8: 6, 9: 6, 10: 8 };

// Բազայի ֆայլը՝ data/tablebook.db (կամ .env-ի DB_PATH-ը, եթե այն նշված է)
function getDatabasePath() {
  const fromEnv = process.env.DB_PATH;
  return fromEnv ? path.resolve(ROOT_DIR, fromEnv) : path.join(ROOT_DIR, 'data', 'tablebook.db');
}

function tableExists(db, name) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
}

function columnExists(db, table, column) {
  return Boolean(db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(table, column));
}

// Ժամանակի դրոշմ՝ պահուստային պատճենի անվան համար (օր.՝ 20261220-153005)
function timestamp() {
  const d = new Date();
  const pad = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' +
    pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}

// Հին սեղանի ձևը՝ ըստ տեղերի քանակի
function shapeForSeats(seats) {
  if (seats <= 2) return 'round';
  if (seats <= 4) return 'square';
  return 'rect';
}

// Հին բազայի թարմացում 2-րդ տարբերակի։ Կանչվում է բաց transaction-ի ներսում, foreign_keys-ը անջատված է
function migrateToV2(db) {
  // 1) users աղյուսակը վերակառուցում ենք, որ role-ը ընդունի նաև 'owner' (SQLite-ում CHECK-ը ALTER-ով չի փոխվում)
  const hasRole = columnExists(db, 'users', 'role');
  db.exec(`
    CREATE TABLE users_v2 (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name    TEXT    NOT NULL,
      last_name     TEXT    NOT NULL,
      email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
      telephone     TEXT    NOT NULL,
      password_hash TEXT    NOT NULL,
      role          TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'owner', 'admin')),
      created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    )`);
  db.exec(
    'INSERT INTO users_v2 (id, first_name, last_name, email, telephone, password_hash, role, created_at) ' +
    'SELECT id, first_name, last_name, email, telephone, password_hash, ' +
    (hasRole ? 'role' : "'user'") + ', created_at FROM users'
  );
  db.exec('DROP TABLE users');
  db.exec('ALTER TABLE users_v2 RENAME TO users');

  // 2) Հին bookings աղյուսակը մի կողմ ենք դնում (նրա ինդեքսների անունները պետք են նոր աղյուսակին)
  const hadBookings = tableExists(db, 'bookings');
  if (hadBookings) {
    db.exec('DROP INDEX IF EXISTS bookings_active_slot');
    db.exec('DROP INDEX IF EXISTS bookings_user');
    db.exec('DROP INDEX IF EXISTS bookings_date');
    db.exec('ALTER TABLE bookings RENAME TO bookings_v1');
  }

  // 3) Նոր աղյուսակները (restaurants, restaurant_tables, bookings)
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));

  // 4) Հին սրճարանը դառնում է առաջին ռեստորանը, իսկ նրա ամրագրումները տեղափոխվում են
  if (hadBookings) {
    const result = db.prepare(
      'INSERT INTO restaurants (name, description, cuisine, city, district, address, price_level, open_time, close_time, features) ' +
      "VALUES (?, ?, ?, ?, '', '', 2, '10:00', '22:00', '[\"wifi\"]')"
    ).run('TableBook Café', 'Հարմարավետ սրճարան՝ համեղ սուրճով և թարմ թխվածքով։', 'Սրճարան', 'Երևան');
    const restaurantId = Number(result.lastInsertRowid);

    const insertTable = db.prepare(
      'INSERT INTO restaurant_tables (restaurant_id, label, seats, shape, x, y) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const tableIds = {};
    Object.keys(LEGACY_TABLE_SEATS).forEach(function (key) {
      const number = Number(key);
      const seats = LEGACY_TABLE_SEATS[number];
      // 5 սյունակ × 2 շարք
      const x = 12 + ((number - 1) % 5) * 19;
      const y = number <= 5 ? 30 : 70;
      const row = insertTable.run(restaurantId, String(number), seats, shapeForSeats(seats), x, y);
      tableIds[number] = Number(row.lastInsertRowid);
    });

    const oldRows = db.prepare('SELECT * FROM bookings_v1 ORDER BY id').all();
    const insertBooking = db.prepare(
      'INSERT INTO bookings (id, user_id, restaurant_id, table_id, guest_name, telephone, booking_date, booking_time, ' +
      "guests, status, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', ?, ?)"
    );
    oldRows.forEach(function (b) {
      insertBooking.run(b.id, b.user_id, restaurantId, tableIds[b.table_number], b.guest_name, b.telephone,
        b.booking_date, b.booking_time, b.guests, b.status, b.created_at, b.updated_at);
    });
    db.exec('DROP TABLE bookings_v1');
  }
}

// Բացում է բազան և անհրաժեշտության դեպքում թարմացնում կառուցվածքը։
// Վերադարձնում է { db, created, backupPath }
function openDatabase() {
  const dbPath = getDatabasePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 5000'); // եթե բազան զբաղված է (օր.՝ set-role սկրիպտով), սպասում ենք

  // Հայերեն տառերի փոքրատառացում՝ անվամբ որոնման համար (SQLite-ի lower()-ը միայն լատինատառ է)
  db.function('hy_lower', { deterministic: true }, function (value) {
    return typeof value === 'string' ? value.toLocaleLowerCase('hy') : value;
  });

  const hasUsers = tableExists(db, 'users');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  const needsMigration = hasUsers && version < SCHEMA_VERSION;

  // Մինչև հին բազան փոխելը պահում ենք դրա ամբողջական պատճենը
  let backupPath = null;
  if (needsMigration) {
    backupPath = path.join(path.dirname(dbPath), 'tablebook.backup-' + timestamp() + '.db');
    db.prepare('VACUUM INTO ?').run(backupPath);
  }

  // Աղյուսակների վերակառուցման ժամանակ foreign key-երը պետք է անջատված լինեն (դա հնարավոր է միայն transaction-ից դուրս)
  db.exec('PRAGMA foreign_keys = OFF');

  // Բոլոր փոփոխությունները մեկ գործարքով (transaction)․ սխալի դեպքում ոչինչ չի փոխվում
  db.exec('BEGIN IMMEDIATE');
  try {
    if (needsMigration) {
      migrateToV2(db);
      const broken = db.prepare('PRAGMA foreign_key_check').all();
      if (broken.length > 0) throw new Error('Միգրացիայից հետո foreign key-երի սխալ կա');
    } else {
      db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
    }
    db.exec('PRAGMA user_version = ' + SCHEMA_VERSION);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  db.exec('PRAGMA foreign_keys = ON');
  return { db: db, created: !hasUsers, backupPath: backupPath };
}

module.exports = { openDatabase, getDatabasePath };
