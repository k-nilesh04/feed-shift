(() => {
  const host = location.hostname.replace(/^www\./, '');
  const adapters = {
    'youtube.com': {
      platform: 'YouTube',
      path: '/',
      items: 'ytd-rich-item-renderer, ytd-rich-grid-slim-media, ytm-shorts-lockup-view-model',
      describe: item => read(item,
        '#video-title, #video-title-link, .yt-lockup-metadata-view-model__title, .shortsLockupViewModelHostMetadataTitle, h3, a[href^="/watch"], a[href^="/shorts"]')
    },
    'instagram.com': {
      platform: 'Instagram',
      path: '/',
      items: 'main article, main [role="article"]',
      describe: item => read(item,
        'h1, [data-testid="post-caption"], span[dir="auto"], div[dir="auto"], a[href*="/explore/tags/"], img[alt]')
    },
    'x.com': {
      platform: 'X',
      path: '/home',
      items: '[data-testid="primaryColumn"] [data-testid="cellInnerDiv"]',
      describe: item => {
        const tweet = item.querySelector('article[data-testid="tweet"]');
        return tweet && read(tweet,
          '[data-testid="tweetText"], [data-testid="card.wrapper"], [data-testid="tweetPhoto"] img[alt], video[aria-label]');
      }
    }
  };
  const adapter = adapters[host === 'twitter.com' ? 'x.com' : host];
  const key = FeedCore.storageKey(adapter.platform);
  const attribute = 'data-feedshift-filtered';
  const matchCache = new WeakMap();
  let selected = [];
  let selectionVersion = 0;
  let observedChange = false;
  let queued = false;

  function read(item, selector) {
    return Array.from(item.querySelectorAll(selector), node => {
      if (node.tagName === 'IMG' && /^(image|photo|video)$/i.test(node.alt.trim())) return '';
      if (node.tagName === 'IMG' && /^photo (by|shared by) /i.test(node.alt)) {
        return node.alt.split('May be an image of ')[1] || '';
      }
      return [node.textContent, node.getAttribute('title'), node.getAttribute('aria-label'), node.getAttribute('alt')]
        .filter(Boolean)
        .join(' ');
    }).join(' ').trim();
  }

  const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
  let videos, until, panel, previous = [], panelSignature;
  const seen = new Set();

  function permalink(item) {
    const selector = {
      YouTube: 'a[href^="/watch?"], a[href^="/shorts/"]',
      Instagram: 'a[href^="/p/"], a[href^="/reel/"]',
      X: 'a[href*="/status/"]'
    }[adapter.platform];
    const anchor = item.querySelector(selector);
    if (!anchor) return;
    const url = new URL(anchor.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === '/watch') {
      const id = url.searchParams.get('v');
      if (id) return url.origin + '/watch?v=' + encodeURIComponent(id);
    } else if (/^\/(?:shorts|p|reel)\/[\w-]+\/?$|^\/\w+\/status\/\d+$/.test(url.pathname)) {
      return url.origin + url.pathname;
    }
  }

  function discovery(topic) {
    if (adapter.platform === 'Instagram') return '/explore/tags/' + topic.toLowerCase() + '/';
    return '/search?f=video&q=' + encodeURIComponent(topic);
  }

  function showMore(current) {
    const posts = previous.filter(post => !current.has(post.url)).slice(-4).reverse();
    const signature = JSON.stringify([selected, posts]);
    if (panel?.isConnected && signature === panelSignature) return;
    panelSignature = signature;
    if (!panel) {
      panel = document.createElement('details');
      panel.id = 'feedshift-more';
      panel.open = true;
    }
    const title = document.createElement('summary');
    title.textContent = 'More for you · Feedshift';
    panel.replaceChildren(title);
    function link(label, url) {
      const a = document.createElement('a');
      a.textContent = label;
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      panel.append(a);
    }
    for (const topic of selected) link(topic, discovery(topic));
    for (const post of posts) link(post.title, post.url);
    if (!panel.isConnected) document.body.append(panel);
  }

  function refresh() {
    queued = false;
    const path = location.pathname.replace(/\/+$/, '') || '/';
    if (path !== adapter.path || !selected.length) {
      panel?.remove();
      videos?.remove();
      document.querySelectorAll('[' + attribute + ']').forEach(item => item.removeAttribute(attribute));
      return;
    }

    const current = new Set(), additions = [];
    for (const item of document.querySelectorAll(adapter.items)) {
      const text = adapter.describe(item);
      const cached = matchCache.get(item);
      const hidden = cached && cached.text === text && cached.version === selectionVersion
        ? cached.hidden
        : Boolean(text && !FeedCore.matches(text, selected));
      matchCache.set(item, {text, version: selectionVersion, hidden});
      item.toggleAttribute(attribute, hidden);
      const url = text && !hidden && permalink(item);
      if (!url) continue;
      current.add(url);
      if (!seen.has(url)) {
        seen.add(url);
        additions.push({url, title: text.replace(/\s+/g, ' ').trim().slice(0, 110)});
      }
    }

    if (additions.length) {
      chrome.runtime.sendMessage({type: 'remember', platform: adapter.platform, until,
        posts: additions.slice(-30)}).catch(() => seen.clear());
    }
    if (videos) {
      const target = document.querySelector('ytd-browse[page-subtype="home"] #primary, ytd-browse[page-subtype="home"] ytd-rich-grid-renderer') ||
        document.querySelector('ytd-browse[page-subtype="home"], ytd-rich-grid-renderer');
      if (target) videos.mount(target, current);
    } else if (reload) showMore(current);

    // A single-page app can reuse an old card as a different type of element.
    document.querySelectorAll('[' + attribute + ']').forEach(item => {
      if (!item.matches(adapter.items)) item.removeAttribute(attribute);
    });
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(refresh);
  }

  function applyState(state) {
    selected = !state?.paused && Array.isArray(state?.selected) ? state.selected : [];
    until = state?.until;
    seen.clear();
    previous = [];
    const version = ++selectionVersion;
    videos?.remove();
    videos = null;
    if (adapter.platform === 'YouTube' && selected.length) {
      const history = chrome.runtime.sendMessage({type: 'previous', platform: 'YouTube', until})
        .then(posts => Array.isArray(posts) ? posts : []).catch(() => []);
      videos = FeedVideos.create(selected, history, posts =>
        chrome.runtime.sendMessage({type: 'remember', platform: 'YouTube', until, posts}).catch(() => {}));
    } else if (reload && selected.length) {
      chrome.runtime.sendMessage({type: 'previous', platform: adapter.platform, until}).then(posts => {
        if (version !== selectionVersion || !Array.isArray(posts)) return;
        previous = posts;
        schedule();
      }).catch(() => {});
    }
    schedule();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.hasOwn(changes, key)) return;
    observedChange = true;
    applyState(changes[key].newValue);
  });
  chrome.storage.local.get(key).then(data => {
    if (!observedChange) applyState(data[key]);
  });

  new MutationObserver(schedule).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['alt', 'aria-label', 'title', 'page-subtype', 'data-testid', 'href', 'role']
  });
  window.addEventListener('popstate', schedule);
  window.navigation?.addEventListener('currententrychange', schedule);
  document.addEventListener('yt-navigate-finish', schedule);
})();
