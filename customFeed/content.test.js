const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const FeedCore = require('./core');

function feed(platform, initial = 'All') {
  const location = new URL(FeedCore.homepages[platform]);
  let active = initial, change, update;
  const chips = ['All', 'Gaming', 'Music'].map(textContent => ({
    textContent, matches: () => active === textContent, hasAttribute: () => false,
    click() { active = textContent; }
  }));
  const cards = ['Minecraft gameplay', 'Music'].map(textContent => ({
    querySelector() { return this; },
    querySelectorAll: () => [{textContent, getAttribute() {}}],
    matches: () => true,
    toggleAttribute(name, value) { this.hidden = value; },
    removeAttribute() { this.hidden = false; }
  }));
  const document = {
    addEventListener() {},
    querySelectorAll(selector) {
      if (selector.includes('yt-chip')) return chips;
      if (selector === '[data-feedshift-filtered]') return cards.filter(c => c.hidden);
      return cards;
    }
  };
  const storage = {local: {get: async () => ({})}, onChanged: {addListener(fn) { change = fn; }}};
  vm.runInNewContext(fs.readFileSync(__dirname + '/content.js','utf8'), {
    FeedCore, location, chrome: {storage}, document, window: {addEventListener() {}},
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
  return {cards, apply, update, active: () => active};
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
