'use strict';
// npm test — запускает все тесты по очереди. Браузерные тесты: npm run test:ui (нужен puppeteer-core)
const { spawnSync } = require('child_process');
const path = require('path');

const files = ['rules.test.js', 'protocol.test.js'];
let failed = 0;
for (const f of files) {
  console.log(`\n▶ ${f}`);
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit' });
  if (r.status !== 0) failed++;
}
console.log(failed ? `\n✖ упало наборов: ${failed}` : '\n✔ все тесты прошли');
process.exit(failed ? 1 : 0);
