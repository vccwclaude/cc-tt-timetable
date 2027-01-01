const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('app.html', 'utf8');
const dates = html.slice(html.indexOf('function getKey('), html.indexOf('function parseTime('));
const resize = vm.runInNewContext(dates + fs.readFileSync('calendar-resize.js', 'utf8') +
  '; (events, members, edge, key) => resizeEventDates(events, members, edge, key, getDateKeysBetween)');

const first = '2026-12-31', middle = '2027-01-01', last = '2027-01-02';
const trip = {label:'Trip', color:'blue', time:'9am', note:'Tickets'};
const other = {label:'Concert', color:'red'};
const events = {[first]:[other, trip], [middle]:[other]};
const one = [{dateKey:first, evIdx:1}];
const expanded = resize(events, one, 'end', last);
assert.deepEqual(events, {[first]:[other, trip], [middle]:[other]});
assert.equal(expanded[first][0], other);
assert.equal(expanded[middle][0], other);
const members = [first, middle, last].map((dateKey, i) => ({dateKey, evIdx:i === 2 ? 0 : 1}));
const id = expanded[first][1].rangeId;
assert.ok(id);
for (const {dateKey, evIdx} of members) {
  assert.deepEqual({...expanded[dateKey][evIdx]}, {...trip, rangeId:id, rangeStart:first, rangeEnd:last});
}
const shortened = resize(expanded, members, 'start', middle);
assert.deepEqual([...shortened[first]], [other]);
assert.equal(shortened[last][0].rangeStart, middle);
assert.equal(shortened[last][0].rangeId, id);
const collapsed = resize(shortened, members.slice(1), 'end', middle);
assert.ok(!(last in collapsed));
assert.deepEqual({...collapsed[middle][1]}, trip);
assert.equal(expanded[last][0].rangeStart, first);
const legacy = {[middle]:[trip], [last]:[{...trip, note:'Day two'}]};
const pair = [middle,last].map(dateKey => ({dateKey, evIdx:0}));
const earlier = resize(legacy, pair, 'start', first);
assert.equal(earlier[last][0].note, 'Day two');
assert.equal(earlier[first][0].rangeId, earlier[last][0].rangeId);
assert.equal(earlier[first][0].rangeStart, first);
assert.equal(earlier[first][0].rangeEnd, last);
for (const [edge, target] of [['end', last], ['end', '2026-12-30'], ['start', '2027-01-03'],
  ['start', '2026-02-30'], ['end', null], ['wrong', middle]]) {
  assert.equal(resize(expanded, members, edge, target), expanded);
}
assert.equal(resize(expanded, [members[0], members[2]], 'end', middle), expanded);
assert.equal(resize(expanded, [{dateKey:first, evIdx:9}], 'end', last), expanded);
console.log('Resizing keeps other entries and metadata, handles cross-year spans, and rejects invalid drops.');
