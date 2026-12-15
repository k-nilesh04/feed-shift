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
  let enabled = true, state;
  const changed = new Set();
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

  // Filtering can leave the next-page marker continuously visible. Give the
  // site's loader a chance to run again without scrolling the user or fetching posts.
  let retryTimer, retries = 0, totalRetries = 0, lastCard, filtered = false;
  const atHome = () => (location.pathname.replace(/\/+$/, '') || '/') === adapter.path;
  function cancelRetry() {
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    retryTimer = undefined;
  }
  function nearEnd() {
    const root = document.scrollingElement;
    return root && root.scrollHeight - root.scrollTop - root.clientHeight < 450;
  }
  function checkEnd() {
    if (!filtered || !selected.length || document.hidden || !atHome() || !nearEnd()) {
      cancelRetry();
      return;
    }
    if (retryTimer !== undefined || retries >= 3 || totalRetries >= 8) return;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      if (!filtered || !selected.length || document.hidden || !atHome() || !nearEnd()) return;
      retries++;
      totalRetries++;
      if (adapter.platform === 'YouTube') {
        const marker = document.querySelector('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer ytd-continuation-item-renderer:not([hidden])');
        if (marker && !marker.querySelector('[aria-busy="true"], #spinner[active]')) {
          // Re-arm intersection observers even when a whole batch was hidden.
          marker.setAttribute('data-feedshift-rearm', '');
          setTimeout(() => marker.removeAttribute('data-feedshift-rearm'), 120);
        }
      }
      document.dispatchEvent(new Event('scroll', {bubbles: true}));
      window.dispatchEvent(new Event('resize'));
      checkEnd();
    }, 1000 * (retries + 1));
  }
  function userScroll(event) {
    if (!selected.length || !event.isTrusted) return;
    if (event.deltaY > 0 || ['End','PageDown','ArrowDown',' '].includes(event.key)) {
      retries = totalRetries = 0;
      checkEnd();
    }
  }
  window.addEventListener('wheel', userScroll, {passive:true});
  window.addEventListener('keydown', userScroll);
  window.addEventListener('scroll', checkEnd, {passive:true});
  window.addEventListener('resize', checkEnd);
  document.addEventListener('visibilitychange', checkEnd);

  function refresh() {
    queued = false;
    const path = location.pathname.replace(/\/+$/, '') || '/';
    if (adapter.platform === 'YouTube') {
      if (path !== adapter.path) attempted = false;
      else if (selected.length || appliedChip) syncTopic();
    }
    if (path !== adapter.path || !selected.length) {
      filtered = false;
      cancelRetry();
      document.querySelectorAll('[' + attribute + ']').forEach(item => item.removeAttribute(attribute));
      return;
    }

    const cards = document.querySelectorAll(adapter.items);
    const tail = cards[cards.length - 1];
    if (tail !== lastCard) {
      lastCard = tail;
      retries = 0;
    }
    filtered = false;
    for (const item of cards) {
      const text = adapter.describe(item);
      const cached = matchCache.get(item);
      const hidden = cached && cached.text === text && cached.version === selectionVersion
        ? cached.hidden
        : Boolean(text && !FeedCore.matches(text, selected));
      matchCache.set(item, {text, version: selectionVersion, hidden});
      item.toggleAttribute(attribute, hidden);
      if (hidden) filtered = true;
    }

    checkEnd();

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

  function applyState() {
    selected = enabled && !state?.paused && Array.isArray(state?.selected) ? state.selected : [];
    cancelRetry();
    retries = totalRetries = 0;
    selectionVersion++;
    attempted = false;
    schedule();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || (!changes[key] && !changes.enabled)) return;
    if (changes[key]) {
      state = changes[key].newValue;
      changed.add(key);
    }
    if (changes.enabled) {
      enabled = changes.enabled.newValue !== false;
      changed.add('enabled');
    }
    applyState();
  });
  chrome.storage.local.get([key, 'enabled']).then(data => {
    if (!changed.has(key)) state = data[key];
    if (!changed.has('enabled')) enabled = data.enabled !== false;
    applyState();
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
