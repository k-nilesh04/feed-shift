const test = require('node:test');
const assert = require('node:assert/strict');
const videos = require('./videos');
global.location = {origin: 'https://www.youtube.com'};
global.FeedCore = require('./core');

function results(prefix) {
  const contents = Array.from({length: 12}, (_, i) => ({videoRenderer: {
    videoId: prefix + String(i).padStart(10, '0'),
    title: {runs: [{text: 'Video ' + i}]}, ownerText: {simpleText: 'Channel'}
  }}));
  contents.push({adSlotRenderer: {}}, {videoRenderer: {videoId: '../bad', title: {simpleText: 'bad'}}});
  const data = {contents: {twoColumnSearchResultsRenderer: {primaryContents: {
    sectionListRenderer: {contents: [{itemSectionRenderer: {contents}}]}
  }}}};
  return '<script>var ytInitialData = ' + JSON.stringify(data) + ';</script>';
}
test('search excludes ads and invalid IDs, balances topics and skips duplicate URLs', () => {
  const tech = videos.parse(results('A'), 'Technology');
  const games = videos.parse(results('B'), 'Gaming');
  assert.equal(tech.length, 12);
  assert.equal(tech[0].channel, 'Channel');
  assert.deepEqual(videos.parse('<html>Consent required</html>', 'Gaming'), []);
  const batch = videos.mix([tech, games, tech], [tech[0].url]);
  assert.equal(batch.length, 6);
  assert.equal(new Set(batch.map(v => v.url)).size, 6);
  assert.ok(batch.every(v => v.url !== tech[0].url));
  assert.equal(batch.filter(v => v.topic === 'Gaming').length, 3);
});

function node() {
  return {children: [], append(...items) {this.children.push(...items)},
    prepend(child) {this.children.unshift(child); child.parentElement = this},
    setAttribute() {}, replaceChildren() {this.children = []}, remove() {this.parentElement = null}};
}
test('reload and load more render fresh video cards, then handle unavailable results', async () => {
  global.document = {createElement: node};
  global.fetch = async url => ({ok: true, text: async () => results(url.includes('Gaming') ? 'G' : 'T')});
  const history = [];
  const batches = [];
  for (let load = 0; load < 2; load++) {
    const target = node();
    const shelf = videos.create(['Gaming','Travel'], Promise.resolve(history.slice()), posts => history.push(...posts));
    shelf.mount(target, new Set(['https://www.youtube.com/watch?v=G0000000000']));
    await new Promise(resolve => setImmediate(resolve));
    const [,button,status,grid] = target.children[0].children;
    assert.equal(grid.children.length, 6);
    batches.push(...grid.children.map(a => a.href));
    if (load) {
      await button.onclick();
      batches.push(...grid.children.map(a => a.href));
      global.fetch = async () => ({ok:false});
      await button.onclick();
      assert.match(status.textContent, /No new videos/);
      assert.equal(button.disabled, false);
    }
    shelf.remove();
  }
  assert.equal(new Set(batches).size, 18);
  assert.ok(!batches.includes('https://www.youtube.com/watch?v=G0000000000'));
});
