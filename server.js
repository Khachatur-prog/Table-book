'use strict';

// TableBook սերվեր՝ էջեր, գրանցում, մուտք, պրոֆիլ և դուրս գալ (Express + SQLite)

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');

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
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'tablebook.db');
const SCHEMA_PATH = path.join(__dirname, 'db', 'schema.sql');

// ================= Տվյալների բազա =================

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);

// Եթե users աղյուսակը դեռ չկա (բազան նոր է), ստեղծում ենք այն db/schema.sql-ից
const hasUsersTable = db
  .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'")
  .get();
if (!hasUsersTable) {
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  console.log('Ստեղծվեց data/tablebook.db բազան db/schema.sql-ից');
}

// Բոլոր հարցումները պարամետրացված են (?)․ օգտատիրոջ տվյալները երբեք չեն միացվում SQL տեքստին
const sql = {
  emailExists: db.prepare('SELECT 1 FROM users WHERE email = ?'),
  findForLogin: db.prepare('SELECT id, password_hash FROM users WHERE email = ?'),
  findProfile: db.prepare('SELECT first_name, last_name, email, telephone FROM users WHERE id = ?'),
  insertUser: db.prepare(
    'INSERT INTO users (first_name, last_name, email, telephone, password_hash) VALUES (?, ?, ?, ?, ?)'
  )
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

// Վերադարձնում է մուտք գործած օգտատիրոջ տվյալները բազայից (առանց գաղտնաբառի հեշի) կամ null
function currentUser(req) {
  const userId = req.session && req.session.userId;
  if (!userId) return null;
  return sql.findProfile.get(userId) || null;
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
      telephone: user.telephone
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
