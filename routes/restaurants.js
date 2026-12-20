'use strict';

// Ռեստորաններ՝ ցուցակ ֆիլտրերով, մանրամասներ, ազատ սեղաններ, ինչպես նաև
// ավելացում/խմբագրում (ադմինիստրատոր և ռեստորանի տեր), նկար, սրահի սխեմա և տիրոջ նշանակում

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { MESSAGES } = require('../lib/messages');
const {
  FEATURES, SHAPES, asText, isValidDate, isValidHour, isValidBookingPhone, isValidEmail, todayString, nowTimeString
} = require('../lib/validate');
const { isAdmin, isStaff, canManageRestaurant, requireJson, isUniqueError } = require('../lib/access');

const MAX_TABLES = 60;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

// Նկարի տեսակը՝ ըստ ֆայլի առաջին բայթերի (չենք վստահում Content-Type-ին)
function detectImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

// Ռեստորանի տվյալների ստուգում։ Վերադարձնում է { error } կամ { value }
function validateRestaurant(body) {
  const v = {
    name: asText(body.name).trim(),
    description: asText(body.description).trim(),
    cuisine: asText(body.cuisine).trim(),
    city: asText(body.city).trim(),
    district: asText(body.district).trim(),
    address: asText(body.address).trim(),
    phone: asText(body.phone).trim(),
    priceLevel: body.priceLevel,
    openTime: asText(body.openTime),
    closeTime: asText(body.closeTime),
    features: body.features
  };
  if (v.name.length < 2 || v.name.length > 80) return { error: MESSAGES.rName };
  if (v.description.length > 600 || v.cuisine.length > 40 || v.city.length > 40 ||
      v.district.length > 40 || v.address.length > 120) {
    return { error: MESSAGES.rText };
  }
  if (v.phone && !isValidBookingPhone(v.phone)) return { error: MESSAGES.rPhone };
  if (![1, 2, 3].includes(v.priceLevel)) return { error: MESSAGES.rPrice };
  if (!isValidHour(v.openTime) || !isValidHour(v.closeTime) || v.openTime === '24:00' ||
      parseInt(v.closeTime, 10) <= parseInt(v.openTime, 10)) {
    return { error: MESSAGES.rHours };
  }
  if (!Array.isArray(v.features) || !v.features.every(function (f) { return FEATURES.includes(f); })) {
    return { error: MESSAGES.rFeatures };
  }
  v.features = Array.from(new Set(v.features));
  return { value: v };
}

// Սրահի սխեմայի ստուգում։ Վերադարձնում է { error } կամ { value: [...] }
function validateTables(list) {
  if (!Array.isArray(list)) return { error: MESSAGES.tablesInvalid };
  if (list.length === 0) return { error: MESSAGES.tablesEmpty };
  if (list.length > MAX_TABLES) return { error: MESSAGES.tablesTooMany };

  const labels = new Set();
  const result = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') return { error: MESSAGES.tablesInvalid };
    const t = {
      id: raw.id === undefined || raw.id === null ? null : raw.id,
      label: asText(raw.label).trim(),
      seats: raw.seats,
      shape: asText(raw.shape),
      x: raw.x,
      y: raw.y,
      rotation: raw.rotation === 90 ? 90 : 0
    };
    if (t.id !== null && (!Number.isInteger(t.id) || t.id < 1)) return { error: MESSAGES.tablesInvalid };
    if (t.label.length < 1 || t.label.length > 10) return { error: MESSAGES.tableLabel };
    const key = t.label.toLocaleLowerCase('hy');
    if (labels.has(key)) return { error: MESSAGES.tableLabelTaken };
    labels.add(key);
    if (!Number.isInteger(t.seats) || t.seats < 1 || t.seats > 20) return { error: MESSAGES.tablesInvalid };
    if (!SHAPES.includes(t.shape)) return { error: MESSAGES.tablesInvalid };
    if (typeof t.x !== 'number' || typeof t.y !== 'number' || !(t.x >= 0 && t.x <= 100) || !(t.y >= 0 && t.y <= 100)) {
      return { error: MESSAGES.tablesInvalid };
    }
    t.x = Math.round(t.x * 10) / 10;
    t.y = Math.round(t.y * 10) / 10;
    result.push(t);
  }
  return { value: result };
}

// Ստորակետերով ցուցակ query-ից (օր.՝ price=1,3)
function listParam(value) {
  return asText(value).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}

module.exports = function restaurantRoutes(ctx) {
  const { db, access, store, uploadsDir } = ctx;
  const router = express.Router();

  const sql = {
    activeRestaurants: db.prepare('SELECT * FROM restaurants WHERE is_active = 1 ORDER BY name COLLATE NOCASE'),
    allRestaurants: db.prepare('SELECT * FROM restaurants ORDER BY is_active DESC, name COLLATE NOCASE'),
    ownedRestaurants: db.prepare('SELECT * FROM restaurants WHERE owner_id = ? ORDER BY name COLLATE NOCASE'),
    allActiveTables: db.prepare(
      'SELECT t.id, t.restaurant_id, t.seats FROM restaurant_tables t ' +
      'JOIN restaurants r ON r.id = t.restaurant_id WHERE r.is_active = 1 AND t.archived = 0'
    ),
    filterValues: db.prepare(
      'SELECT DISTINCT cuisine, city, district FROM restaurants WHERE is_active = 1'
    ),
    insertRestaurant: db.prepare(
      'INSERT INTO restaurants (name, description, cuisine, city, district, address, phone, price_level, ' +
      'open_time, close_time, features, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ),
    updateRestaurant: db.prepare(
      'UPDATE restaurants SET name = ?, description = ?, cuisine = ?, city = ?, district = ?, address = ?, ' +
      "phone = ?, price_level = ?, open_time = ?, close_time = ?, features = ?, is_active = ?, updated_at = datetime('now') " +
      'WHERE id = ?'
    ),
    setImage: db.prepare("UPDATE restaurants SET image_path = ?, updated_at = datetime('now') WHERE id = ?"),
    setOwner: db.prepare("UPDATE restaurants SET owner_id = ?, updated_at = datetime('now') WHERE id = ?"),
    setActive: db.prepare("UPDATE restaurants SET is_active = ?, updated_at = datetime('now') WHERE id = ?"),
    deleteRestaurant: db.prepare('DELETE FROM restaurants WHERE id = ?'),
    hasBookings: db.prepare('SELECT 1 FROM bookings WHERE restaurant_id = ? LIMIT 1'),
    insertTable: db.prepare(
      'INSERT INTO restaurant_tables (restaurant_id, label, seats, shape, x, y, rotation) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ),
    updateTable: db.prepare(
      'UPDATE restaurant_tables SET label = ?, seats = ?, shape = ?, x = ?, y = ?, rotation = ? WHERE id = ?'
    ),
    renameTable: db.prepare('UPDATE restaurant_tables SET label = ? WHERE id = ?'),
    archiveTable: db.prepare('UPDATE restaurant_tables SET archived = 1 WHERE id = ?'),
    deleteTable: db.prepare('DELETE FROM restaurant_tables WHERE id = ?'),
    tableHasBookings: db.prepare('SELECT 1 FROM bookings WHERE table_id = ? LIMIT 1'),
    tableFutureBookings: db.prepare(
      "SELECT 1 FROM bookings WHERE table_id = ? AND status IN ('pending', 'confirmed') " +
      'AND (booking_date > ? OR (booking_date = ? AND booking_time > ?)) LIMIT 1'
    ),
    findUserByEmail: db.prepare('SELECT id, role FROM users WHERE email = ?'),
    setRole: db.prepare('UPDATE users SET role = ? WHERE id = ?')
  };

  // Ռեստորանի id-ով բեռնում և իրավունքի ստուգում (requireUser-ից հետո)
  function loadManaged(req, res, next) {
    const restaurant = store.findRestaurant(req.params.id);
    if (!restaurant) return res.status(404).json({ errors: { form: MESSAGES.restaurantNotFound } });
    if (!canManageRestaurant(req.user, restaurant)) {
      return res.status(403).json({ errors: { form: MESSAGES.forbidden } });
    }
    req.restaurant = restaurant;
    next();
  }

  function fullRestaurant(row, user) {
    return store.toClientRestaurant(row, {
      withOwner: isAdmin(user),
      fields: { tables: store.tablesOf(row.id), canManage: canManageRestaurant(user, row) }
    });
  }

  // ---------- Ցուցակ ֆիլտրերով ----------
  // q, cuisine, city, district, price=1,2, features=wifi,terrace, date, time, guests
  // manage=1՝ կառավարվող ռեստորանները (ադմինիստրատոր՝ բոլորը, տեր՝ իրենները), ներառյալ ոչ ակտիվները
  router.get('/', function (req, res) {
    res.set('Cache-Control', 'no-store');
    const user = access.currentUser(req);

    if (req.query.manage === '1') {
      if (!isStaff(user)) return res.status(403).json({ errors: { form: MESSAGES.forbidden } });
      const rows = isAdmin(user) ? sql.allRestaurants.all() : sql.ownedRestaurants.all(user.id);
      return res.json({
        restaurants: rows.map(function (row) {
          return store.toClientRestaurant(row, { withOwner: isAdmin(user), fields: { tableCount: store.tablesOf(row.id).length } });
        })
      });
    }

    const q = asText(req.query.q).trim().toLocaleLowerCase('hy');
    const cuisine = asText(req.query.cuisine);
    const city = asText(req.query.city);
    const district = asText(req.query.district);
    const prices = listParam(req.query.price).map(Number);
    const features = listParam(req.query.features);
    const date = asText(req.query.date);
    const time = asText(req.query.time);
    const guests = req.query.guests ? Number(req.query.guests) : 0;

    if (q.length > 60 || prices.some(function (p) { return ![1, 2, 3].includes(p); }) ||
        features.some(function (f) { return !FEATURES.includes(f); }) ||
        (date && !isValidDate(date)) || (time && !isValidHour(time)) ||
        (guests && (!Number.isInteger(guests) || guests < 1 || guests > 20))) {
      return res.status(400).json({ errors: { form: MESSAGES.badFilter } });
    }

    // Սեղանները ըստ ռեստորանի
    const tablesBy = {};
    sql.allActiveTables.all().forEach(function (t) {
      (tablesBy[t.restaurant_id] || (tablesBy[t.restaurant_id] = [])).push(t);
    });
    const busyMap = date ? store.busyMapForDate(date) : {};

    const result = [];
    sql.activeRestaurants.all().forEach(function (row) {
      const client = store.toClientRestaurant(row);
      const tables = tablesBy[row.id] || [];
      const maxSeats = tables.reduce(function (m, t) { return Math.max(m, t.seats); }, 0);

      if (q) {
        const haystack = [row.name, row.cuisine, row.description, row.district, row.city].join(' ').toLocaleLowerCase('hy');
        if (!haystack.includes(q)) return;
      }
      if (cuisine && row.cuisine !== cuisine) return;
      if (city && row.city !== city) return;
      if (district && row.district !== district) return;
      if (prices.length && !prices.includes(row.price_level)) return;
      if (features.some(function (f) { return !client.features.includes(f); })) return;
      if (guests && maxSeats < guests) return;

      // Ազատ սեղաններ՝ ընտրված օրը (և ժամին)
      let freeTables = null;
      if (date) {
        const free = store.freeBySlot(row, tables, date, guests, busyMap[row.id]);
        if (time) {
          if (!(time in free)) return; // ռեստորանը այդ ժամին չի աշխատում
          freeTables = free[time];
        } else {
          freeTables = Object.values(free).reduce(function (s, n) { return s + n; }, 0);
        }
        if (freeTables === 0) return;
      }

      client.tableCount = tables.length;
      client.maxSeats = maxSeats;
      client.freeTables = freeTables;
      result.push(client);
    });

    res.json({ restaurants: result });
  });

  // Ֆիլտրերի հնարավոր արժեքները (ակտիվ ռեստորաններից)
  router.get('/filters', function (req, res) {
    res.set('Cache-Control', 'no-store');
    const cuisines = new Set();
    const cities = {};
    sql.filterValues.all().forEach(function (row) {
      if (row.cuisine) cuisines.add(row.cuisine);
      if (row.city) {
        const set = cities[row.city] || (cities[row.city] = new Set());
        if (row.district) set.add(row.district);
      }
    });
    const collator = new Intl.Collator('hy');
    res.json({
      cuisines: Array.from(cuisines).sort(collator.compare),
      cities: Object.keys(cities).sort(collator.compare).map(function (name) {
        return { name: name, districts: Array.from(cities[name]).sort(collator.compare) };
      }),
      features: FEATURES
    });
  });

  // ---------- Մեկ ռեստորան ----------
  router.get('/:id', function (req, res) {
    res.set('Cache-Control', 'no-store');
    const user = access.currentUser(req);
    const restaurant = store.findRestaurant(req.params.id);
    // Ոչ ակտիվ ռեստորանը տեսնում են միայն նրանք, ովքեր կարող են այն կառավարել
    if (!restaurant || (!restaurant.is_active && !canManageRestaurant(user, restaurant))) {
      return res.status(404).json({ errors: { form: MESSAGES.restaurantNotFound } });
    }
    res.json({ restaurant: fullRestaurant(restaurant, user) });
  });

  // Ազատ սեղաններ՝ date (և time)։ Անձնական տվյալներ չի վերադարձնում։
  // { slots: { '19:00': 3, ... }, busy: [tableId, ...] }․ except՝ փոփոխվող ամրագրումը
  router.get('/:id/availability', function (req, res) {
    res.set('Cache-Control', 'no-store');
    const user = access.currentUser(req);
    const restaurant = store.findRestaurant(req.params.id);
    if (!restaurant || (!restaurant.is_active && !canManageRestaurant(user, restaurant))) {
      return res.status(404).json({ errors: { form: MESSAGES.restaurantNotFound } });
    }
    const date = asText(req.query.date);
    const time = asText(req.query.time);
    const guests = req.query.guests ? Number(req.query.guests) : 1;
    if (!isValidDate(date) || (time && !isValidHour(time)) || !Number.isInteger(guests) || guests < 1 || guests > 20) {
      return res.status(400).json({ errors: { form: MESSAGES.badRequest } });
    }

    // except-ը հաշվի ենք առնում միայն, եթե օգտատերը իրավունք ունի այդ ամրագրման վրա
    let exceptId = 0;
    const except = Number(req.query.except);
    if (user && Number.isInteger(except) && except > 0) {
      const b = db.prepare('SELECT id, user_id, restaurant_id FROM bookings WHERE id = ?').get(except);
      if (b && b.restaurant_id === restaurant.id && (b.user_id === user.id || canManageRestaurant(user, restaurant))) {
        exceptId = b.id;
      }
    }

    const tables = store.tablesOf(restaurant.id);
    const busyMap = store.busyMapForDate(date, exceptId)[restaurant.id] || {};
    res.json({
      slots: store.freeBySlot(restaurant, tables, date, guests, busyMap),
      busy: time ? Array.from(busyMap[time] || []) : []
    });
  });

  // ---------- Կառավարում ----------
  router.use(requireJson);

  // Նոր ռեստորան (միայն ադմինիստրատոր)
  router.post('/', access.requireUser, access.requireAdmin, function (req, res) {
    const check = validateRestaurant(req.body || {});
    if (check.error) return res.status(400).json({ errors: { form: check.error } });
    const r = check.value;
    const result = sql.insertRestaurant.run(r.name, r.description, r.cuisine, r.city, r.district, r.address, r.phone,
      r.priceLevel, r.openTime, r.closeTime, JSON.stringify(r.features), req.body.isActive === false ? 0 : 1);
    const row = store.findRestaurant(Number(result.lastInsertRowid));
    res.status(201).json({ restaurant: fullRestaurant(row, req.user) });
  });

  // Ռեստորանի տվյալների փոփոխություն (ադմինիստրատոր կամ տեր)։ Ակտիվությունը փոխում է միայն ադմինիստրատորը
  router.patch('/:id', access.requireUser, loadManaged, function (req, res) {
    const check = validateRestaurant(req.body || {});
    if (check.error) return res.status(400).json({ errors: { form: check.error } });
    const r = check.value;
    let active = req.restaurant.is_active;
    if (isAdmin(req.user) && typeof req.body.isActive === 'boolean') active = req.body.isActive ? 1 : 0;
    sql.updateRestaurant.run(r.name, r.description, r.cuisine, r.city, r.district, r.address, r.phone,
      r.priceLevel, r.openTime, r.closeTime, JSON.stringify(r.features), active, req.restaurant.id);
    res.json({ restaurant: fullRestaurant(store.findRestaurant(req.restaurant.id), req.user) });
  });

  // Ռեստորանի ջնջում (միայն ադմինիստրատոր)։ Եթե արդեն ունի ամրագրումներ, միայն ապաակտիվացվում է
  router.delete('/:id', access.requireUser, access.requireAdmin, loadManaged, function (req, res) {
    if (sql.hasBookings.get(req.restaurant.id)) {
      sql.setActive.run(0, req.restaurant.id);
      return res.json({ ok: true, deactivated: true });
    }
    removeImageFile(req.restaurant.image_path);
    sql.deleteRestaurant.run(req.restaurant.id);
    res.json({ ok: true, deleted: true });
  });

  // Տիրոջ նշանակում էլ. փոստով (միայն ադմինիստրատոր)։ Դատարկ էլ. փոստ՝ տիրոջը հանել
  router.patch('/:id/owner', access.requireUser, access.requireAdmin, loadManaged, function (req, res) {
    const email = asText((req.body || {}).email).trim().toLowerCase();
    if (!email) {
      sql.setOwner.run(null, req.restaurant.id);
      return res.json({ restaurant: fullRestaurant(store.findRestaurant(req.restaurant.id), req.user) });
    }
    if (!isValidEmail(email)) return res.status(400).json({ errors: { form: MESSAGES.email } });
    const owner = sql.findUserByEmail.get(email);
    if (!owner) return res.status(404).json({ errors: { form: MESSAGES.ownerNotFound } });
    if (owner.role === 'admin') return res.status(400).json({ errors: { form: MESSAGES.ownerIsAdmin } });

    db.exec('BEGIN');
    try {
      if (owner.role === 'user') sql.setRole.run('owner', owner.id);
      sql.setOwner.run(owner.id, req.restaurant.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    res.json({ restaurant: fullRestaurant(store.findRestaurant(req.restaurant.id), req.user) });
  });

  // Սրահի սխեմայի պահպանում (ադմինիստրատոր կամ տեր)։
  // Ցուցակում չեղած սեղանները ջնջվում են, իսկ եթե արդեն ունեն ամրագրումներ՝ արխիվացվում։
  router.put('/:id/tables', access.requireUser, loadManaged, function (req, res) {
    const check = validateTables((req.body || {}).tables);
    if (check.error) return res.status(400).json({ errors: { form: check.error } });
    const restaurantId = req.restaurant.id;
    const current = store.tablesOf(restaurantId);
    const currentIds = new Set(current.map(function (t) { return t.id; }));

    const incoming = check.value;
    if (incoming.some(function (t) { return t.id !== null && !currentIds.has(t.id); })) {
      return res.status(400).json({ errors: { form: MESSAGES.tablesInvalid } });
    }
    const keepIds = new Set(incoming.filter(function (t) { return t.id !== null; }).map(function (t) { return t.id; }));
    const removed = current.filter(function (t) { return !keepIds.has(t.id); });

    // Չենք հեռացնում սեղանը, որն ունի ապագա ակտիվ ամրագրում
    const today = todayString();
    const nowTime = nowTimeString();
    for (const t of removed) {
      if (sql.tableFutureBookings.get(t.id, today, today, nowTime)) {
        return res.status(409).json({ errors: { form: MESSAGES.tableHasBookings.replace('{label}', t.label) } });
      }
    }

    db.exec('BEGIN');
    try {
      removed.forEach(function (t) {
        if (sql.tableHasBookings.get(t.id)) sql.archiveTable.run(t.id);
        else sql.deleteTable.run(t.id);
      });
      // Ժամանակավոր անուններ, որ սեղանների անունները փոխանակելիս եզակիության սխալ չլինի
      incoming.forEach(function (t) {
        if (t.id !== null) sql.renameTable.run('~' + t.id, t.id);
      });
      incoming.forEach(function (t) {
        if (t.id !== null) sql.updateTable.run(t.label, t.seats, t.shape, t.x, t.y, t.rotation, t.id);
        else sql.insertTable.run(restaurantId, t.label, t.seats, t.shape, t.x, t.y, t.rotation);
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      if (isUniqueError(err)) return res.status(400).json({ errors: { form: MESSAGES.tableLabelTaken } });
      throw err;
    }

    res.json({ restaurant: fullRestaurant(store.findRestaurant(restaurantId), req.user) });
  });

  // ---------- Նկար ----------
  function removeImageFile(imagePath) {
    if (!imagePath || !imagePath.startsWith('/uploads/restaurants/')) return;
    const file = path.join(uploadsDir, path.basename(imagePath));
    fs.rm(file, { force: true }, function () {});
  }

  return { router, imageRouter: createImageRouter() };

  // Նկարը ուղարկվում է որպես «հում» բայթեր (Content-Type՝ image/jpeg, image/png կամ image/webp)
  function createImageRouter() {
    const imageRouter = express.Router();
    const raw = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: MAX_IMAGE_BYTES });

    imageRouter.put('/:id/image', access.requireUser, loadManaged, function (req, res, next) {
      raw(req, res, function (err) {
        if (err) {
          if (err.type === 'entity.too.large') return res.status(413).json({ errors: { form: MESSAGES.imageSize } });
          return next(err);
        }
        const ext = detectImage(req.body);
        if (!ext) return res.status(400).json({ errors: { form: MESSAGES.imageType } });

        fs.mkdirSync(uploadsDir, { recursive: true });
        const fileName = 'r' + req.restaurant.id + '-' + crypto.randomBytes(8).toString('hex') + '.' + ext;
        fs.writeFileSync(path.join(uploadsDir, fileName), req.body);

        removeImageFile(req.restaurant.image_path);
        sql.setImage.run('/uploads/restaurants/' + fileName, req.restaurant.id);
        res.json({ restaurant: fullRestaurant(store.findRestaurant(req.restaurant.id), req.user) });
      });
    });

    imageRouter.delete('/:id/image', access.requireUser, loadManaged, function (req, res) {
      removeImageFile(req.restaurant.image_path);
      sql.setImage.run(null, req.restaurant.id);
      res.json({ restaurant: fullRestaurant(store.findRestaurant(req.restaurant.id), req.user) });
    });

    return imageRouter;
  }
};
