const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {getSeriesMembers, moveCalendarEvents} = vm.runInNewContext(
  fs.readFileSync('calendar-series.js', 'utf8') + '; ({getSeriesMembers, moveCalendarEvents})');
const find = (events, key, idx = 0) => Array.from(getSeriesMembers(events, key, idx), m => [m.dateKey, m.evIdx]);
const piano = {label:'Piano class', time:'10am', color:'grey'};
const earlier = '2026-12-18', first = '2026-12-25', next = '2027-01-01', after = '2027-01-29';
const legacy = {
  [after]: [piano],
  [next]: [{...piano, time:'10:30am'}, {...piano, label:' PIANO   Class ', time:'10:00 AM', color:'pink'}],
  [first]: [piano],
  '2026-12-29': [piano],
  '2027-03-05': [piano],
  '2027-03-12': [piano],
  '2027-26-11': [piano],
};
assert.deepEqual(find(legacy, next, 1), [[first,0], [next,1], [after,0]]);
assert.deepEqual(find(legacy, '2027-03-05'), [['2027-03-05',0], ['2027-03-12',0]]);
assert.deepEqual(find(legacy, next), []);
assert.deepEqual(find(legacy, '2027-26-11'), []);
assert.deepEqual(find({[earlier]:[piano], [next]:[piano]}, earlier), []);
assert.deepEqual(find({...legacy, [first]:[piano,piano]}, first), []);
assert.deepEqual(find({...legacy, [after]:[piano,piano]}, first), [[first,0], [next,1]]);
const withBars = {...legacy, [earlier]:[piano], '2026-12-17':[piano], [after]:[{...piano, rangeId:'range'}]};
assert.deepEqual(find(withBars, earlier), []);
assert.deepEqual(find(withBars, after), []);
assert.deepEqual(find(withBars, first), [[first,0], [next,1]]);
const series = {...piano, seriesId:'a'};
const explicit = {
  ...legacy, [first]:[series], [after]:[{...series, seriesId:'b'}],
  [earlier]:[{...series, rangeId:'range'}], '2027-04-05':[{...series, label:'Recital', time:'9pm'}],
};
assert.deepEqual(find(explicit, first), [[first,0], ['2027-04-05',0]]);
assert.deepEqual(find(explicit, after), []);
assert.deepEqual(find(explicit, next, 1), []);
assert.deepEqual(find(explicit, '2027-01-02'), []);
console.log('Weekly series handle exact IDs, holiday gaps, title/time variants, bars and ambiguous duplicates.');

const other = {label:'Lunch'};
const original = {[first]:[series], [next]:[other, {...series, note:'Bring book'}]};
const all = getSeriesMembers(original, first, 0);
const move = (events, members, target, source = first) =>
  moveCalendarEvents(events, members, source, target, earlier, after);
const single = move(original, [all[0]], next);
assert.equal(single[first], undefined);
assert.deepEqual({...single[next][2]}, piano);
assert.equal(single[next][1].seriesId, 'a');
const shifted = move(original, all, next);
assert.equal(shifted[first], undefined);
assert.deepEqual(Array.from(shifted[next], item => ({...item})), [other, series]);
assert.equal(shifted['2027-01-08'][0].note, 'Bring book');
assert.equal(shifted['2027-01-08'][0].seriesId, 'a');
assert.equal(original[first][0], series);
assert.equal(original[next][1].note, 'Bring book');
const old = {[first]:[piano], [next]:[piano]};
const legacyShift = move(old, getSeriesMembers(old, next, 0), first, next);
assert.ok(legacyShift[earlier][0].seriesId);
assert.equal(legacyShift[earlier][0].seriesId, legacyShift[first][0].seriesId);
for (const [members, target, source] of [
  [all, first], [all, after], [all, earlier, next], [all, '2027-02-30'],
  [all, next, earlier], [[], next], [[all[0], all[0]], next],
  [[all[0], {dateKey:next, evIdx:9}], next], [[all[0], {dateKey:next, evIdx:0}], next],
]) assert.equal(move(original, members, target, source), original);
console.log('One-off and series moves preserve other entries, handle overlaps and reject invalid moves atomically.');
