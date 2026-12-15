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

  // Use only Home's native topic controls. Leave a user's manual choice alone.
  const chipSelector = 'ytd-browse[page-subtype="home"] yt-chip-cloud-chip-renderer';
  let appliedChip = '', attempted = false;
  function syncTopic() {
    if (attempted && (selected.length || !appliedChip)) return;
    const chips = Array.from(document.querySelectorAll(chipSelector));
    const label = chip => chip.textContent.trim().toLowerCase();
    const active = chips.find(chip => chip.matches('[selected], [aria-selected="true"], [aria-pressed="true"]'));
    if (!active) return;
    const all = chips.find(chip => label(chip) === 'all');
    if (!all) return;
    if (active !== all && label(active) !== appliedChip) {
      appliedChip = '';
      attempted = true;
      return;
    }
    if (!selected.length) {
      if (appliedChip && active !== all) all.click();
      appliedChip = '';
      attempted = true;
      return;
    }
    const choices = chips.filter(chip => chip !== all && !chip.hasAttribute('disabled') &&
      selected.some(topic => FeedCore.topics[topic].includes(label(chip))));
    if (!choices.length) {
      if (appliedChip && active !== all) all.click();
      appliedChip = '';
      return;
    }
    const choice = choices[Math.floor(Math.random() * choices.length)];
    attempted = true;
    appliedChip = label(choice);
    if (choice !== active) choice.click();
  }

  function refresh() {
    queued = false;
    const path = location.pathname.replace(/\/+$/, '') || '/';
    if (adapter.platform === 'YouTube') {
      if (path !== adapter.path) attempted = false;
      else if (selected.length || appliedChip) syncTopic();
    }
    if (path !== adapter.path || !selected.length) {
      document.querySelectorAll('[' + attribute + ']').forEach(item => item.removeAttribute(attribute));
      return;
    }

    for (const item of document.querySelectorAll(adapter.items)) {
      const text = adapter.describe(item);
      const cached = matchCache.get(item);
      const hidden = cached && cached.text === text && cached.version === selectionVersion
        ? cached.hidden
        : Boolean(text && !FeedCore.matches(text, selected));
      matchCache.set(item, {text, version: selectionVersion, hidden});
      item.toggleAttribute(attribute, hidden);
    }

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
    selectionVersion++;
    attempted = false;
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
    attributeFilter: ['selected', 'aria-selected', 'aria-pressed', 'alt', 'aria-label', 'title', 'page-subtype', 'data-testid', 'href', 'role']
  });
  window.addEventListener('popstate', schedule);
  window.navigation?.addEventListener('currententrychange', schedule);
  document.addEventListener('yt-navigate-finish', schedule);
})();
