const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require('node:path').join(__dirname, 'app.html'), 'utf8');
const source = html.match(/function watchEventHold\([\s\S]*?\n\}/)[0];

function press(options = {}, draggable = true) {
  const window = new EventTarget();
  const chip = {draggable, contains:target => target === chip};
  const timers = new Map();
  let now = 0, opened = 0;
  const watch = vm.runInNewContext('(' + source + ')', {
    window, AbortController,
    setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); }
  });
  const pointer = {pointerType:'touch', pointerId:1, isPrimary:true, button:0, clientX:10, clientY:10, ...options};
  const cancel = watch({...pointer, currentTarget:chip}, () => opened++);
  return {
    window, chip, cancel, get opened() { return opened; },
    tick(ms) {
      now += ms;
      for (const [fn, due] of timers) if (due <= now) { timers.delete(fn); fn(); }
    },
    // Model capture at window, including events originating in the newly opened dialog.
    send(type, fields = {}, target = chip) {
      const event = Object.assign(new Event(type, {cancelable:true}), pointer, {detail:1}, fields);
      Object.defineProperty(event, 'target', {value:target});
      const allowed = window.dispatchEvent(event);
      if (type === 'click') assert.equal(event.cancelBubble, !allowed, 'Blocked clicks must not reach React');
      return allowed;
    }
  };
}

const dialog = {};
for (const onDialog of [true, false]) {
  const hold = press();
  assert.equal(hold.chip.draggable, false);
  hold.send('pointermove', {clientX:16, clientY:18}); // ten pixels of finger jitter
  hold.send('blur'); // An element losing focus is not a window blur.
  hold.send('pointerup', {pointerId:2});
  hold.tick(499);
  assert.equal(hold.opened, 0);
  hold.tick(1);
  assert.equal(hold.opened, 1);
  assert.equal(hold.send('contextmenu'), false);
  assert.equal(hold.send('contextmenu', {}, dialog), true);
  hold.send('pointerup');
  hold.send('lostpointercapture');
  assert.equal(hold.send('click', {detail:0}, dialog), true, 'Keyboard activation stays available');
  assert.equal(hold.send('click', {}, onDialog ? dialog : hold.chip), false, 'Block the release click');
  assert.equal(hold.send('click', {}, dialog), true, 'Only one click is blocked');
  assert.equal(hold.chip.draggable, true);
  hold.tick(1000);
  assert.equal(hold.opened, 1);
}

for (const [type, fields] of [
  ['pointerup'], ['pointermove', {clientX:18, clientY:18}], ['pointerdown', {pointerId:2, isPrimary:false}],
  ['pointercancel'], ['lostpointercapture'], ['scroll'], ['blur'], ['cleanup']
]) {
  const tap = press();
  tap.tick(250);
  if (type === 'cleanup') tap.cancel();
  else tap.send(type, fields, type === 'blur' ? tap.window : tap.chip);
  tap.tick(500);
  assert.equal(tap.opened, 0, type);
  assert.equal(tap.chip.draggable, true, type);
  assert.equal(tap.send('click'), true, type);
}

for (const options of [{pointerType:'mouse'}, {isPrimary:false}, {button:2}]) {
  const ignored = press(options);
  assert.equal(ignored.chip.draggable, true);
  ignored.tick(500);
  assert.equal(ignored.opened, 0);
}
for (const nextTap of [true, false]) {
  const pen = press({pointerType:'pen'}, false);
  pen.tick(500);
  assert.equal(pen.opened, 1);
  pen.send('pointerup');
  if (nextTap) pen.send('pointerdown', {}, dialog);
  else pen.tick(600);
  assert.equal(pen.send('click', {}, dialog), true, 'A deliberate tap or timeout clears the guard');
  assert.equal(pen.chip.draggable, false);
}
console.log('Touch and pen hold checks passed.');
