const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(require('node:path').join(__dirname, file), 'utf8');
const html = read('app.html');
const between = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
const plain = value => JSON.parse(JSON.stringify(value));

// Run the component up to its first JSX helper, including the real listener and save effects.
const source = read('calendar-series.js') + between('function getKey(', 'const COLOR_OPTIONS') +
  between('function buildCalendarWeeks(', 'function summarizeUpdates(') +
  between('function stampEventUpdates(', 'function parseTextToEvents(') +
  between('function CCCalendar()', 'const resizeEdge =') +
  between('const handleRangeStart =', '// Parse handler') + `
    return {events, hasUnsaved, saveChanges, handleDragStart, handleDrop, handleDateClick,
      selectEvent, seriesChoice, chooseScope, isEventSelected, setEditLabel, saveEditEvent, deleteEditEvent,
      setSelectedDate, setSelectedEvent, setSelectedRange, setShowAddEvent, setEditInfo,
      setSeriesChoice, selectFridays: () => selectWeekday(weekdayRange(days, 5))};
  }
  CCCalendar;`;

const classInfo = {label:'Piano', time:'9am', color:'blue'};
const trip = {...classInfo, rangeId:'original', rangeStart:'2026-11-01', rangeEnd:'2026-11-02', updatedAt:1};
const other = {label:'Lunch', time:'12pm', color:'red', updatedAt:2};
const initial = {
  '2026-11-01':[trip], '2026-11-02':[trip],
  '2026-11-03':[{...classInfo, seriesId:'old-series', updatedAt:3}],
  '2026-11-04':[{label:'Move me', color:'green', updatedAt:4}],
  '2026-11-06':[other]
};

function calendar() {
  const hooks = [], listeners = new Map();
  let index, snapshot, app;
  const ref = {
    on(type, callback) { snapshot = data => callback({val:() => data}); },
    set(data) {
      // The local Firebase echo arrives before the write promise resolves.
      snapshot(Object.fromEntries(Object.entries(plain(data)).reverse()));
      return Promise.resolve();
    }
  };
  const render = vm.runInNewContext(source, {
    INITIAL_EVENTS:{}, MONTHS:[{year:2026, month:10}], isMonthFullyPast:() => false,
    db:{ref:() => ref}, setTimeout() {}, clearTimeout() {}, React:{useMemo:fn => fn()},
    window:{
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener:(type, fn) => listeners.get(type)?.delete(fn)
    },
    useState(value) {
      const i = index++;
      if (!(i in hooks)) hooks[i] = typeof value === 'function' ? value() : value;
      return [hooks[i], next => { hooks[i] = typeof next === 'function' ? next(hooks[i]) : next; }];
    },
    useRef(value) { return hooks[index++] ??= {current:value}; },
    useEffect(effect, deps) {
      const i = index++;
      if (hooks[i] && deps.every((d, n) => d === hooks[i].deps[n])) return;
      hooks[i]?.cleanup?.();
      hooks[i] = {deps, cleanup:effect()};
    }
  });
  function act(change) {
    change?.(app);
    index = 0;
    app = render();
    return app;
  }
  function dispatch(type, extra = {}, handled = true) {
    let text;
    const e = {target:{tagName:'DIV'}, ctrlKey:true, key:'z', defaultPrevented:false,
      preventDefault() { this.defaultPrevented = true; },
      clipboardData:{setData(format, value) { assert.equal(format, 'text/plain'); text = value; }}, ...extra};
    act(() => listeners.get(type)?.forEach(handler => handler(e)));
    assert.equal(e.defaultPrevented, handled, type + ' on ' + e.target.tagName);
    return text;
  }
  act();
  act(() => snapshot(plain(initial)));
  return {
    act, dispatch, remote:data => act(() => snapshot(data)),
    get events() { return plain(app.events); },
    copy(dateKey) {
      act(a => { a.setSelectedEvent({dateKey, evIdx:0}); a.setSelectedDate(new Date(dateKey + 'T12:00:00')); });
      assert.equal(dispatch('copy'), 'Piano');
    },
    move() {
      act(a => a.handleDragStart({dataTransfer:{setData() {}}}, '2026-11-04', 0));
      act(a => a.handleDrop({preventDefault() {}}, '2026-11-06'));
    }
  };
}

function checkBatch(sourceKey, select, keys) {
  const c = calendar();
  c.move();
  const moved = c.events;
  assert.equal(moved['2026-11-04'], undefined);
  assert.equal(moved['2026-11-06'][1].label, 'Move me');
  c.copy(sourceKey);
  select(c);
  c.dispatch('paste');
  const after = c.events;
  const seriesId = after[keys[0]].at(-1).seriesId;
  assert.ok(seriesId && seriesId !== 'old-series');
  for (const key of keys) {
    const {updatedAt, ...copy} = after[key].pop();
    assert.ok(updatedAt > 4);
    assert.deepEqual(copy, {...classInfo, seriesId});
    if (!after[key].length) delete after[key];
  }
  assert.deepEqual(after, moved, 'No unrelated changes or extra dates');
  c.dispatch('keydown');
  assert.deepEqual(c.events, moved, 'One Ctrl+Z undoes the entire paste');
  c.dispatch('keydown');
  assert.deepEqual(c.events, initial, 'A second Ctrl+Z undoes the move');
  assert.equal(c.act().hasUnsaved, false);
}

checkBatch('2026-11-01', c => {
  for (const key of ['2026-11-19', '2026-11-06', '2026-11-11'])
    c.act(a => a.handleDateClick({ctrlKey:true}, new Date(key + 'T12:00:00')));
}, ['2026-11-06', '2026-11-11', '2026-11-19']);
checkBatch('2026-11-03', c => c.act(a => a.selectFridays()),
  ['2026-11-06', '2026-11-13', '2026-11-20', '2026-11-27']);
checkBatch('2026-11-03', c => c.act(a => {
  a.setSelectedDate(null);
  a.setSelectedRange({start:'2026-11-05', end:'2026-11-07'});
}), ['2026-11-05', '2026-11-06', '2026-11-07']);

// A single paste cannot hide a stale seriesId behind the new batch's identifier.
for (const sourceKey of ['2026-11-01', '2026-11-03']) {
  const c = calendar();
  c.copy(sourceKey);
  c.act(a => a.handleDateClick({}, new Date('2026-11-06T12:00:00')));
  c.dispatch('paste');
  const {updatedAt, ...copy} = c.events['2026-11-06'][1];
  assert.ok(updatedAt > 4);
  assert.deepEqual(copy, classInfo);
}

const guarded = calendar();
guarded.move();
const moved = guarded.events;
guarded.copy('2026-11-03');
function ignoreShortcuts(extra) {
  for (const type of ['copy', 'paste', 'keydown']) guarded.dispatch(type, extra, false);
  assert.deepEqual(guarded.events, moved);
}
for (const target of [{tagName:'INPUT'}, {tagName:'TEXTAREA'}, {tagName:'SELECT'}, {isContentEditable:true}])
  ignoreShortcuts({target});
for (const setter of ['setShowAddEvent', 'setEditInfo', 'setSeriesChoice']) {
  guarded.act(a => a[setter](true));
  ignoreShortcuts({});
  guarded.act(a => a[setter](null));
}
for (const extra of [{shiftKey:true}, {altKey:true}, {isComposing:true}, {ctrlKey:false}, {key:'y'}])
  guarded.dispatch('keydown', extra, false);
guarded.dispatch('keydown', {ctrlKey:false, metaKey:true});
assert.deepEqual(guarded.events, initial);

// Four old weekly entries, a different lesson at the same time, and a one-off color.
const weekly = calendar();
const dates = ['2026-11-04','2026-11-11','2026-11-18','2026-11-25'];
const lessons = Object.fromEntries(dates.map(key => [key, [classInfo]]));
lessons[dates[1]] = [other, {...classInfo, color:'green'}];
weekly.remote(lessons);
const choose = whole => {
  const prompt = weekly.act(a => a.selectEvent(dates[1], 1, true));
  assert.equal(prompt.seriesChoice.members.length, 4);
  weekly.act(a => a.chooseScope(whole));
  assert.equal(weekly.act().isEventSelected(dates[0], 0), whole);
  assert.equal(weekly.act().isEventSelected(dates[1], 0), false);
};
for (const whole of [false, true]) {
  choose(whole);
  weekly.act(a => a.setEditLabel('New title'));
  weekly.act(a => a.saveEditEvent());
  for (const key of dates) {
    const entry = weekly.events[key].at(-1);
    assert.equal(entry.label, whole || key === dates[1] ? 'New title' : 'Piano');
    assert.equal(entry.color, lessons[key].at(-1).color);
  }
  weekly.dispatch('keydown');
  assert.deepEqual(weekly.events, lessons);
  choose(whole);
  weekly.act(a => a.deleteEditEvent());
  assert.deepEqual(weekly.events, {...(whole ? {} : lessons), [dates[1]]:[other]});
  weekly.dispatch('keydown');
  assert.deepEqual(weekly.events, lessons);
}

async function checkSync() {
  const c = calendar();
  c.move();
  c.act(a => a.saveChanges());
  await Promise.resolve();
  assert.equal(c.act().hasUnsaved, false);
  c.dispatch('keydown');
  assert.deepEqual(c.events, initial, 'The local save echo retains undo history');
  assert.equal(c.act().hasUnsaved, true);
  c.move();
  const remote = {'2026-11-08':[other]};
  c.remote(remote);
  c.dispatch('keydown');
  assert.deepEqual(c.events, remote, 'Undo cannot overwrite a newer remote calendar');
  assert.equal(c.act().hasUnsaved, false);

  const racing = calendar();
  racing.move();
  racing.act(a => a.saveChanges());
  racing.dispatch('keydown');
  await Promise.resolve();
  assert.equal(racing.act().hasUnsaved, true, 'Undo during a save is still a local change');
  assert.deepEqual(racing.events, initial);
}
checkSync().then(() => console.log('Calendar copy, paste, undo and sync checks passed.'));
