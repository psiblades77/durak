'use strict';
// Мини-фреймворк для тестов: без зависимостей
let failed = 0, passed = 0;

function check(name, cond, extra) {
  if (cond) passed++;
  else failed++;
  console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(extra)));
}

function done() {
  console.log(failed ? `\n${failed} FAILED, ${passed} passed` : `\nALL PASSED (${passed})`);
  process.exit(failed ? 1 : 0);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

module.exports = { check, done, sleep };
