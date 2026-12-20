'use strict';

// Վիճակագրություն կառավարման վահանակի համար (ադմինիստրատոր՝ բոլոր ռեստորանները, տեր՝ իրենները)

const express = require('express');
const { MESSAGES } = require('../lib/messages');
const { STATUSES, todayString, slotsFor } = require('../lib/validate');
const { isAdmin, canManageRestaurant } = require('../lib/access');

module.exports = function statsRoutes(ctx) {
  const { db, access, store } = ctx;
  const router = express.Router();

  // GET /api/stats?restaurant=ID
  // Ժամանակահատված՝ նախորդ 6 օրը, այսօրը և հաջորդ 7 օրը (14 օր)
  router.get('/', access.requireUser, access.requireStaff, function (req, res) {
    res.set('Cache-Control', 'no-store');
    const restaurantId = req.query.restaurant ? Number(req.query.restaurant) : 0;
    if (!Number.isInteger(restaurantId) || restaurantId < 0) {
      return res.status(400).json({ errors: { form: MESSAGES.badFilter } });
    }

    // Ռեստորանները, որոնց վիճակագրությունը ցույց ենք տալիս
    let restaurants;
    if (restaurantId) {
      const r = store.findRestaurant(restaurantId);
      if (!r) return res.status(404).json({ errors: { form: MESSAGES.restaurantNotFound } });
      if (!canManageRestaurant(req.user, r)) return res.status(403).json({ errors: { form: MESSAGES.forbidden } });
      restaurants = [r];
    } else if (isAdmin(req.user)) {
      restaurants = db.prepare('SELECT * FROM restaurants').all();
    } else {
      restaurants = db.prepare('SELECT * FROM restaurants WHERE owner_id = ?').all(req.user.id);
    }

    const ids = restaurants.map(function (r) { return r.id; });
    const empty = {
      kpis: { today: 0, guestsToday: 0, pending: 0, upcoming: 0, occupancyToday: 0, restaurants: 0, tables: 0 },
      days: [], hours: [], statuses: {}, top: []
    };
    if (ids.length === 0) return res.json(empty);

    const placeholders = ids.map(function () { return '?'; }).join(',');
    const today = todayString();
    const fromDate = todayString(-6);
    const toDate = todayString(7);

    const rows = db.prepare(
      'SELECT restaurant_id, booking_date, booking_time, guests, status FROM bookings ' +
      'WHERE restaurant_id IN (' + placeholders + ') AND booking_date BETWEEN ? AND ?'
    ).all(...ids, fromDate, toDate);

    const pendingUpcoming = db.prepare(
      "SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending' AND booking_date >= ? " +
      'AND restaurant_id IN (' + placeholders + ')'
    ).get(today, ...ids).n;

    const upcoming = db.prepare(
      "SELECT COUNT(*) AS n FROM bookings WHERE status IN ('pending','confirmed') AND booking_date >= ? " +
      'AND restaurant_id IN (' + placeholders + ')'
    ).get(today, ...ids).n;

    // Սեղանների քանակը և այսօրվա «սեղան × ժամ» տարողությունը՝ զբաղվածության տոկոսի համար
    const tableCounts = {};
    db.prepare(
      'SELECT restaurant_id, COUNT(*) AS n FROM restaurant_tables WHERE archived = 0 AND restaurant_id IN (' +
      placeholders + ') GROUP BY restaurant_id'
    ).all(...ids).forEach(function (r) { tableCounts[r.restaurant_id] = r.n; });

    let capacityToday = 0;
    let tables = 0;
    restaurants.forEach(function (r) {
      const n = tableCounts[r.id] || 0;
      tables += n;
      if (r.is_active) capacityToday += n * slotsFor(r.open_time, r.close_time).length;
    });

    // Օրերի շարքը
    const days = [];
    for (let i = -6; i <= 7; i++) {
      days.push({ date: todayString(i), confirmed: 0, pending: 0, other: 0 });
    }
    const dayIndex = {};
    days.forEach(function (d, i) { dayIndex[d.date] = i; });

    const hourMap = {};
    const statuses = {};
    STATUSES.forEach(function (s) { statuses[s] = 0; });
    const perRestaurant = {};
    let todayCount = 0;
    let guestsToday = 0;

    rows.forEach(function (b) {
      const day = days[dayIndex[b.booking_date]];
      const active = b.status === 'pending' || b.status === 'confirmed';
      if (b.status === 'confirmed') day.confirmed += 1;
      else if (b.status === 'pending') day.pending += 1;
      else day.other += 1;
      statuses[b.status] += 1;
      if (active) {
        hourMap[b.booking_time] = (hourMap[b.booking_time] || 0) + 1;
        perRestaurant[b.restaurant_id] = (perRestaurant[b.restaurant_id] || 0) + 1;
        if (b.booking_date === today) {
          todayCount += 1;
          guestsToday += b.guests;
        }
      }
    });

    const hours = Object.keys(hourMap).sort().map(function (time) { return { time: time, count: hourMap[time] }; });
    const names = {};
    restaurants.forEach(function (r) { names[r.id] = r.name; });
    const top = Object.keys(perRestaurant)
      .map(function (id) { return { id: Number(id), name: names[id], count: perRestaurant[id] }; })
      .sort(function (a, b) { return b.count - a.count; })
      .slice(0, 6);

    res.json({
      kpis: {
        today: todayCount,
        guestsToday: guestsToday,
        pending: pendingUpcoming,
        upcoming: upcoming,
        occupancyToday: capacityToday ? Math.round((todayCount / capacityToday) * 100) : 0,
        restaurants: restaurants.length,
        tables: tables
      },
      days: days,
      hours: hours,
      statuses: statuses,
      top: top
    });
  });

  return router;
};
