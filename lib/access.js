'use strict';

// Օգտատիրոջ որոշում սեսիայից և իրավունքների ստուգումներ։
// Դերերը՝ user (սովորական), owner (ռեստորանի տեր՝ կառավարում է միայն իր ռեստորանները), admin (ամեն ինչ)

const { MESSAGES } = require('./messages');

function isAdmin(user) {
  return Boolean(user) && user.role === 'admin';
}

function isOwner(user) {
  return Boolean(user) && user.role === 'owner';
}

// Ադմինիստրատոր կամ ռեստորանի տեր
function isStaff(user) {
  return isAdmin(user) || isOwner(user);
}

// Արդյոք օգտատերը կարող է կառավարել այս ռեստորանը (տվյալներ, սեղաններ, ամրագրումներ)
function canManageRestaurant(user, restaurant) {
  if (!user || !restaurant) return false;
  return isAdmin(user) || (isOwner(user) && restaurant.owner_id === user.id);
}

function createAccess(db) {
  const findProfile = db.prepare('SELECT id, first_name, last_name, email, telephone, role FROM users WHERE id = ?');

  // Մուտք գործած օգտատերը բազայից (առանց գաղտնաբառի հեշի) կամ null։
  // Դերը ամեն հարցման ժամանակ կարդում ենք բազայից, ուստի դերի փոփոխությունը գործում է անմիջապես
  function currentUser(req) {
    const userId = req.session && req.session.userId;
    if (!userId) return null;
    return findProfile.get(userId) || null;
  }

  function requireUser(req, res, next) {
    req.user = currentUser(req);
    if (!req.user) {
      return res.status(401).json({ errors: { form: MESSAGES.loginRequired } });
    }
    next();
  }

  // requireUser-ից հետո՝ միայն ադմինիստրատոր կամ ռեստորանի տեր
  function requireStaff(req, res, next) {
    if (!isStaff(req.user)) return res.status(403).json({ errors: { form: MESSAGES.forbidden } });
    next();
  }

  // requireUser-ից հետո՝ միայն ադմինիստրատոր
  function requireAdmin(req, res, next) {
    if (!isAdmin(req.user)) return res.status(403).json({ errors: { form: MESSAGES.forbidden } });
    next();
  }

  return { currentUser, requireUser, requireStaff, requireAdmin };
}

// Փոփոխող հարցումները (POST, PUT, PATCH, DELETE) ընդունում ենք միայն JSON տեսքով։
// Այդպես այլ կայքի սովորական ձևը չի կարող մեր անունից որևէ բան փոխել
function requireJson(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD' && !req.is('application/json')) {
    return res.status(415).json({ errors: { form: MESSAGES.badRequest } });
  }
  next();
}

function isUniqueError(err) {
  return /UNIQUE constraint failed/.test(err && err.message);
}

module.exports = { isAdmin, isOwner, isStaff, canManageRestaurant, createAccess, requireJson, isUniqueError };
