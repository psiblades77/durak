'use strict';
// Реестр игр. Каждая игра: { kind, min, max, create(room, opts), move(room, seat, m, ctx) → текст ошибки | undefined,
// view(room, seat) — что видит место seat (-1 — зритель), bot?(room, seat) → ход бота | null,
// resign?(room, seat), options?(raw) → настройки партии, botDelay? (пауза между ходами бота),
// botReply? (пауза перед ответом бота на ход человека), noResign? }
const durak = require('./durak');
const chess = require('./chess');
const { ttt, c4, rps } = require('./simple');
const memo = require('./memo');
const wd = require('./wd');
const { pk, pt } = require('./party');
const bs = require('./bs');

pk.noResign = true;

const GAMES = { durak, chess, ttt, c4, rps, memo, wd, bs, pk, pt };
const KINDS = Object.keys(GAMES);
const BOT_KINDS = KINDS.filter(k => GAMES[k].bot);

module.exports = { GAMES, KINDS, BOT_KINDS };
