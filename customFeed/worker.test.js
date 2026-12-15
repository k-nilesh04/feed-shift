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
  let receive;
  const url = 'chrome-extension://test/index.html';
  const chrome = {
    runtime: {getURL: () => url, onMessage: {addListener: fn => receive = fn}},
    storage: {local: area()}
  };
  vm.runInNewContext(fs.readFileSync(__dirname + '/background.js', 'utf8'),
    {FeedCore: require('./core'), importScripts() {}, chrome, console});
  function send(platform, type, data = {}, id) {
    const sender = id ? {frameId: 0, tab: {id}, url: 'https://x.com/home'} : {url};
    return new Promise(resolve => {
      if (!receive({type, platform, ...data}, sender, resolve)) resolve(null);
    });
  }
  return {send};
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
