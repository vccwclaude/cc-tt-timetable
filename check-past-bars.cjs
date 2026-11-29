const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('app.html', 'utf8');
const source = html.slice(html.indexOf('{week.segments.map'));
const expression = source.match(/const isPast = (.*);/)[1];
for (const [end, expected] of [['2026-11-27', true], ['2026-11-29', false], ['2026-12-02', false]]) {
  assert.equal(vm.runInNewContext(expression, {
    last:{dateKey:end}, getKey:()=> '2026-11-29', Date
  }), expected);
}
console.log('Multi-day events turn grey only after their full range ends, not on their final day.');
