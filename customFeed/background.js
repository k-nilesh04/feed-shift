importScripts('core.js');

const cacheKey = id => 'matches:' + id;
let queue = Promise.resolve();
chrome.tabs.onRemoved.addListener(id => {
  queue = queue.then(() => chrome.storage.session.remove(cacheKey(id))).catch(console.error);
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const {type, platform, selected} = message || {};
  if (!FeedCore.platforms.includes(platform)) return;
  const controller = chrome.runtime.getURL('index.html');
  const fromFeed = type === 'remember' || type === 'previous';
  if (fromFeed) {
    if (!sender.tab || sender.frameId !== 0) return;
  } else if (!['commit','pause','resume'].includes(type) ||
             sender.url?.split(/[?#]/, 1)[0] !== controller) return;

  queue = queue.then(async () => {
    const key = FeedCore.storageKey(platform);
    const prior = (await chrome.storage.local.get(key))[key];
    if (fromFeed) {
      // Keep excerpts isolated to one tab and one selection, only in memory.
      const id = cacheKey(sender.tab.id);
      if (!prior || prior.paused || prior.until !== message.until) return reply([]);
      const cache = (await chrome.storage.session.get(id))[id];
      const previous = cache?.platform === platform && cache.until === prior.until ? cache.posts : [];
      if (type === 'previous') return reply(previous);
      const posts = [...new Map([...previous, ...message.posts].map(p => [p.url, p])).values()].slice(-30);
      await chrome.storage.session.set({[id]: {platform, until: prior.until, posts}});
      return reply([]);
    }
    if (type !== 'commit' && !prior) throw Error('Start a session first.');
    const state = type === 'commit' ? FeedCore.session(platform, selected, prior)
      : {...prior, paused: type === 'pause'};
    await chrome.storage.local.set({[key]: state});
    reply({state});
  }).catch(error => reply({error: error.message}));
  return true;
});
