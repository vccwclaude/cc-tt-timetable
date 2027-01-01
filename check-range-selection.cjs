const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('app.html', 'utf8');
const between = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
const dates = between('function getKey(', 'function parseTime(') + between('function getCalendarDays(', 'const COLOR_OPTIONS');
const finish = html.match(/const finishRange = \(\) => \{[\s\S]*?\n    \};/)[0];
const selection = between('const activeRange =', '  useEffect(');
const open = html.match(/<button onClick=\{\(\) => \{([^\n]+)\}\} style=\{\{[^\n]+>\+ Add Event/)[1];
const add = between('const addEvent =', 'const addRecurring =');

// Run the calendar's handlers with local state in place of React and Firebase.
function calendar() {
  const noop = () => {};
  const state = {
    rangeDrag:null, resizeDrag:null, selectedRange:null, rangeDragged:{current:false}, opened:false,
    events:{}, newLabel:'Class', newTime:'', newColor:'blue',
    setRangeDrag:value => { state.rangeDrag = value; },
    setSelectedRange:value => { state.selectedRange = value; },
    setSelectedDate:noop, setSelectedEvent:noop, setNewLabel:noop, setNewTime:noop, setNewColor:noop,
    setNewDate:value => { state.newDate = value; }, setNewEndDate:value => { state.newEndDate = value; },
    setShowAddEvent:value => { state.opened = value; }, updateEvents:value => { state.events = value; }
  };
  const run = code => vm.runInNewContext(dates + '(() => {' + code + '})()', {...state});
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
    verifyAdd(expected, weekly) {
      assert.equal(state.opened, false, 'Selecting dates must not open Add Event');
      assert.deepEqual(Array.from(run(selection + 'return highlightedDates;')), expected);
      run(open);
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
        if (weekly) {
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
console.log('Weekday headers, vertical drags and continuous ranges highlight and add the correct dates.');
