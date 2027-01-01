const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('app.html', 'utf8');
const between = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
const dates = between('function getKey(', 'function parseTime(') + between('function getCalendarDays(', 'const COLOR_OPTIONS');
const finish = html.match(/const finishRange = \(\) => \{[\s\S]*?\n    \};/)[0];
const selection = between('const selectedKey =', '  useEffect(');
const clickHandlers = between('const handleRangeStart =', 'const openEditEvent =');
const open = html.match(/<button onClick=\{\(\) => \{([^\n]+)\}\} style=\{\{[^\n]+>\+ Add Event/)[1];
const add = between('const addEvent =', 'const addRecurring =');

// Run the calendar's handlers with local state in place of React and Firebase.
function calendar(selectedEvent = null) {
  const noop = () => {};
  const state = {
    rangeDrag:null, resizeDrag:null, selectedRange:null, rangeDragged:{current:false}, opened:false,
    selectedEvent, selectedDate:selectedEvent ? new Date(selectedEvent.dateKey + 'T00:00:00') : null,
    events:{}, newLabel:'Class', newTime:'', newColor:'blue',
    setRangeDrag:value => { state.rangeDrag = value; },
    setSelectedRange:value => { state.selectedRange = value; },
    setSelectedDate:value => { state.selectedDate = value; },
    setSelectedEvent:value => { state.selectedEvent = value; },
    setNewLabel:noop, setNewTime:noop, setNewColor:noop,
    setNewDate:value => { state.newDate = value; }, setNewEndDate:value => { state.newEndDate = value; },
    setShowAddEvent:value => { state.opened = value; }, updateEvents:value => { state.events = value; }
  };
  const run = (code, extra) => vm.runInNewContext(dates + '(() => {' + code + '})()', {...state, ...extra});
  const extendSelection = run('return extendSelection;');
  return {
    selectFriday(year, month) {
      run(selection + `selectWeekday(weekdayRange(getCalendarDays(${year}, ${month - 1}), 5));`);
    },
    dragDates(start, ...path) {
      state.rangeDrag = path.reduce(extendSelection, {start, end:start});
      state.rangeDragged.current = true;
      run(finish + 'finishRange();');
    },
    click(key, modifiers = {}) {
      const e = {button:0, isPrimary:true, currentTarget:{setPointerCapture:noop}, ...modifiers};
      // Pointerdown must not clear a selection before the modified click can extend it.
      run(selection + clickHandlers + 'handleRangeStart(e, key);', {e, key});
      if (state.rangeDrag) run(finish + 'finishRange();');
      run(selection + clickHandlers + 'handleDateClick(e, new Date(key + "T00:00:00"));', {e, key});
      assert.equal(state.opened, false, 'Clicking a date must not open Add Event');
    },
    verifySelection(expected) {
      const keys = run(selection + 'return selectedKey ? [selectedKey, ...highlightedDates] : highlightedDates;');
      assert.deepEqual(Array.from(keys), expected);
    },
    verifyAdd(expected, separate) {
      assert.equal(state.opened, false, 'Selecting dates must not open Add Event');
      this.verifySelection(expected);
      run(selection + open);
      assert.equal(state.opened, true);
      assert.equal(state.newDate, expected[0]);
      assert.equal(state.newEndDate, expected.at(-1));
      run(selection + add + 'addEvent();');
      assert.deepEqual(Object.keys(state.events), expected);
      assert.equal(state.selectedRange, null);
      for (const key of expected) {
        assert.equal(state.events[key].length, 1);
        const [event] = state.events[key];
        assert.equal(event.label, 'Class');
        if (separate) {
          assert.equal(event.rangeId, undefined);
        } else {
          assert.ok(event.rangeId);
          assert.equal(event.rangeId, state.events[expected[0]][0].rangeId);
          assert.equal(event.rangeStart, expected[0]);
          assert.equal(event.rangeEnd, expected.at(-1));
        }
      }
    }
  };
}

const four = calendar();
four.selectFriday(2026, 11);
four.verifyAdd(['2026-11-06', '2026-11-13', '2026-11-20', '2026-11-27'], true);
const five = calendar();
five.selectFriday(2027, 1);
five.verifyAdd(['2027-01-01', '2027-01-08', '2027-01-15', '2027-01-22', '2027-01-29'], true);
const vertical = calendar();
vertical.dragDates('2026-11-20', '2026-11-13', '2026-11-06');
vertical.verifyAdd(['2026-11-06', '2026-11-13', '2026-11-20'], true);
const horizontal = calendar();
horizontal.dragDates('2026-11-20', '2026-11-16');
horizontal.verifyAdd(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'], false);
const across = calendar();
across.dragDates('2026-11-20', '2026-11-19', '2026-11-13');
across.verifyAdd(['2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16',
  '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'], false);
const ctrl = {ctrlKey:true};
const fromEvent = calendar({dateKey:'2026-11-01', evIdx:0});
fromEvent.click('2026-11-04', ctrl);
fromEvent.verifySelection(['2026-11-04']);
fromEvent.click('2026-11-16', ctrl);
fromEvent.verifyAdd(['2026-11-04', '2026-11-16'], true);
const custom = calendar();
custom.click('2026-11-18');
custom.click('2026-11-23', ctrl);
custom.verifySelection(['2026-11-18', '2026-11-23']);
custom.click('2026-11-02', ctrl);
custom.verifySelection(['2026-11-02', '2026-11-18', '2026-11-23']);
custom.click('2026-11-18', ctrl);
custom.verifyAdd(['2026-11-02', '2026-11-23'], true);
const toggle = calendar();
toggle.click('2026-11-10', ctrl);
toggle.click('2026-11-20', {metaKey:true});
toggle.verifySelection(['2026-11-10', '2026-11-20']);
toggle.click('2026-11-10', ctrl);
toggle.verifySelection(['2026-11-20']);
toggle.click('2026-11-20', ctrl);
toggle.verifySelection([]);
const replace = calendar();
replace.click('2026-11-03', ctrl);
replace.click('2026-11-05', ctrl);
replace.click('2026-11-12');
replace.verifyAdd(['2026-11-12'], true);
const editedFriday = calendar();
editedFriday.selectFriday(2026, 11);
editedFriday.click('2026-11-13', ctrl);
editedFriday.verifyAdd(['2026-11-06', '2026-11-20', '2026-11-27'], true);
const editedRange = calendar();
editedRange.dragDates('2026-11-09', '2026-11-12');
editedRange.click('2026-11-11', ctrl);
editedRange.verifyAdd(['2026-11-09', '2026-11-10', '2026-11-12'], true);
console.log('Weekday headers, drags and Ctrl/Command-click highlight and add the correct dates.');
