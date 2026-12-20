'use strict';

// Դեմո ռեստորաններ՝ ֆիլտրերը և սրահի սխեման փորձելու համար։
// Օգտագործում․  npm run seed
// Ավելացնում է ռեստորանները միայն այն դեպքում, եթե բազայում դեռ չկա այս անուններով ռեստորան։

const path = require('node:path');

try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch (err) {
  // .env ֆայլ չկա․ կօգտագործենք լռելյայն բազան
}

const { openDatabase } = require('../db/database');

// Սեղանների դասավորություններ՝ [label, seats, shape, x, y, rotation]
const LAYOUTS = {
  salon: [
    ['1', 2, 'round', 14, 22, 0], ['2', 2, 'round', 30, 22, 0], ['3', 2, 'round', 46, 22, 0],
    ['4', 4, 'square', 14, 52, 0], ['5', 4, 'square', 32, 52, 0], ['6', 4, 'square', 50, 52, 0],
    ['7', 6, 'rect', 76, 28, 90], ['8', 8, 'rect', 76, 72, 0], ['9', 2, 'round', 14, 82, 0],
    ['10', 4, 'square', 36, 82, 0]
  ],
  intimate: [
    ['A1', 2, 'round', 18, 25, 0], ['A2', 2, 'round', 40, 25, 0], ['A3', 2, 'round', 62, 25, 0],
    ['B1', 4, 'round', 25, 62, 0], ['B2', 4, 'round', 52, 62, 0], ['C1', 6, 'rect', 82, 50, 90]
  ],
  terrace: [
    ['T1', 4, 'square', 15, 25, 0], ['T2', 4, 'square', 35, 25, 0], ['T3', 4, 'square', 55, 25, 0],
    ['T4', 2, 'round', 78, 25, 0], ['T5', 6, 'rect', 25, 70, 0], ['T6', 6, 'rect', 60, 70, 0],
    ['T7', 2, 'round', 85, 70, 0]
  ],
  hall: [
    ['1', 8, 'rect', 25, 25, 0], ['2', 8, 'rect', 65, 25, 0], ['3', 10, 'rect', 45, 55, 0],
    ['4', 4, 'round', 15, 82, 0], ['5', 4, 'round', 40, 82, 0], ['6', 4, 'round', 65, 82, 0],
    ['7', 2, 'round', 88, 82, 0]
  ]
};

const RESTAURANTS = [
  {
    name: 'Ararat Grand Salon', cuisine: 'Հայկական', city: 'Երևան', district: 'Կենտրոն',
    address: 'Աբովյան 12', price: 3, open: '12:00', close: '23:00', layout: 'salon',
    features: ['live_music', 'wifi', 'parking'],
    description: 'Ժամանակակից հայկական խոհանոց՝ դասական բաղադրատոմսերի նոր ընթերցմամբ, կենդանի դաշնամուրով։'
  },
  {
    name: 'Maison Lumière', cuisine: 'Ֆրանսիական', city: 'Երևան', district: 'Կենտրոն',
    address: 'Թումանյան 5', price: 3, open: '18:00', close: '24:00', layout: 'intimate',
    features: ['wifi'],
    description: 'Ինտիմ սրահ, համտեսի մենյու 7 ուտեստով և գինու ընտրանի սոմելիեից։'
  },
  {
    name: 'Trattoria Verde', cuisine: 'Իտալական', city: 'Երևան', district: 'Արաբկիր',
    address: 'Կոմիտաս 30', price: 2, open: '11:00', close: '23:00', layout: 'terrace',
    features: ['terrace', 'kids', 'vegan', 'wifi'],
    description: 'Թարմ պաստա, փայտի վառարանի պիցցա և ամառային տեռաս։'
  },
  {
    name: 'Sakura Garden', cuisine: 'Ճապոնական', city: 'Երևան', district: 'Կենտրոն',
    address: 'Սայաթ-Նովա 18', price: 3, open: '12:00', close: '23:00', layout: 'intimate',
    features: ['vegan', 'wifi'],
    description: 'Օմակասե բար, սուշի և ճապոնական թեյի արարողություն։'
  },
  {
    name: 'Old Yerevan Tavern', cuisine: 'Հայկական', city: 'Երևան', district: 'Քանաքեռ-Զեյթուն',
    address: 'Դավիթ Անհաղթի 7', price: 1, open: '10:00', close: '22:00', layout: 'hall',
    features: ['kids', 'parking', 'live_music'],
    description: 'Ընտանեկան պանդոկ՝ խորովածով, լավաշով և ժողովրդական երաժշտությամբ։'
  },
  {
    name: 'Brew & Crumb', cuisine: 'Սրճարան', city: 'Երևան', district: 'Արաբկիր',
    address: 'Բաղրամյան 44', price: 1, open: '09:00', close: '21:00', layout: 'salon',
    features: ['wifi', 'terrace', 'vegan'],
    description: 'Սպեշլթի սուրճ, թարմ թխվածք և հանգիստ անկյուններ աշխատելու համար։'
  },
  {
    name: 'Lake View Dilijan', cuisine: 'Եվրոպական', city: 'Դիլիջան', district: 'Կենտրոն',
    address: 'Մյասնիկյան 3', price: 2, open: '12:00', close: '22:00', layout: 'terrace',
    features: ['terrace', 'parking', 'kids'],
    description: 'Տեռաս անտառի և լճի տեսարանով, սեզոնային մենյու տեղական մթերքներից։'
  },
  {
    name: 'Spice Route', cuisine: 'Ասիական', city: 'Գյումրի', district: 'Կենտրոն',
    address: 'Ռիժկովի 21', price: 2, open: '12:00', close: '23:00', layout: 'hall',
    features: ['vegan', 'wifi'],
    description: 'Հնդկական, թայական և վիետնամական համեր մեկ սեղանի շուրջ։'
  }
];

const { db } = openDatabase();

const exists = db.prepare('SELECT 1 FROM restaurants WHERE name = ?');
const insertRestaurant = db.prepare(
  'INSERT INTO restaurants (name, description, cuisine, city, district, address, phone, price_level, ' +
  'open_time, close_time, features) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
);
const insertTable = db.prepare(
  'INSERT INTO restaurant_tables (restaurant_id, label, seats, shape, x, y, rotation) VALUES (?, ?, ?, ?, ?, ?, ?)'
);

let added = 0;
db.exec('BEGIN');
try {
  RESTAURANTS.forEach(function (r, index) {
    if (exists.get(r.name)) return;
    const phone = '+374 10 ' + String(500100 + index * 111);
    const result = insertRestaurant.run(r.name, r.description, r.cuisine, r.city, r.district, r.address, phone,
      r.price, r.open, r.close, JSON.stringify(r.features));
    const restaurantId = Number(result.lastInsertRowid);
    LAYOUTS[r.layout].forEach(function (t) {
      insertTable.run(restaurantId, t[0], t[1], t[2], t[3], t[4], t[5]);
    });
    added += 1;
  });
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}

console.log(added ? 'Ավելացվեց ' + added + ' դեմո ռեստորան։' : 'Դեմո ռեստորաններն արդեն կան։');
db.close();
