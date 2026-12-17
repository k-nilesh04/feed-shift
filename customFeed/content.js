(() => {
  const adapter = {
      platform: 'YouTube',
      path: '/',
      items: 'ytd-rich-item-renderer, ytd-rich-grid-slim-media, ytm-shorts-lockup-view-model',
      describe: item => read(item,
        '#video-title, #video-title-link, .yt-lockup-metadata-view-model__title, .shortsLockupViewModelHostMetadataTitle, h3, a[href^="/watch"], a[href^="/shorts"]')

  };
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
      return [node.textContent, node.getAttribute('title'), node.getAttribute('aria-label'), node.getAttribute('alt')]
        .filter(Boolean)
        .join(' ');
    }).join(' ').trim();
  }

  // YouTube retains hidden pages during in-tab navigation. Their cards
  // and continuation markers must never influence the active Home grid.
  function activeNode(node) {
    return !node.closest?.('[hidden], [aria-hidden="true"], [inert], ytd-browse:not([page-subtype="home"])');
  }
  function homeCards() {
    return Array.from(document.querySelectorAll(adapter.items)).filter(item =>
      activeNode(item) && !item.parentElement?.closest(adapter.items));
  }

  // Use only Home's native topic controls. Leave a user's manual choice alone.
  const chipSelector = 'ytd-browse[page-subtype="home"] yt-chip-cloud-chip-renderer';
  let appliedChip = '', attempted = false;
  function syncTopic() {
    if (attempted && (selected.length || !appliedChip)) return;
    const chips = Array.from(document.querySelectorAll(chipSelector)).filter(activeNode);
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
  let retryTimer, retries = 0, totalRetries = 0, lastCard, watchEnd = false;
  let lastTop = 0, touchY, stalledTail;
  function releaseTail() {
    if (!lastCard || stalledTail === lastCard || !lastCard.hasAttribute?.(attribute)) return;
    // A match far above the viewport must not strand the user at the bottom.
    stalledTail = lastCard;
    schedule();
  }
  const markerSelector = 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer ytd-continuation-item-renderer:not([hidden])';
  function continuation() {
    return Array.from(document.querySelectorAll(markerSelector)).find(node =>
      activeNode(node) && !node.closest?.('ytd-rich-shelf-renderer, ytd-reel-shelf-renderer'));
  }
  const atHome = () => (location.pathname.replace(/\/+$/, '') || '/') === adapter.path;
  function cancelRetry() {
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    retryTimer = undefined;
  }
  function nearEnd() {
    const root = document.scrollingElement;
    if (!root) return false;
    if (root.scrollHeight - root.scrollTop - root.clientHeight < 700) return true;
    // YouTube may leave a footer or another shelf below the continuation.
    const rect = continuation()?.getBoundingClientRect?.();
    return rect && rect.width > 0 && rect.bottom >= 0 && rect.top < root.clientHeight + 450;
  }
  function checkEnd() {
    if (!watchEnd || !selected.length || document.hidden || !atHome() || !nearEnd()) {
      cancelRetry();
      return;
    }
    if (retryTimer !== undefined) return;
    if (retries >= 3 || totalRetries >= 8) {
      releaseTail();
      return;
    }
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      if (!watchEnd || !selected.length || document.hidden || !atHome() || !nearEnd()) return;
      retries++;
      totalRetries++;
      {
        const marker = continuation();
        if (marker && !marker.querySelector('[aria-busy="true"], #spinner[active]')) {
          // Re-arm intersection observers even when a whole batch was hidden.
          marker.setAttribute('data-feedshift-rearm', '');
          setTimeout(() => marker.removeAttribute('data-feedshift-rearm'), 300);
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
  window.addEventListener('touchstart', event => {
    touchY = event.touches[0]?.clientY;
  }, {passive:true});
  window.addEventListener('touchmove', event => {
    const y = event.touches[0]?.clientY;
    if (event.isTrusted && y < touchY) {
      retries = totalRetries = 0;
      checkEnd();
    }
    touchY = y;
  }, {passive:true});
  window.addEventListener('scroll', event => {
    const top = document.scrollingElement?.scrollTop || 0;
    if (event?.isTrusted && top > lastTop) retries = totalRetries = 0;
    lastTop = top;
    checkEnd();
  }, {passive:true});
  window.addEventListener('resize', checkEnd);
  document.addEventListener('visibilitychange', checkEnd);

  function refresh() {
    queued = false;
    const path = location.pathname.replace(/\/+$/, '') || '/';
    if (path !== adapter.path) attempted = false;
    else if (selected.length || appliedChip) syncTopic();
    if (path !== adapter.path || !selected.length) {
      watchEnd = false;
      cancelRetry();
      document.querySelectorAll('[' + attribute + ']').forEach(item => item.removeAttribute(attribute));
      return;
    }

    const cards = homeCards();
    const tail = cards[cards.length - 1];
    if (tail !== lastCard) {
      lastCard = tail;
      stalledTail = undefined;
      retries = 0;
    }
    // Decide on the complete batch first. Never collapse the entire grid
    // while waiting for a matching title or a native topic to finish loading.
    const rejected = [];
    let matches = 0;
    for (const item of cards) {
      const text = adapter.describe(item);
      const cached = matchCache.get(item);
      const hidden = cached && cached.text === text && cached.version === selectionVersion
        ? cached.hidden
        : Boolean(text && !FeedCore.matches(text, selected));
      matchCache.set(item, {text, version: selectionVersion, hidden});
      if (hidden) rejected.push(item);
      else {
        if (text) matches++;
        item.toggleAttribute(attribute, false);
      }
    }
    const fallback = stalledTail && stalledTail === tail
      ? new Set(Array.from(cards).slice(-8)) : null;
    for (const item of rejected) {
      item.toggleAttribute(attribute, matches > 0 && !fallback?.has(item));
    }
    // A short grid can stall even when every loaded card already matches.
    watchEnd = cards.length > 0 || Boolean(continuation());
    checkEnd();

    // A single-page app can reuse an old card as a different type of element.
    document.querySelectorAll('[' + attribute + ']').forEach(item => {
      if (!item.matches(adapter.items) || !activeNode(item) || item.parentElement?.closest(adapter.items)) item.removeAttribute(attribute);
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
    stalledTail = undefined;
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

  // Answer only the extension popup. No video titles or account data leave the tab.
  chrome.runtime?.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'feedStatus') return;
    const cards = atHome() ? homeCards() : [];
    reply({home:atHome(), active:!!selected.length, total:cards.length,
      matches:cards.filter(item => FeedCore.matches(adapter.describe(item),selected)).length,
      showing:cards.filter(item => !item.hasAttribute(attribute)).length,
      loader:!!continuation(), retries});
  });

  new MutationObserver(schedule).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['hidden', 'aria-hidden', 'inert', 'selected', 'aria-selected', 'aria-pressed', 'alt', 'aria-label', 'title', 'page-subtype', 'data-testid', 'href', 'role']
  });
  window.addEventListener('popstate', schedule);
  window.navigation?.addEventListener('currententrychange', schedule);
  document.addEventListener('yt-navigate-finish', schedule);
})();
