const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function worker() {
  const area = () => {
    const data = {};
    return {
      get: async key => ({[key]: data[key]}),
      set: async updates => Object.assign(data, updates),
      remove: async key => delete data[key]
    };
  };
  let receive, close;
  const url = 'chrome-extension://test/index.html';
  const chrome = {
    runtime: {getURL: () => url, onMessage: {addListener: fn => receive = fn}},
    tabs: {onRemoved: {addListener: fn => close = fn}},
    storage: {local: area(), session: area()}
  };
  vm.runInNewContext(fs.readFileSync(__dirname + '/background.js', 'utf8'),
    {FeedCore: require('./core'), importScripts() {}, chrome, console});
  function send(platform, type, data = {}, id) {
    const sender = id ? {frameId: 0, tab: {id}, url: 'https://x.com/home'} : {url};
    return new Promise(resolve => {
      if (!receive({type, platform, ...data}, sender, resolve)) resolve(null);
    });
  }
  return {send, close};
}

test('original feed is immediate, per platform and preserves the category deadline', async () => {
  const {send} = worker();
  const data = {selected: ['Gaming','Education']};
  const {state} = await send('X', 'commit', data);
  await send('Instagram', 'commit', data);
  assert.equal(await send('X', 'pause', {}, 1), null);
  assert.equal((await send('X', 'pause')).state.paused, true);
  assert.match((await send('X', 'commit', data)).error, /still running/);
  const resumed = (await send('X', 'resume')).state;
  assert.equal(resumed.paused, false);
  assert.equal(resumed.until, state.until);
  assert.deepEqual(resumed.selected, data.selected);
  assert.match((await send('Instagram', 'commit', data)).error, /still running/);
});

test('reload history is bounded, deduplicated and scoped to tab, platform and session', async () => {
  const {send, close} = worker();
  const {state: {until}} = await send('X', 'commit', {selected: ['Gaming','Education']});
  const posts = Array.from({length: 35}, (_, i) => ({url: 'https://x.com/a/status/' + i, title: 'Gaming'}));
  const read = (id = 1) => send('X', 'previous', {until}, id);
  await send('X', 'remember', {until, posts}, 1);
  await send('X', 'remember', {until, posts: posts.slice(-1)}, 1);
  assert.deepEqual(Array.from(await read()), posts.slice(-30));
  assert.equal((await read(2)).length, 0);
  assert.equal((await send('Instagram', 'previous', {until}, 1)).length, 0);
  assert.equal((await send('X', 'previous', {until: until - 1}, 1)).length, 0);
  await send('X', 'pause');
  assert.equal((await read()).length, 0);
  await send('X', 'resume');
  await close(1);
  assert.equal((await read()).length, 0);
});
