'use strict';

// Օգտատիրոջ դերի փոփոխություն հրամանի տողից։
// Օգտագործում․  npm run set-role -- name@example.com admin
//               npm run set-role -- name@example.com owner
//               npm run set-role -- name@example.com user
// Ադմինիստրատոր կարող է նշանակել միայն նա, ով մուտք ունի այս համակարգչին և նախագծի թղթապանակին։

const path = require('node:path');

try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch (err) {
  // .env ֆայլ չկա․ կօգտագործենք լռելյայն բազան
}

const { openDatabase } = require('../db/database');

const ROLE_NAMES = { admin: 'ադմինիստրատոր', owner: 'ռեստորանի տեր', user: 'սովորական օգտատեր' };

const email = String(process.argv[2] || '').trim().toLowerCase();
const role = String(process.argv[3] || '').trim();

if (!email || !ROLE_NAMES[role]) {
  console.error('Օգտագործում․ npm run set-role -- name@example.com admin');
  console.error('             npm run set-role -- name@example.com owner');
  console.error('             npm run set-role -- name@example.com user');
  process.exit(1);
}

const { db } = openDatabase();
const result = db.prepare('UPDATE users SET role = ? WHERE email = ?').run(role, email);

if (result.changes === 0) {
  console.error('Այս էլ. փոստով օգտատեր չկա։ Նախ գրանցվեք կայքում։');
  process.exit(1);
}

console.log(email + '-ն այժմ ' + ROLE_NAMES[role] + ' է։');
db.close();
