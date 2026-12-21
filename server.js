'use strict';

// TableBook սերվեր՝ էջեր, գրանցում և մուտք, ռեստորաններ, սրահի սխեմաներ, ամրագրումներ,
// վիճակագրություն և դերեր (ադմինիստրատոր / ռեստորանի տեր / օգտատեր) (Express + SQLite)

const path = require('node:path');
const express = require('express');
const session = require('express-session');
const { openDatabase } = require('./db/database');
const { MESSAGES } = require('./lib/messages');
const { createAccess, isStaff } = require('./lib/access');
const { createStore } = require('./lib/store');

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

if (!SESSION_SECRET || SESSION_SECRET.length < 32) {
  console.error('SESSION_SECRET-ը բացակայում է կամ 32 նիշից կարճ է։ ' +
    'Պատճենեք .env.example-ը .env անունով և գրեք երկար պատահական արժեք։');
  process.exit(1);
}

const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(PUBLIC_DIR, 'uploads', 'restaurants');

// ================= Տվյալների բազա =================

// Նոր բազան ստեղծվում է db/schema.sql-ից, իսկ հինը թարմացվում է՝ առանց տվյալները կորցնելու
const { db, created, backupPath } = openDatabase();
if (created) console.log('Ստեղծվեց տվյալների բազան db/schema.sql-ից');
if (backupPath) {
  console.log('Բազան թարմացվեց (ռեստորաններ, սրահի սխեմաներ)։ Հին տարբերակի պատճենը՝ ' +
    path.relative(__dirname, backupPath));
}

const access = createAccess(db);
const store = createStore(db);
const ctx = {
  db: db,
  access: access,
  store: store,
  uploadsDir: UPLOADS_DIR,
  sessionCookie: SESSION_COOKIE,
  cookieSecure: COOKIE_SECURE
};

// ================= Սերվեր =================

const app = express();
app.disable('x-powered-by');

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

// Նկարի վերբեռնումը կարդում է «հում» բայթերը, ուստի այն միացնում ենք JSON parser-ից առաջ
const restaurants = require('./routes/restaurants')(ctx);
app.use('/api/restaurants', restaurants.imageRouter);

app.use(express.json({ limit: '64kb' }));

app.use('/api', require('./routes/auth')(ctx));
app.use('/api/restaurants', restaurants.router);
app.use('/api/bookings', require('./routes/bookings')(ctx));
app.use('/api/stats', require('./routes/stats')(ctx));

// Անհայտ API հասցե
app.use('/api', function (req, res) {
  res.status(404).json({ errors: { form: MESSAGES.badRequest } });
});

// ================= Էջեր =================

function sendPage(file) {
  return function (req, res) {
    res.sendFile(path.join(PUBLIC_DIR, file));
  };
}

// Էջ, որը բացվում է միայն պայմանը բավարարող օգտատիրոջ համար, մյուսները տեղափոխվում են այլ էջ
function guardedPage(file, allowed, redirectTo) {
  return function (req, res) {
    res.set('Cache-Control', 'no-store');
    const user = access.currentUser(req);
    // Մուտքից հետո օգտատերը կվերադառնա հենց այս էջը
    if (!user) return res.redirect('/login?next=' + encodeURIComponent(req.path));
    if (!allowed(user)) return res.redirect(redirectTo);
    res.sendFile(path.join(PUBLIC_DIR, file));
  };
}

app.get('/', sendPage('index.html'));
app.get('/login', sendPage('login.html'));
app.get('/register', sendPage('register.html'));
app.get('/restaurants/:id', sendPage('restaurant.html'));
app.get('/profile', guardedPage('profile.html', function () { return true; }, '/'));
app.get('/my', guardedPage('my.html', function () { return true; }, '/'));
app.get('/admin', guardedPage('admin.html', isStaff, '/'));

// HTML ֆայլերը բացվում են միայն վերևի «մաքուր» հասցեներով
app.use(function (req, res, next) {
  if (/\.html$/i.test(req.path)) return res.redirect(req.path.replace(/(index)?\.html$/i, '') || '/');
  next();
});

// Մնացած ֆայլերը (ոճեր, սկրիպտներ, նկարներ) public/ թղթապանակից
app.use(express.static(PUBLIC_DIR, {
  index: false,
  // Ոճերն ու սկրիպտները բրաուզերը ամեն անգամ ստուգում է (304), որ թարմացումից հետո հինը չմնա
  setHeaders: function (res, filePath) {
    if (/\.(css|js)$/i.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
  }
}));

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
