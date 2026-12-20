'use strict';

// TableBook սերվեր՝ էջեր, գրանցում, մուտք, պրոֆիլ, դուրս գալ,
// ամրագրումներ և դերեր (ադմինիստրատոր / օգտատեր) (Express + SQLite)

const path = require('node:path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { openDatabase } = require('./db/database');

// Կարդում ենք .env ֆայլը, եթե այն կա (Node.js-ի ներկառուցված հնարավորություն)
try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch (err) {
  // .env ֆայլ չկա․ կօգտագործենք միջավայրի փոփոխականները
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || 'localhost';
const SESSION_SECRET = process.env.SESSION_SECRET;
const COOKIE_SECURE = process.env.NODE_ENV === 'production';
const SESSION_COOKIE = 'tablebook.sid';
const BCRYPT_ROUNDS = 12;

if (!SESSION_SECRET || SESSION_SECRET.length < 32) {
  console.error('SESSION_SECRET-ը բացակայում է կամ 32 նիշից կարճ է։ ' +
    'Պատճենեք .env.example-ը .env անունով և գրեք երկար պատահական արժեք։');
  process.exit(1);
}

const PUBLIC_DIR = path.join(__dirname, 'public');

// ================= Տվյալների բազա =================

// Բացում ենք բազան․ նոր բազան ստեղծվում է db/schema.sql-ից, իսկ հինը թարմացվում է՝ առանց տվյալները կորցնելու
const { db, created, backupPath } = openDatabase();
if (created) {
  console.log('Ստեղծվեց տվյալների բազան db/schema.sql-ից');
}
if (backupPath) {
  console.log('Բազան թարմացվեց (դերեր և ամրագրումներ)։ Հին տարբերակի պատճենը՝ ' +
    path.relative(__dirname, backupPath));
}

// Բոլոր հարցումները պարամետրացված են (?)․ օգտատիրոջ տվյալները երբեք չեն միացվում SQL տեքստին
const sql = {
  emailExists: db.prepare('SELECT 1 FROM users WHERE email = ?'),
  findForLogin: db.prepare('SELECT id, password_hash FROM users WHERE email = ?'),
  findProfile: db.prepare('SELECT id, first_name, last_name, email, telephone, role FROM users WHERE id = ?'),
  insertUser: db.prepare(
    'INSERT INTO users (first_name, last_name, email, telephone, password_hash) VALUES (?, ?, ?, ?, ?)'
  ),

  // Ամրագրումներ
  busyTables: db.prepare(
    "SELECT table_number FROM bookings WHERE booking_date = ? AND booking_time = ? " +
    "AND status IN ('pending', 'confirmed') AND id <> ?"
  ),
  findBooking: db.prepare('SELECT * FROM bookings WHERE id = ?'),
  insertBooking: db.prepare(
    'INSERT INTO bookings (user_id, guest_name, telephone, booking_date, booking_time, guests, table_number) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?)'
  ),
  updateBooking: db.prepare(
    'UPDATE bookings SET guest_name = ?, telephone = ?, booking_date = ?, booking_time = ?, guests = ?, ' +
    "table_number = ?, status = ?, updated_at = datetime('now') WHERE id = ?"
  ),
  setBookingStatus: db.prepare("UPDATE bookings SET status = ?, updated_at = datetime('now') WHERE id = ?"),
  deleteBooking: db.prepare('DELETE FROM bookings WHERE id = ?'),
  latestOwnBooking: db.prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY id DESC LIMIT 1'),
  countAll: db.prepare('SELECT status, COUNT(*) AS total FROM bookings GROUP BY status'),
  countOwn: db.prepare('SELECT status, COUNT(*) AS total FROM bookings WHERE user_id = ? GROUP BY status')
};

// ================= Ստուգումներ =================

const MESSAGES = {
  firstName: 'Գրեք ձեր անունը',
  lastName: 'Գրեք ձեր ազգանունը',
  email: 'Գրեք ճիշտ էլ. փոստ',
  telephone: 'Գրեք ճիշտ հեռախոսահամար',
  password: 'Գաղտնաբառը պետք է ունենա առնվազն 8 նիշ',
  emailTaken: 'Այս էլ. փոստով հաշիվ արդեն կա',
  loginFailed: 'Էլ. փոստը կամ գաղտնաբառը սխալ է',
  badRequest: 'Սխալ հարցում։',
  serverError: 'Սերվերի սխալ, փորձեք մի փոքր ուշ։'
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[0-9+ -]+$/; // թույլատրվում են միայն թվանշաններ, +, բացատ և գծիկ

// Վերադարձնում է արժեքը, եթե այն տեքստ է, հակառակ դեպքում՝ դատարկ տող
function asText(value) {
  return typeof value === 'string' ? value : '';
}

function isValidEmail(email) {
  return email.length <= 254 && EMAIL_RE.test(email);
}

function isValidPhone(phone) {
  if (!PHONE_RE.test(phone)) return false;
  const digits = phone.replace(/\D/g, '').length;
  return digits >= 8 && digits <= 15;
}

// Ստուգում է գրանցման տվյալները և վերադարձնում սխալները՝ ըստ դաշտերի
function validateRegistration(data) {
  const errors = {};
  if (!data.firstName) errors.first_name = MESSAGES.firstName;
  if (!data.lastName) errors.last_name = MESSAGES.lastName;
  if (!isValidEmail(data.email)) errors.email = MESSAGES.email;
  if (!isValidPhone(data.telephone)) errors.telephone = MESSAGES.telephone;
  if (data.password.length < 8) errors.password = MESSAGES.password;
  return errors;
}

// ================= Ամրագրումների կանոններ =================

// Սրճարանի 10 սեղանները՝ համարը → տարողություն (նույնն է, ինչ գլխավոր էջում)
const TABLE_SEATS = { 1: 2, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 4, 8: 6, 9: 6, 10: 8 };

// Աշխատանքային ժամերը
const TIMES = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00',
  '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'];

const STATUSES = ['pending', 'confirmed', 'rejected', 'cancelled'];
const ACTIVE_STATUSES = ['pending', 'confirmed']; // միայն սրանք են զբաղեցնում սեղանը

const BOOKING_MESSAGES = {
  loginRequired: 'Ամրագրելու համար նախ մուտք գործեք։',
  name: 'Գրեք ձեր անունը։',
  phone: 'Գրեք ճիշտ հեռախոսահամար (օրինակ՝ +374 91 123456)։',
  date: 'Ընտրեք օրը։',
  pastDate: 'Չի կարելի ամրագրել անցած օրվա համար։',
  time: 'Ընտրեք ժամը։',
  pastTime: 'Այս ժամն արդեն անցել է, ընտրեք ավելի ուշ ժամ։',
  guests: 'Հյուրերի քանակը պետք է լինի 1-ից 8։',
  table: 'Ընտրեք ազատ սեղան։',
  tooSmall: 'Այս սեղանը փոքր է ձեր խմբի համար։',
  busy: 'Այս սեղանն արդեն ամրագրված է այդ օրը և ժամին։ Ընտրեք այլ սեղան։',
  confirmBusy: 'Չի կարելի հաստատել. սեղանն այդ ժամին արդեն ամրագրված է ուրիշի կողմից։',
  notFound: 'Ամրագրումը չի գտնվել։',
  forbidden: 'Դուք իրավունք չունեք այս գործողության համար։',
  notEditable: 'Այս ամրագրումն այլևս հնարավոր չէ փոխել։',
  notCancellable: 'Այս ամրագրումն այլևս հնարավոր չէ չեղարկել։',
  cancelledStatus: 'Չեղարկված ամրագրման կարգավիճակը հնարավոր չէ փոխել։',
  badFilter: 'Ֆիլտրի սխալ արժեք։'
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BOOKING_PHONE_RE = /^[+0-9\s()-]+$/;

// Ամսաթիվը և ժամը սերվերի տեղական ժամով (սրճարանի ժամով)
function pad2(n) {
  return String(n).padStart(2, '0');
}

function todayString() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function nowTimeString() {
  const d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

// Ստուգում է, որ «ՏՏՏՏ-ԱԱ-ՕՕ»-ն իրական օր է (օր.՝ 2026-02-31-ը սխալ է)
function isValidDate(value) {
  if (!DATE_RE.test(value)) return false;
  const parts = value.split('-').map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.getUTCFullYear() === parts[0] && d.getUTCMonth() === parts[1] - 1 && d.getUTCDate() === parts[2];
}

// Արդյոք օրը և ժամն արդեն անցել են
function isPast(date, time) {
  const today = todayString();
  return date < today || (date === today && time <= nowTimeString());
}

// Ստուգում է ամրագրման տվյալները։ Վերադարձնում է { error } կամ { value }
function validateBooking(body, allowPast) {
  const value = {
    name: asText(body.name).trim(),
    phone: asText(body.phone).trim(),
    date: asText(body.date),
    time: asText(body.time),
    guests: body.guests,
    table: body.table
  };
  const phoneDigits = value.phone.replace(/\D/g, '').length;

  if (value.name.length < 2 || value.name.length > 50) return { error: BOOKING_MESSAGES.name };
  if (!BOOKING_PHONE_RE.test(value.phone) || phoneDigits < 8 || phoneDigits > 15) {
    return { error: BOOKING_MESSAGES.phone };
  }
  if (!isValidDate(value.date)) return { error: BOOKING_MESSAGES.date };
  if (!allowPast && value.date < todayString()) return { error: BOOKING_MESSAGES.pastDate };
  if (!TIMES.includes(value.time)) return { error: BOOKING_MESSAGES.time };
  if (!allowPast && isPast(value.date, value.time)) return { error: BOOKING_MESSAGES.pastTime };
  if (!Number.isInteger(value.guests) || value.guests < 1 || value.guests > 8) {
    return { error: BOOKING_MESSAGES.guests };
  }
  if (!Number.isInteger(value.table) || !TABLE_SEATS[value.table]) return { error: BOOKING_MESSAGES.table };
  if (value.guests > TABLE_SEATS[value.table]) return { error: BOOKING_MESSAGES.tooSmall };
  return { value: value };
}

// ================= Իրավունքներ =================

function isAdmin(user) {
  return Boolean(user) && user.role === 'admin';
}

// Ադմինիստրատորը կառավարում է բոլոր ամրագրումները, օգտատերը՝ միայն իրենները
function canManage(user, booking) {
  return isAdmin(user) || booking.user_id === user.id;
}

// Փոխել կամ չեղարկել կարելի է միայն ակտիվ ամրագրումը։
// Սովորական օգտատերը չի կարող փոխել արդեն անցած ամրագրումը, ադմինիստրատորը՝ կարող է։
function canModify(user, booking) {
  if (!ACTIVE_STATUSES.includes(booking.status)) return false;
  return isAdmin(user) || !isPast(booking.booking_date, booking.booking_time);
}

function isUniqueError(err) {
  return /UNIQUE constraint failed/.test(err && err.message);
}

// Բազայի տողը դարձնում ենք էջի համար հարմար օբյեկտ (առանց ավելորդ տվյալների)
function toClientBooking(row, user) {
  const result = {
    id: row.id,
    name: row.guest_name,
    phone: row.telephone,
    date: row.booking_date,
    time: row.booking_time,
    guests: row.guests,
    table: row.table_number,
    status: row.status,
    mine: row.user_id === user.id,
    canEdit: canModify(user, row),
    canCancel: canModify(user, row)
  };
  // Ադմինիստրատորը տեսնում է նաև, թե որ հաշվից է արված ամրագրումը
  if (isAdmin(user) && row.owner_email) result.ownerEmail = row.owner_email;
  return result;
}

// Կարգավիճակների քանակը՝ { pending: 2, confirmed: 1, ... }
function toCounts(rows) {
  const counts = { total: 0 };
  STATUSES.forEach(function (status) { counts[status] = 0; });
  rows.forEach(function (row) {
    counts[row.status] = row.total;
    counts.total += row.total;
  });
  return counts;
}

// ================= Սեսիա =================

// Նոր սեսիա ենք սկսում (regenerate), որ մուտքից առաջ եղած սեսիայի նույնացուցիչը չօգտագործվի
function startSession(req, userId) {
  return new Promise(function (resolve, reject) {
    req.session.regenerate(function (err) {
      if (err) return reject(err);
      req.session.userId = userId;
      req.session.save(function (saveErr) {
        return saveErr ? reject(saveErr) : resolve();
      });
    });
  });
}

// Վերադարձնում է մուտք գործած օգտատիրոջ տվյալները բազայից (առանց գաղտնաբառի հեշի) կամ null։
// Դերը ամեն հարցման ժամանակ կարդում ենք բազայից, ուստի դերի փոփոխությունը գործում է անմիջապես
function currentUser(req) {
  const userId = req.session && req.session.userId;
  if (!userId) return null;
  return sql.findProfile.get(userId) || null;
}

// Թույլ է տալիս շարունակել միայն մուտք գործած օգտատիրոջը
function requireUser(req, res, next) {
  req.user = currentUser(req);
  if (!req.user) {
    return res.status(401).json({ errors: { form: BOOKING_MESSAGES.loginRequired } });
  }
  next();
}

// Թույլ է տալիս շարունակել միայն ադմինիստրատորին (requireUser-ից հետո)
function requireAdmin(req, res, next) {
  if (!isAdmin(req.user)) {
    return res.status(403).json({ errors: { form: BOOKING_MESSAGES.forbidden } });
  }
  next();
}

// Գտնում է URL-ի :id ամրագրումը և ստուգում, որ օգտատերը կարող է այն կառավարել
function loadOwnBooking(req, res, next) {
  const id = Number(req.params.id);
  const booking = Number.isInteger(id) && id > 0 ? sql.findBooking.get(id) : null;
  if (!booking) {
    return res.status(404).json({ errors: { form: BOOKING_MESSAGES.notFound } });
  }
  if (!canManage(req.user, booking)) {
    return res.status(403).json({ errors: { form: BOOKING_MESSAGES.forbidden } });
  }
  req.booking = booking;
  next();
}

// Փոփոխող հարցումները (POST, PATCH, DELETE) ընդունում ենք միայն JSON տեսքով։
// Այդպես այլ կայքի սովորական ձևը չի կարող մեր անունից ամրագրում փոխել կամ չեղարկել
function requireJson(req, res, next) {
  if (req.method !== 'GET' && !req.is('application/json')) {
    return res.status(415).json({ errors: { form: MESSAGES.badRequest } });
  }
  next();
}

// Սխալ էլ. փոստով մուտքի ժամանակ էլ ենք bcrypt ստուգում անում, որ պատասխանի ժամանակից
// հնարավոր չլինի կռահել՝ այդպիսի հաշիվ կա, թե ոչ
const DUMMY_HASH = bcrypt.hashSync('tablebook-timing-placeholder', BCRYPT_ROUNDS);

// ================= Սերվեր =================

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use(session({
  name: SESSION_COOKIE,
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,   // JavaScript-ը չի կարող կարդալ cookie-ն
    sameSite: 'lax',  // այլ կայքերից ուղարկված POST հարցումները cookie չեն ստանում
    secure: COOKIE_SECURE,
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 օր
  }
}));

// Գրանցում
app.post('/api/register', async function (req, res) {
  const body = req.body || {};
  const data = {
    firstName: asText(body.first_name).trim(),
    lastName: asText(body.last_name).trim(),
    email: asText(body.email).trim().toLowerCase(),
    telephone: asText(body.telephone).trim(),
    password: asText(body.password)
  };

  const errors = validateRegistration(data);
  if (!errors.email && sql.emailExists.get(data.email)) {
    errors.email = MESSAGES.emailTaken;
  }
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ errors: errors });
  }

  // Գաղտնաբառը պահում ենք միայն հեշի տեսքով
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

  let result;
  try {
    result = sql.insertUser.run(data.firstName, data.lastName, data.email, data.telephone, passwordHash);
  } catch (err) {
    // Եթե նույն պահին ուրիշը գրանցվել է նույն էլ. փոստով
    if (/UNIQUE constraint failed/.test(err.message)) {
      return res.status(400).json({ errors: { email: MESSAGES.emailTaken } });
    }
    throw err;
  }

  // Գրանցումից հետո օգտատերը ավտոմատ մուտք է գործում
  await startSession(req, Number(result.lastInsertRowid));
  res.status(201).json({ ok: true });
});

// Մուտք
app.post('/api/login', async function (req, res) {
  const body = req.body || {};
  const email = asText(body.email).trim().toLowerCase();
  const password = asText(body.password);

  if (!isValidEmail(email)) {
    return res.status(400).json({ errors: { email: MESSAGES.email } });
  }

  const user = sql.findForLogin.get(email);
  const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

  // Նույն սխալը՝ անկախ նրանից՝ էլ. փոստն է սխալ, թե գաղտնաբառը
  if (!user || !passwordOk) {
    return res.status(401).json({ errors: { form: MESSAGES.loginFailed } });
  }

  await startSession(req, user.id);
  res.json({ ok: true });
});

// Ընթացիկ օգտատերը․ պատասխանը երբեք չի պարունակում գաղտնաբառ կամ հեշ
app.get('/api/me', function (req, res) {
  res.set('Cache-Control', 'no-store');
  const user = currentUser(req);
  if (!user) {
    return res.json({ loggedIn: false });
  }
  res.json({
    loggedIn: true,
    user: {
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,
      telephone: user.telephone,
      role: user.role
    }
  });
});

// Դուրս գալ․ ավարտում ենք սեսիան և ջնջում cookie-ն
app.post('/api/logout', function (req, res, next) {
  req.session.destroy(function (err) {
    if (err) return next(err);
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: COOKIE_SECURE, path: '/' });
    res.json({ ok: true });
  });
});

// ================= Ամրագրումների API =================

app.use('/api/bookings', requireJson);

// Զբաղված սեղանները տվյալ օրը և ժամին։ Անձնական տվյալներ չի վերադարձնում, ուստի հասանելի է բոլորին։
// except-ով կարելի է բաց թողնել այն ամրագրումը, որը հենց հիմա փոխվում է
app.get('/api/availability', function (req, res) {
  res.set('Cache-Control', 'no-store');
  const date = asText(req.query.date);
  const time = asText(req.query.time);
  if (!isValidDate(date) || !TIMES.includes(time)) {
    return res.status(400).json({ errors: { form: MESSAGES.badRequest } });
  }

  // except-ը հաշվի ենք առնում միայն, եթե օգտատերը իրավունք ունի այդ ամրագրման վրա
  let exceptId = 0;
  const user = currentUser(req);
  const exceptBooking = user && Number(req.query.except) > 0 ? sql.findBooking.get(Number(req.query.except)) : null;
  if (exceptBooking && canManage(user, exceptBooking)) exceptId = exceptBooking.id;

  const busy = sql.busyTables.all(date, time, exceptId).map(function (row) { return row.table_number; });
  res.json({ busy: busy });
});

// Ամրագրումների ցուցակ՝ որոնմամբ և ֆիլտրերով։
// scope=mine՝ միայն իմ ամրագրումները, scope=all՝ բոլորը (միայն ադմինիստրատորի համար)
app.get('/api/bookings', requireUser, function (req, res) {
  res.set('Cache-Control', 'no-store');
  const scope = req.query.scope === 'all' ? 'all' : 'mine';
  if (scope === 'all' && !isAdmin(req.user)) {
    return res.status(403).json({ errors: { form: BOOKING_MESSAGES.forbidden } });
  }

  const search = asText(req.query.q).trim();
  const date = asText(req.query.date);
  const status = asText(req.query.status);
  if (search.length > 50 || (date && !isValidDate(date)) || (status && !STATUSES.includes(status))) {
    return res.status(400).json({ errors: { form: BOOKING_MESSAGES.badFilter } });
  }

  // Պայմանները հաստատուն տեքստեր են, իսկ օգտատիրոջ արժեքները գնում են միայն ? պարամետրերով
  const where = [];
  const params = [];
  if (scope === 'mine') {
    where.push('b.user_id = ?');
    params.push(req.user.id);
  }
  if (search) {
    where.push('instr(hy_lower(b.guest_name), ?) > 0');
    params.push(search.toLocaleLowerCase('hy'));
  }
  if (date) {
    where.push('b.booking_date = ?');
    params.push(date);
  }
  if (status) {
    where.push('b.status = ?');
    params.push(status);
  }

  // Սրճարանի վահանակում՝ ըստ ամսաթվի աճման, իսկ «Իմ ամրագրումներ»-ում՝ նորերը վերևում
  const order = scope === 'all'
    ? 'b.booking_date ASC, b.booking_time ASC, b.table_number ASC'
    : 'b.booking_date DESC, b.booking_time DESC, b.id DESC';

  const query =
    'SELECT b.*, u.email AS owner_email FROM bookings b JOIN users u ON u.id = b.user_id' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') +
    ' ORDER BY ' + order;

  const rows = db.prepare(query).all(...params);
  const countRows = scope === 'all' ? sql.countAll.all() : sql.countOwn.all(req.user.id);
  const latest = scope === 'mine' ? sql.latestOwnBooking.get(req.user.id) : null;

  res.json({
    bookings: rows.map(function (row) { return toClientBooking(row, req.user); }),
    counts: toCounts(countRows),
    latest: latest ? toClientBooking(latest, req.user) : null
  });
});

// Նոր ամրագրում (միայն մուտք գործած օգտատիրոջ համար)
app.post('/api/bookings', requireUser, function (req, res) {
  const check = validateBooking(req.body || {}, false);
  if (check.error) return res.status(400).json({ errors: { form: check.error } });
  const b = check.value;

  let result;
  try {
    result = sql.insertBooking.run(req.user.id, b.name, b.phone, b.date, b.time, b.guests, b.table);
  } catch (err) {
    // Բազայի եզակի ինդեքսը թույլ չի տալիս նույն սեղանի կրկնակի ամրագրում
    if (isUniqueError(err)) return res.status(409).json({ errors: { form: BOOKING_MESSAGES.busy } });
    throw err;
  }

  const booking = sql.findBooking.get(Number(result.lastInsertRowid));
  res.status(201).json({ booking: toClientBooking(booking, req.user) });
});

// Ամրագրման փոփոխություն (իր ամրագրումը՝ օգտատիրոջ համար, ցանկացածը՝ ադմինիստրատորի համար)
app.patch('/api/bookings/:id', requireUser, loadOwnBooking, function (req, res) {
  const booking = req.booking;
  if (!canModify(req.user, booking)) {
    return res.status(409).json({ errors: { form: BOOKING_MESSAGES.notEditable } });
  }

  const admin = isAdmin(req.user);
  const check = validateBooking(req.body || {}, admin);
  if (check.error) return res.status(400).json({ errors: { form: check.error } });
  const b = check.value;

  // Օգտատիրոջ փոփոխած ամրագրումը նորից սպասում է սրճարանի հաստատմանը
  const newStatus = admin ? booking.status : 'pending';

  try {
    sql.updateBooking.run(b.name, b.phone, b.date, b.time, b.guests, b.table, newStatus, booking.id);
  } catch (err) {
    if (isUniqueError(err)) return res.status(409).json({ errors: { form: BOOKING_MESSAGES.busy } });
    throw err;
  }

  res.json({ booking: toClientBooking(sql.findBooking.get(booking.id), req.user) });
});

// Ամրագրման չեղարկում։ Ամրագրումը չի ջնջվում, այլ ստանում է «Չեղարկված» կարգավիճակը
app.post('/api/bookings/:id/cancel', requireUser, loadOwnBooking, function (req, res) {
  if (!canModify(req.user, req.booking)) {
    return res.status(409).json({ errors: { form: BOOKING_MESSAGES.notCancellable } });
  }
  sql.setBookingStatus.run('cancelled', req.booking.id);
  res.json({ booking: toClientBooking(sql.findBooking.get(req.booking.id), req.user) });
});

// Հաստատել կամ մերժել (միայն ադմինիստրատոր)
app.post('/api/bookings/:id/status', requireUser, requireAdmin, loadOwnBooking, function (req, res) {
  const status = asText((req.body || {}).status);
  if (status !== 'confirmed' && status !== 'rejected') {
    return res.status(400).json({ errors: { form: MESSAGES.badRequest } });
  }
  if (req.booking.status === 'cancelled') {
    return res.status(409).json({ errors: { form: BOOKING_MESSAGES.cancelledStatus } });
  }

  try {
    sql.setBookingStatus.run(status, req.booking.id);
  } catch (err) {
    // Մերժվածը նորից հաստատելիս սեղանը կարող է արդեն զբաղված լինել ուրիշի կողմից
    if (isUniqueError(err)) return res.status(409).json({ errors: { form: BOOKING_MESSAGES.confirmBusy } });
    throw err;
  }
  res.json({ booking: toClientBooking(sql.findBooking.get(req.booking.id), req.user) });
});

// Ամրագրման ջնջում (միայն ադմինիստրատոր)
app.delete('/api/bookings/:id', requireUser, requireAdmin, loadOwnBooking, function (req, res) {
  sql.deleteBooking.run(req.booking.id);
  res.json({ ok: true });
});

// Անհայտ API հասցե
app.use('/api', function (req, res) {
  res.status(404).json({ errors: { form: MESSAGES.badRequest } });
});

// Էջեր
function sendPage(file) {
  return function (req, res) {
    res.sendFile(path.join(PUBLIC_DIR, file));
  };
}

app.get('/login', sendPage('login.html'));
app.get('/register', sendPage('register.html'));

// Պրոֆիլը բացվում է միայն մուտք գործած օգտատիրոջ համար, մյուսները տեղափոխվում են «Մուտք» էջ
app.get(['/profile', '/profile.html'], function (req, res) {
  res.set('Cache-Control', 'no-store');
  if (!currentUser(req)) return res.redirect('/login');
  if (req.path === '/profile.html') return res.redirect('/profile');
  res.sendFile(path.join(PUBLIC_DIR, 'profile.html'));
});

// Մնացած ֆայլերը (գլխավոր էջը, ոճերը) public/ թղթապանակից
app.use(express.static(PUBLIC_DIR));

// Սխալների մշակում․ console-ում գրում ենք միայն սխալի տեսակը, ոչ թե հարցման տվյալները
app.use(function (err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status >= 400 && status < 500) {
    return res.status(status).json({ errors: { form: MESSAGES.badRequest } });
  }
  console.error('Սերվերի սխալ․', err.name || 'Error', err.code || '');
  res.status(500).json({ errors: { form: MESSAGES.serverError } });
});

app.listen(PORT, HOST, function () {
  console.log('TableBook-ը աշխատում է՝ http://localhost:' + PORT);
});
