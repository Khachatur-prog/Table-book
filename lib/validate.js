'use strict';

// Ընդհանուր ստուգումներ և ամսաթվի/ժամի օգնականներ (սերվերի տեղական ժամով)

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[0-9+ -]+$/;            // գրանցման հեռախոս՝ թվանշաններ, +, բացատ և գծիկ
const BOOKING_PHONE_RE = /^[+0-9\s()-]+$/; // ամրագրման հեռախոս՝ նաև փակագծեր
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_RE = /^([01]\d|2[0-4]):00$/;     // ամբողջ ժամ՝ 00:00 … 24:00

const STATUSES = ['pending', 'confirmed', 'rejected', 'cancelled'];
const ACTIVE_STATUSES = ['pending', 'confirmed']; // միայն սրանք են զբաղեցնում սեղանը
const FEATURES = ['terrace', 'wifi', 'parking', 'kids', 'live_music', 'vegan'];
const SHAPES = ['round', 'square', 'rect'];

// Վերադարձնում է արժեքը, եթե այն տեքստ է, հակառակ դեպքում՝ դատարկ տող
function asText(value) {
  return typeof value === 'string' ? value : '';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function isValidEmail(email) {
  return email.length <= 254 && EMAIL_RE.test(email);
}

function isValidPhone(phone) {
  if (!PHONE_RE.test(phone)) return false;
  const digits = phone.replace(/\D/g, '').length;
  return digits >= 8 && digits <= 15;
}

function isValidBookingPhone(phone) {
  if (!BOOKING_PHONE_RE.test(phone)) return false;
  const digits = phone.replace(/\D/g, '').length;
  return digits >= 8 && digits <= 15;
}

function todayString(offsetDays) {
  const d = new Date();
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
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

function isValidHour(value) {
  return HOUR_RE.test(value);
}

// Ռեստորանի ժամային սլոտները՝ բացվելուց մինչև փակվելուց մեկ ժամ առաջ (օր.՝ 10:00 … 21:00)
function slotsFor(openTime, closeTime) {
  const open = parseInt(openTime, 10);
  const close = parseInt(closeTime, 10);
  const slots = [];
  for (let h = open; h < close; h++) slots.push(pad2(h) + ':00');
  return slots;
}

// JSON-ով պահված հարմարությունների ցուցակը (սխալ արժեքների դեպքում՝ դատարկ)
function parseFeatures(text) {
  try {
    const list = JSON.parse(text || '[]');
    return Array.isArray(list) ? list.filter(function (f) { return FEATURES.includes(f); }) : [];
  } catch (e) {
    return [];
  }
}

module.exports = {
  STATUSES, ACTIVE_STATUSES, FEATURES, SHAPES,
  asText, pad2, isValidEmail, isValidPhone, isValidBookingPhone,
  todayString, nowTimeString, isValidDate, isPast, isValidHour, slotsFor, parseFeatures
};
