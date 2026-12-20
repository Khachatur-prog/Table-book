'use strict';

// Գրանցում, մուտք, ընթացիկ օգտատեր և դուրս գալ

const express = require('express');
const bcrypt = require('bcryptjs');
const { MESSAGES } = require('../lib/messages');
const { asText, isValidEmail, isValidPhone } = require('../lib/validate');

const BCRYPT_ROUNDS = 12;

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

module.exports = function authRoutes(ctx) {
  const { db, access, sessionCookie, cookieSecure } = ctx;
  const router = express.Router();

  const sql = {
    emailExists: db.prepare('SELECT 1 FROM users WHERE email = ?'),
    findForLogin: db.prepare('SELECT id, password_hash FROM users WHERE email = ?'),
    insertUser: db.prepare(
      'INSERT INTO users (first_name, last_name, email, telephone, password_hash) VALUES (?, ?, ?, ?, ?)'
    )
  };

  // Սխալ էլ. փոստով մուտքի ժամանակ էլ ենք bcrypt ստուգում անում, որ պատասխանի ժամանակից
  // հնարավոր չլինի կռահել՝ այդպիսի հաշիվ կա, թե ոչ
  const DUMMY_HASH = bcrypt.hashSync('tablebook-timing-placeholder', BCRYPT_ROUNDS);

  router.post('/register', async function (req, res) {
    const body = req.body || {};
    const data = {
      firstName: asText(body.first_name).trim(),
      lastName: asText(body.last_name).trim(),
      email: asText(body.email).trim().toLowerCase(),
      telephone: asText(body.telephone).trim(),
      password: asText(body.password)
    };

    const errors = validateRegistration(data);
    if (!errors.email && sql.emailExists.get(data.email)) errors.email = MESSAGES.emailTaken;
    if (Object.keys(errors).length > 0) return res.status(400).json({ errors: errors });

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

  router.post('/login', async function (req, res) {
    const body = req.body || {};
    const email = asText(body.email).trim().toLowerCase();
    const password = asText(body.password);

    if (!isValidEmail(email)) return res.status(400).json({ errors: { email: MESSAGES.email } });

    const user = sql.findForLogin.get(email);
    const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

    // Նույն սխալը՝ անկախ նրանից՝ էլ. փոստն է սխալ, թե գաղտնաբառը
    if (!user || !passwordOk) return res.status(401).json({ errors: { form: MESSAGES.loginFailed } });

    await startSession(req, user.id);
    res.json({ ok: true });
  });

  // Ընթացիկ օգտատերը․ պատասխանը երբեք չի պարունակում գաղտնաբառ կամ հեշ
  router.get('/me', function (req, res) {
    res.set('Cache-Control', 'no-store');
    const user = access.currentUser(req);
    if (!user) return res.json({ loggedIn: false });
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
  router.post('/logout', function (req, res, next) {
    req.session.destroy(function (err) {
      if (err) return next(err);
      res.clearCookie(sessionCookie, { httpOnly: true, sameSite: 'lax', secure: cookieSecure, path: '/' });
      res.json({ ok: true });
    });
  });

  return router;
};
