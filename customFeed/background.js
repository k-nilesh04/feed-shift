importScripts('core.js');

let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const controller = chrome.runtime.getURL('index.html');
  if (message?.type !== 'commit' || sender.url?.split(/[?#]/, 1)[0] !== controller) return;

  queue = queue.then(async () => {
    const {platform, selected} = message;
    const key = FeedCore.storageKey(platform);
    const prior = (await chrome.storage.local.get(key))[key];
    const state = FeedCore.session(platform, selected, prior);
    await chrome.storage.local.set({[key]: state});
    reply({state});
  }).catch(error => reply({error: error.message}));
  return true;
});
