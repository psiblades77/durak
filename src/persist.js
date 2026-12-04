'use strict';
// Комнаты живут в памяти. Чтобы перезапуск сервера (деплой, падение) не обрывал партии,
// состояние сохраняется в файл: при остановке и раз в 20 секунд, если что-то изменилось.
// Путь — ROOMS_FILE (по умолчанию data/rooms.json), PERSIST=0 отключает сохранение.
const fs = require('fs'), path = require('path');

const FILE = path.resolve(process.env.ROOMS_FILE || path.join(__dirname, '..', 'data', 'rooms.json'));
const ENABLED = process.env.PERSIST !== '0';
const MAX_AGE_MS = 30 * 60e3; // комнаты старше получаса после остановки не восстанавливаем

function load() {
  if (!ENABLED) return [];
  try {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return Array.isArray(data.rooms) && Date.now() - data.at < MAX_AGE_MS ? data.rooms : [];
  } catch (_) {
    return [];
  }
}

const payload = rooms => JSON.stringify({ at: Date.now(), rooms });

function saveSync(rooms) {
  if (!ENABLED) return;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE + '.tmp', payload(rooms));
    fs.renameSync(FILE + '.tmp', FILE);
  } catch (e) {
    console.error('[persist] не удалось сохранить комнаты:', e.message);
  }
}

let writing = false;
function save(rooms) {
  if (!ENABLED || writing) return;
  writing = true;
  const data = payload(rooms);
  fs.promises.mkdir(path.dirname(FILE), { recursive: true })
    .then(() => fs.promises.writeFile(FILE + '.tmp', data))
    .then(() => fs.promises.rename(FILE + '.tmp', FILE))
    .catch(e => console.error('[persist] не удалось сохранить комнаты:', e.message))
    .then(() => { writing = false; });
}

module.exports = { load, save, saveSync, FILE, ENABLED, MAX_AGE_MS };
