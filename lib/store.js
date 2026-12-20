'use strict';

// Ռեստորանների և սեղանների ընդհանուր հարցումները, որոնք օգտագործում են մի քանի route-եր։
// Բոլոր հարցումները պարամետրացված են (?)․ օգտատիրոջ տվյալները երբեք չեն միացվում SQL տեքստին

const { slotsFor, parseFeatures, isPast } = require('./validate');

function createStore(db) {
  const sql = {
    findRestaurant: db.prepare('SELECT * FROM restaurants WHERE id = ?'),
    tablesOf: db.prepare(
      'SELECT id, label, seats, shape, x, y, rotation FROM restaurant_tables ' +
      'WHERE restaurant_id = ? AND archived = 0 ORDER BY id'
    ),
    findTable: db.prepare('SELECT * FROM restaurant_tables WHERE id = ? AND restaurant_id = ?'),
    busyTables: db.prepare(
      'SELECT table_id FROM bookings WHERE restaurant_id = ? AND booking_date = ? AND booking_time = ? ' +
      "AND status IN ('pending', 'confirmed') AND id <> ?"
    ),
    busyOnDate: db.prepare(
      'SELECT restaurant_id, table_id, booking_time FROM bookings WHERE booking_date = ? ' +
      "AND status IN ('pending', 'confirmed') AND id <> ?"
    ),
    ownerEmail: db.prepare('SELECT email FROM users WHERE id = ?')
  };

  // Ռեստորանը (id-ով) կամ null
  function findRestaurant(id) {
    const n = Number(id);
    return Number.isInteger(n) && n > 0 ? sql.findRestaurant.get(n) || null : null;
  }

  function tablesOf(restaurantId) {
    return sql.tablesOf.all(restaurantId);
  }

  function findTable(tableId, restaurantId) {
    const n = Number(tableId);
    return Number.isInteger(n) && n > 0 ? sql.findTable.get(n, restaurantId) || null : null;
  }

  // Զբաղված սեղանների id-ները տվյալ օրը և ժամին (exceptId-ն փոփոխվող ամրագրումն է)
  function busyTableIds(restaurantId, date, time, exceptId) {
    return sql.busyTables.all(restaurantId, date, time, exceptId || 0).map(function (r) { return r.table_id; });
  }

  // Տվյալ օրվա բոլոր զբաղված սեղանները՝ { restaurantId: { '19:00': Set(tableId) } }
  function busyMapForDate(date, exceptId) {
    const map = {};
    sql.busyOnDate.all(date, exceptId || 0).forEach(function (row) {
      const byTime = map[row.restaurant_id] || (map[row.restaurant_id] = {});
      (byTime[row.booking_time] || (byTime[row.booking_time] = new Set())).add(row.table_id);
    });
    return map;
  }

  // Ամեն ժամի ազատ (և guests-ին տեղավորող) սեղանների քանակը տվյալ օրը։ Անցած ժամերը՝ 0
  function freeBySlot(restaurant, tables, date, guests, busyByTime) {
    const result = {};
    slotsFor(restaurant.open_time, restaurant.close_time).forEach(function (time) {
      if (isPast(date, time)) {
        result[time] = 0;
        return;
      }
      const busy = (busyByTime && busyByTime[time]) || new Set();
      result[time] = tables.filter(function (t) {
        return t.seats >= (guests || 1) && !busy.has(t.id);
      }).length;
    });
    return result;
  }

  // Ռեստորանը էջի համար հարմար տեսքով։ withPrivate = true՝ տիրոջ էլ. փոստը (միայն ադմինիստրատորի համար)
  function toClientRestaurant(row, extra) {
    const result = {
      id: row.id,
      name: row.name,
      description: row.description,
      cuisine: row.cuisine,
      city: row.city,
      district: row.district,
      address: row.address,
      phone: row.phone,
      priceLevel: row.price_level,
      openTime: row.open_time,
      closeTime: row.close_time,
      features: parseFeatures(row.features),
      image: row.image_path || null,
      isActive: row.is_active === 1,
      slots: slotsFor(row.open_time, row.close_time)
    };
    if (extra && extra.withOwner) {
      const owner = row.owner_id ? sql.ownerEmail.get(row.owner_id) : null;
      result.ownerEmail = owner ? owner.email : '';
    }
    return Object.assign(result, (extra && extra.fields) || {});
  }

  return { findRestaurant, tablesOf, findTable, busyTableIds, busyMapForDate, freeBySlot, toClientRestaurant };
}

module.exports = { createStore };
