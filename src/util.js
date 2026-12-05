'use strict';
const crypto = require('crypto');

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const pick = arr => arr[(Math.random() * arr.length) | 0];

// Имя игрока: без управляющих символов и разметки, до 16 символов
const clean = s => String(s || '').replace(/[\u0000-\u001F\u007F-\u009F<>&"'`]/g, '').trim().slice(0, 16);
// Свободный текст (чат, слова): без управляющих символов, пробелы схлопнуты
const txt = (s, n) => String(s || '').replace(/[\u0000-\u001F\u007F-\u009F]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
// Токен игрока: 96 случайных бит из криптографического генератора, 16 символов (столько пропускает clean)
const randId = () => crypto.randomBytes(12).toString('base64url');

// Ведро токенов: запас burst, пополняется на rate в секунду. Вызов тратит n, если хватает (true), иначе false
function bucket(burst, rate) {
  let t = burst, at = Date.now();
  return (n = 1) => {
    const now = Date.now();
    t = Math.min(burst, t + ((now - at) / 1000) * rate);
    at = now;
    if (t < n) return false;
    t -= n;
    return true;
  };
}

// Места, занятые игроками (по порядку)
function activeSeats(room) {
  const seats = [];
  for (let i = 0; i < room.ids.length; i++) if (room.ids[i]) seats.push(i);
  return seats;
}

// Следующее занятое место по кругу
function nextSeat(room, seat) {
  const n = room.ids.length;
  for (let step = 1; step <= n; step++) {
    const s = (seat + step) % n;
    if (room.ids[s]) return s;
  }
  return seat;
}

module.exports = { shuffle, pick, clean, txt, randId, bucket, activeSeats, nextSeat };
