const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const FeedCore = require('./core');

function feed(platform, initial = 'All', short = false) {
  const timers = new Map(), events = [], listeners = {};
  let id = 0;
  function advance() {
    const next = timers.entries().next().value;
    if (!next) return false;
    timers.delete(next[0]);
    next[1]();
    return true;
  }
  const marker = {
    querySelector() { return null; },
    setAttribute() { events.push('rearm'); },
    removeAttribute() { events.push('restored'); }
  };
  const location = new URL(FeedCore.homepages[platform]);
  let active = initial, change, update;
  const chips = ['All', 'Gaming', 'Music'].map(textContent => ({
    textContent, matches: () => active === textContent, hasAttribute: () => false,
    click() { active = textContent; }
  }));
  const makeCard = textContent => ({
    querySelector() { return this; },
    querySelectorAll: () => [{textContent, getAttribute() {}}],
    matches: () => true,
    hasAttribute() { return this.hidden; },
    toggleAttribute(name, value) { this.hidden = value; },
    removeAttribute() { this.hidden = false; }
  });
  const cards = ['Minecraft gameplay', 'Music'].map(makeCard);
  const document = {
    scrollingElement: {scrollHeight: short ? 700 : 5000, scrollTop:0, clientHeight:700},
    querySelector() { return marker; },
    dispatchEvent(e) { events.push(e.type); },
    addEventListener() {},
    querySelectorAll(selector) {
      if (selector.includes('continuation')) return [marker];
      if (selector.includes('yt-chip')) return chips;
      if (selector === '[data-feedshift-filtered]') return cards.filter(c => c.hidden);
      return cards;
    }
  };
  const storage = {local: {get: async () => ({})}, onChanged: {addListener(fn) { change = fn; }}};
  vm.runInNewContext(fs.readFileSync(__dirname + '/content.js','utf8'), {
    FeedCore, location, chrome: {storage}, document, window: {
      addEventListener(name, fn) { listeners[name] = fn; },
      dispatchEvent(e) { events.push(e.type); listeners[e.type]?.(e); }
    }, Event,
    setTimeout(fn) { timers.set(++id, fn); return id; },
    clearTimeout(key) { timers.delete(key); },
    requestAnimationFrame: fn => fn(), MutationObserver: class {
      constructor(fn) { update = fn; }
      observe() {}
    }
  });
  function apply(paused) {
    const newValue = {selected: ['Gaming','Travel'], paused};
    change({[FeedCore.storageKey(platform)]: {newValue}}, 'local');
  }
  apply(false);
  return {cards, apply, update, listeners, active: () => active, advance, events,
    power(value) { change({enabled:{newValue:value}}, 'local'); },
    append(text) { cards.push(makeCard(text)); update(); },
    scroll() { document.scrollingElement.scrollTop = 4300; listeners.scroll(); }
  };
}

for (const platform of FeedCore.platforms) {
  test(platform + ' filters existing cards and restores original feed without adding UI', () => {
    const page = feed(platform);
    assert.equal(page.active(), platform === 'YouTube' ? 'Gaming' : 'All');
    assert.deepEqual(page.cards.map(c => c.hidden), [false, true]);
    page.apply(true);
    assert.equal(page.active(), 'All');
    assert.deepEqual(page.cards.map(c => c.hidden), [false, false]);
  });
}
test('manual YouTube chip is preserved', () => {
  const page = feed('YouTube', 'Music');
  page.update();
  page.apply(true);
  assert.equal(page.active(), 'Music');
});

for (const platform of FeedCore.platforms) {
  test(platform + ' retries at the bottom and filters the next batch', () => {
    const page = feed(platform);
    assert.equal(page.advance(), false);
    page.scroll();
    assert.ok(page.advance());
    assert.ok(page.events.includes('scroll'));
    if (platform === 'YouTube') {
      assert.ok(page.events.includes('rearm'));
      page.advance();
      assert.ok(page.events.includes('restored'));
    }
    page.append('Music concert');
    page.append('Minecraft gameplay');
    assert.deepEqual(page.cards.slice(-2).map(c => c.hidden), [true, false]);
    page.power(false);
    assert.equal(page.advance(), false);
    assert.ok(page.cards.every(c => !c.hidden));
    page.power(true);
    assert.deepEqual(page.cards.map(c => c.hidden), [false,true,true,false]);
    page.apply(true);
    page.power(false);
    page.power(true);
    assert.ok(page.cards.every(c => !c.hidden));
  });
}
test('a short feed retries without scrolling and stops when no new cards arrive', () => {
  const page = feed('YouTube','All',true);
  for (let i=0; i<12 && page.advance(); i++) {}
  assert.equal(page.events.filter(e => e === 'scroll').length, 3);
  assert.equal(page.advance(), false);
});

test('zero matches keeps Home usable, then restores filtering on the next batch', () => {
  const page = feed('YouTube', 'All', true);
  page.cards.shift();
  page.update();
  assert.deepEqual(page.cards.map(c => c.hidden), [false]);
  page.append('Concert');
  assert.deepEqual(page.cards.map(c => c.hidden), [false,false]);
  page.append('Minecraft challenge');
  assert.deepEqual(page.cards.map(c => c.hidden), [true,true,false]);
  page.cards.pop();
  page.update();
  assert.deepEqual(page.cards.map(c => c.hidden), [false,false]);
});
test('an all-matching short grid still retries and trusted input restarts it', () => {
  const page = feed('YouTube','All',true);
  page.cards.pop();
  page.update();
  for (let i=0;i<12 && page.advance();i++) {}
  assert.equal(page.events.filter(e=>e==='scroll').length,3);
  page.listeners.wheel({isTrusted:false,deltaY:1});
  assert.equal(page.advance(),false);
  page.listeners.touchstart({touches:[{clientY:240}]});
  page.listeners.touchmove({isTrusted:true,touches:[{clientY:60}]});
  assert.equal(page.advance(),true);
  assert.equal(page.events.filter(e=>e==='scroll').length,4);
  page.power(false);
  assert.equal(page.advance(),true); // pending marker cleanup
  assert.equal(page.advance(),false);
});
test('a stalled hidden tail becomes scrollable until another batch arrives', () => {
  const page = feed('YouTube','All',true);
  for(let i=0;i<12;i++) page.append('Music concert');
  for(let i=0;i<12 && page.advance();i++) {}
  assert.equal(page.cards.filter(c=>!c.hidden).length,9);
  page.append('Minecraft gameplay');
  assert.equal(page.cards.filter(c=>!c.hidden).length,2);
});
test('a matching card in a cached hidden page cannot empty the active grid', () => {
  const page = feed('YouTube');
  const [cached, active] = page.cards;
  cached.closest = () => ({hidden:true});
  page.update();
  assert.equal(active.hidden, false);
  page.append('Minecraft on a budget');
  assert.equal(active.hidden, true);
  assert.equal(page.cards[2].hidden, false);
  active.closest = () => ({hidden:true});
  page.update();
  assert.equal(active.hidden, false);
});
