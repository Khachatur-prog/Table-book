'use strict';

// Տվյալների բազայի բացում և կառուցվածքի թարմացում (միգրացիա)՝ առանց հին տվյալները կորցնելու։
// Օգտագործում են և՛ server.js-ը, և՛ scripts/set-role.js-ը։

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT_DIR = path.join(__dirname, '..');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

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

// Բացում է բազան և անհրաժեշտության դեպքում թարմացնում կառուցվածքը։
// Վերադարձնում է { db, created, backupPath }
function openDatabase() {
  const dbPath = getDatabasePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000'); // եթե բազան զբաղված է (օր.՝ set-role սկրիպտով), սպասում ենք

  // Հայերեն տառերի փոքրատառացում՝ անվամբ որոնման համար (SQLite-ի lower()-ը միայն լատինատառ է)
  db.function('hy_lower', { deterministic: true }, function (value) {
    return typeof value === 'string' ? value.toLocaleLowerCase('hy') : value;
  });

  const hasUsers = tableExists(db, 'users');
  const needsRole = hasUsers && !columnExists(db, 'users', 'role');
  const needsBookings = hasUsers && !tableExists(db, 'bookings');

  // Մինչև հին բազան փոխելը պահում ենք դրա ամբողջական պատճենը
  let backupPath = null;
  if (needsRole || needsBookings) {
    backupPath = path.join(path.dirname(dbPath), 'tablebook.backup-' + timestamp() + '.db');
    db.prepare('VACUUM INTO ?').run(backupPath);
  }

  // Բոլոր փոփոխությունները մեկ գործարքով (transaction)․ սխալի դեպքում ոչինչ չի փոխվում
  db.exec('BEGIN IMMEDIATE');
  try {
    if (needsRole) {
      // Բոլոր հին օգտատերերը դառնում են սովորական օգտատերեր (user)
      db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'))");
    }
    db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { db: db, created: !hasUsers, backupPath: backupPath };
}

module.exports = { openDatabase, getDatabasePath };
