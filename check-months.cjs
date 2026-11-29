const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('app.html', 'utf8');
const source = html.match(/const isMonthVisible = .*;/)[0];
const visible = vm.runInNewContext(source + '; isMonthVisible');
for (const day of [1, 29, 30]) {
  const today = new Date(2026, 10, day);
  assert.equal(visible({year:2026, month:8}, today), false);
  assert.equal(visible({year:2026, month:9}, today), true);
  assert.equal(visible({year:2026, month:10}, today), true);
  assert.equal(visible({year:2027, month:0}, today), true);
}
assert.equal(visible({year:2026, month:11}, new Date(2027, 0, 1)), true);
assert.equal(visible({year:2026, month:10}, new Date(2027, 0, 1)), false);
console.log('Previous, current and future month tabs pass, including January rollover.');
