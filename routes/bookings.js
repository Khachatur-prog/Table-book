'use strict';

// Ամրագրումներ՝ ցուցակ (իմ / կառավարվող), նոր ամրագրում, փոփոխություն, չեղարկում,
// հաստատում/մերժում և ջնջում։ «Աշխատակից» (staff) է ադմինիստրատորը կամ տվյալ ռեստորանի տերը

const express = require('express');
const { MESSAGES } = require('../lib/messages');
const {
  STATUSES, ACTIVE_STATUSES, asText, isValidDate, isValidBookingPhone, isPast, todayString, slotsFor
} = require('../lib/validate');
const { isAdmin, isStaff, canManageRestaurant, requireJson, isUniqueError } = require('../lib/access');

// Բազայի տողից (JOIN-ով) ռեստորանի «կարճ» օբյեկտ՝ իրավունքների ստուգման համար
function restaurantOf(row) {
  return { id: row.restaurant_id, owner_id: row.restaurant_owner_id };
}

// Արդյոք օգտատերը կարող է տեսնել/կառավարել ամրագրումը
function canManageBooking(user, row) {
  return row.user_id === user.id || canManageRestaurant(user, restaurantOf(row));
}

// Փոխել կամ չեղարկել կարելի է միայն ակտիվ ամրագրումը։
// Սովորական օգտատերը չի կարող փոխել արդեն անցած ամրագրումը, աշխատակիցը՝ կարող է
function canModify(user, row) {
  if (!ACTIVE_STATUSES.includes(row.status)) return false;
  return canManageRestaurant(user, restaurantOf(row)) || !isPast(row.booking_date, row.booking_time);
}

function toClientBooking(row, user) {
  const staff = canManageRestaurant(user, restaurantOf(row));
  const result = {
    id: row.id,
    restaurant: { id: row.restaurant_id, name: row.restaurant_name, image: row.restaurant_image || null },
    tableId: row.table_id,
    table: row.table_label,
    name: row.guest_name,
    phone: row.telephone,
    date: row.booking_date,
    time: row.booking_time,
    guests: row.guests,
    status: row.status,
    source: row.source,
    mine: row.user_id === user.id,
    canEdit: canModify(user, row),
    canCancel: canModify(user, row),
    canManage: staff
  };
  // Աշխատակիցը տեսնում է նաև, թե որ հաշվից է արված ամրագրումը
  if (staff && row.owner_email) result.ownerEmail = row.owner_email;
  return result;
}

const SELECT_BOOKINGS =
  'SELECT b.*, u.email AS owner_email, r.name AS restaurant_name, r.owner_id AS restaurant_owner_id, ' +
  'r.image_path AS restaurant_image, t.label AS table_label ' +
  'FROM bookings b JOIN users u ON u.id = b.user_id JOIN restaurants r ON r.id = b.restaurant_id ' +
  'JOIN restaurant_tables t ON t.id = b.table_id';

module.exports = function bookingRoutes(ctx) {
  const { db, access, store } = ctx;
  const router = express.Router();

  const sql = {
    findBooking: db.prepare(SELECT_BOOKINGS + ' WHERE b.id = ?'),
    insertBooking: db.prepare(
      'INSERT INTO bookings (user_id, restaurant_id, table_id, guest_name, telephone, booking_date, booking_time, ' +
      'guests, status, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ),
    updateBooking: db.prepare(
      'UPDATE bookings SET table_id = ?, guest_name = ?, telephone = ?, booking_date = ?, booking_time = ?, guests = ?, ' +
      "status = ?, updated_at = datetime('now') WHERE id = ?"
    ),
    setStatus: db.prepare("UPDATE bookings SET status = ?, updated_at = datetime('now') WHERE id = ?"),
    deleteBooking: db.prepare('DELETE FROM bookings WHERE id = ?'),
    latestOwn: db.prepare(SELECT_BOOKINGS + ' WHERE b.user_id = ? ORDER BY b.id DESC LIMIT 1')
  };

  // Ամրագրման տվյալների ստուգում տվյալ ռեստորանի համար։ Վերադարձնում է { error } կամ { value }
  function validateBooking(body, restaurant, allowPast) {
    const value = {
      name: asText(body.name).trim(),
      phone: asText(body.phone).trim(),
      date: asText(body.date),
      time: asText(body.time),
      guests: body.guests,
      table: store.findTable(body.tableId, restaurant.id)
    };

    if (value.name.length < 2 || value.name.length > 50) return { error: MESSAGES.name };
    if (!isValidBookingPhone(value.phone)) return { error: MESSAGES.phone };
    if (!isValidDate(value.date)) return { error: MESSAGES.date };
    if (!allowPast && value.date < todayString()) return { error: MESSAGES.pastDate };
    if (!slotsFor(restaurant.open_time, restaurant.close_time).includes(value.time)) return { error: MESSAGES.time };
    if (!allowPast && isPast(value.date, value.time)) return { error: MESSAGES.pastTime };
    if (!Number.isInteger(value.guests) || value.guests < 1 || value.guests > 20) return { error: MESSAGES.guests };
    if (!value.table || value.table.archived) return { error: MESSAGES.table };
    if (value.guests > value.table.seats) return { error: MESSAGES.tooSmall };
    return { value: value };
  }

  // Գտնում է URL-ի :id ամրագրումը և ստուգում իրավունքը
  function loadBooking(req, res, next) {
    const id = Number(req.params.id);
    const booking = Number.isInteger(id) && id > 0 ? sql.findBooking.get(id) : null;
    if (!booking) return res.status(404).json({ errors: { form: MESSAGES.notFound } });
    if (!canManageBooking(req.user, booking)) return res.status(403).json({ errors: { form: MESSAGES.forbidden } });
    req.booking = booking;
    next();
  }

  // Միայն տվյալ ռեստորանի աշխատակիցը (loadBooking-ից հետո)
  function requireBookingStaff(req, res, next) {
    if (!canManageRestaurant(req.user, restaurantOf(req.booking))) {
      return res.status(403).json({ errors: { form: MESSAGES.forbidden } });
    }
    next();
  }

  function sendBooking(res, id, user, status) {
    res.status(status || 200).json({ booking: toClientBooking(sql.findBooking.get(id), user) });
  }

  router.use(requireJson);

  // Ցուցակ՝ scope=mine (իմ ամրագրումները) կամ scope=managed (ադմինիստրատոր՝ բոլորը, տեր՝ իր ռեստորանների)։
  // Ֆիլտրեր՝ q (անուն), date, status, restaurant, from (այս օրից սկսած)
  router.get('/', access.requireUser, function (req, res) {
    res.set('Cache-Control', 'no-store');
    const scope = req.query.scope === 'managed' ? 'managed' : 'mine';
    if (scope === 'managed' && !isStaff(req.user)) {
      return res.status(403).json({ errors: { form: MESSAGES.forbidden } });
    }

    const search = asText(req.query.q).trim();
    const date = asText(req.query.date);
    const from = asText(req.query.from);
    const status = asText(req.query.status);
    const restaurantId = req.query.restaurant ? Number(req.query.restaurant) : 0;
    if (search.length > 50 || (date && !isValidDate(date)) || (from && !isValidDate(from)) ||
        (status && !STATUSES.includes(status)) || !Number.isInteger(restaurantId) || restaurantId < 0) {
      return res.status(400).json({ errors: { form: MESSAGES.badFilter } });
    }

    // Պայմանները հաստատուն տեքստեր են, իսկ օգտատիրոջ արժեքները գնում են միայն ? պարամետրերով
    const base = [];
    const baseParams = [];
    if (scope === 'mine') {
      base.push('b.user_id = ?');
      baseParams.push(req.user.id);
    } else if (!isAdmin(req.user)) {
      base.push('r.owner_id = ?');
      baseParams.push(req.user.id);
    }
    if (restaurantId) {
      base.push('b.restaurant_id = ?');
      baseParams.push(restaurantId);
    }

    const where = base.slice();
    const params = baseParams.slice();
    if (search) {
      where.push('instr(hy_lower(b.guest_name), ?) > 0');
      params.push(search.toLocaleLowerCase('hy'));
    }
    if (date) {
      where.push('b.booking_date = ?');
      params.push(date);
    }
    if (from) {
      where.push('b.booking_date >= ?');
      params.push(from);
    }
    if (status) {
      where.push('b.status = ?');
      params.push(status);
    }

    // Կառավարման վահանակում՝ ըստ ամսաթվի աճման, իսկ «Իմ ամրագրումներ»-ում՝ նորերը վերևում
    const order = scope === 'managed'
      ? 'b.booking_date ASC, b.booking_time ASC, t.label ASC'
      : 'b.booking_date DESC, b.booking_time DESC, b.id DESC';

    const rows = db.prepare(
      SELECT_BOOKINGS + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY ' + order + ' LIMIT 500'
    ).all(...params);

    // Կարգավիճակների քանակը (առանց որոնման/ամսաթվի/կարգավիճակի ֆիլտրերի)
    const countRows = db.prepare(
      'SELECT b.status, COUNT(*) AS total FROM bookings b JOIN restaurants r ON r.id = b.restaurant_id' +
      (base.length ? ' WHERE ' + base.join(' AND ') : '') + ' GROUP BY b.status'
    ).all(...baseParams);
    const counts = { total: 0 };
    STATUSES.forEach(function (s) { counts[s] = 0; });
    countRows.forEach(function (row) {
      counts[row.status] = row.total;
      counts.total += row.total;
    });

    const latest = scope === 'mine' ? sql.latestOwn.get(req.user.id) : null;
    res.json({
      bookings: rows.map(function (row) { return toClientBooking(row, req.user); }),
      counts: counts,
      latest: latest ? toClientBooking(latest, req.user) : null
    });
  });

  // Նոր ամրագրում։ staff: true՝ աշխատակիցը ամրագրում է հյուրի անունից (անմիջապես հաստատված)
  router.post('/', access.requireUser, function (req, res) {
    const body = req.body || {};
    const restaurant = store.findRestaurant(body.restaurantId);
    if (!restaurant) return res.status(404).json({ errors: { form: MESSAGES.restaurantNotFound } });

    const staff = body.staff === true;
    if (staff && !canManageRestaurant(req.user, restaurant)) {
      return res.status(403).json({ errors: { form: MESSAGES.forbidden } });
    }
    if (!restaurant.is_active && !staff) return res.status(409).json({ errors: { form: MESSAGES.restaurantClosed } });

    const check = validateBooking(body, restaurant, false);
    if (check.error) return res.status(400).json({ errors: { form: check.error } });
    const b = check.value;

    let result;
    try {
      result = sql.insertBooking.run(req.user.id, restaurant.id, b.table.id, b.name, b.phone, b.date, b.time,
        b.guests, staff ? 'confirmed' : 'pending', staff ? 'staff' : 'online');
    } catch (err) {
      // Բազայի եզակի ինդեքսը թույլ չի տալիս նույն սեղանի կրկնակի ամրագրում
      if (isUniqueError(err)) return res.status(409).json({ errors: { form: MESSAGES.busy } });
      throw err;
    }
    sendBooking(res, Number(result.lastInsertRowid), req.user, 201);
  });

  // Ամրագրման փոփոխություն (ռեստորանը չի փոխվում)
  router.patch('/:id', access.requireUser, loadBooking, function (req, res) {
    const booking = req.booking;
    if (!canModify(req.user, booking)) return res.status(409).json({ errors: { form: MESSAGES.notEditable } });

    const restaurant = store.findRestaurant(booking.restaurant_id);
    const staff = canManageRestaurant(req.user, restaurant);
    const check = validateBooking(req.body || {}, restaurant, staff);
    if (check.error) return res.status(400).json({ errors: { form: check.error } });
    const b = check.value;

    // Օգտատիրոջ փոփոխած ամրագրումը նորից սպասում է ռեստորանի հաստատմանը
    const newStatus = staff ? booking.status : 'pending';
    try {
      sql.updateBooking.run(b.table.id, b.name, b.phone, b.date, b.time, b.guests, newStatus, booking.id);
    } catch (err) {
      if (isUniqueError(err)) return res.status(409).json({ errors: { form: MESSAGES.busy } });
      throw err;
    }
    sendBooking(res, booking.id, req.user);
  });

  // Չեղարկում։ Ամրագրումը չի ջնջվում, այլ ստանում է «Չեղարկված» կարգավիճակը
  router.post('/:id/cancel', access.requireUser, loadBooking, function (req, res) {
    if (!canModify(req.user, req.booking)) return res.status(409).json({ errors: { form: MESSAGES.notCancellable } });
    sql.setStatus.run('cancelled', req.booking.id);
    sendBooking(res, req.booking.id, req.user);
  });

  // Հաստատել կամ մերժել (ռեստորանի աշխատակից)
  router.post('/:id/status', access.requireUser, loadBooking, requireBookingStaff, function (req, res) {
    const status = asText((req.body || {}).status);
    if (status !== 'confirmed' && status !== 'rejected') {
      return res.status(400).json({ errors: { form: MESSAGES.badRequest } });
    }
    if (req.booking.status === 'cancelled') return res.status(409).json({ errors: { form: MESSAGES.cancelledStatus } });
    try {
      sql.setStatus.run(status, req.booking.id);
    } catch (err) {
      // Մերժվածը նորից հաստատելիս սեղանը կարող է արդեն զբաղված լինել ուրիշի կողմից
      if (isUniqueError(err)) return res.status(409).json({ errors: { form: MESSAGES.confirmBusy } });
      throw err;
    }
    sendBooking(res, req.booking.id, req.user);
  });

  // Ջնջում (ռեստորանի աշխատակից)
  router.delete('/:id', access.requireUser, loadBooking, requireBookingStaff, function (req, res) {
    sql.deleteBooking.run(req.booking.id);
    res.json({ ok: true });
  });

  return router;
};
