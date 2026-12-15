importScripts('core.js');

let queue = Promise.resolve();

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const {type, platform, selected} = message || {};
  if (!FeedCore.platforms.includes(platform)) return;
  const controller = chrome.runtime.getURL('index.html');
  if (!['commit','pause','resume'].includes(type) ||
             sender.url?.split(/[?#]/, 1)[0] !== controller) return;

  queue = queue.then(async () => {
    const key = FeedCore.storageKey(platform);
    const prior = (await chrome.storage.local.get(key))[key];
    if (type !== 'commit' && !prior) throw Error('Start a session first.');
    const state = type === 'commit' ? FeedCore.session(platform, selected, prior)
      : {...prior, paused: type === 'pause'};
    await chrome.storage.local.set({[key]: state});
    reply({state});
  }).catch(error => reply({error: error.message}));
  return true;
});
