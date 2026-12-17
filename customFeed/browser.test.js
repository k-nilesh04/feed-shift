const assert = require('node:assert/strict');
const {mkdtemp, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const test = require('node:test');
const {chromium} = require('playwright');

const feeds = {
  YouTube: {
    url: 'https://www.youtube.com/',
    container: '<ytd-browse page-subtype="home"><ytd-rich-grid-renderer></ytd-rich-grid-renderer></ytd-browse>',
    destination: 'ytd-rich-grid-renderer',
    card: (id, text) => '<ytd-rich-item-renderer id="' + id + '"><a class="yt-lockup-metadata-view-model__title">' + text + '</a></ytd-rich-item-renderer>',
    topics: ['Technology', 'Education'],
    match: 'JavaScript tutorial',
    other: 'Vacation itinerary',
    next: '/watch?v=test'
  },
};

async function visible(page, id) {
  await page.locator('#' + id).waitFor({state: 'visible', timeout: 5000});
}

async function hidden(page, id) {
  const card = page.locator('#' + id);
  await card.waitFor({state: 'hidden', timeout: 5000});
  assert.equal(await card.getAttribute('data-feedshift-filtered'), '');
}

test('unpacked extension applies, persists and switches the YouTube Home filter', {timeout: 180000}, async t => {
  const profile = await mkdtemp(join(tmpdir(), 'feedshift-test-'));
  let context;
  let browser;
  try {
    if (process.env.FEEDSHIFT_CHROME) {
      context = await chromium.launchPersistentContext(profile, {
        executablePath: process.env.FEEDSHIFT_CHROME,
        ignoreDefaultArgs: ['--disable-extensions'],
        headless: true,
        args: ['--enable-unsafe-extension-debugging']
      });
      const debugging = await context.browser().newBrowserCDPSession();
      await debugging.send('Extensions.loadUnpacked', {path: __dirname});
    } else context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: true,
      args: ['--load-extension=' + __dirname, '--disable-extensions-except=' + __dirname]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', {timeout: 10000});
    const controllerUrl = new URL('index.html', worker.url()).href;
    const controller = await context.newPage();
    const pages = {};
    await controller.goto(controllerUrl);
    for (const [platform, feed] of Object.entries(feeds)) {
      const page = pages[platform] = await context.newPage();
      await page.route(feed.url, route => route.fulfill({contentType: 'text/html', body: feed.container}));
      await page.goto(feed.url);
      await append(page, feed, 'matching', feed.match);
      await append(page, feed, 'unrelated', feed.other);
      await visible(page, 'unrelated');

      const [first, second] = feed.topics.map(name => controller.getByRole('button', {name, exact: true}));
      await first.click();
      assert.equal(await controller.locator('#start').isDisabled(), true);
      await second.click();
      await controller.getByRole('button', {name: 'Start session'}).click();
      await hidden(page, 'unrelated');
      await visible(page, 'matching');
      await append(page, feed, 'new-card', feed.other);
      await hidden(page, 'new-card');
      await append(page, feed, 'textless', '');
      assert.equal(await page.locator('#textless').getAttribute('data-feedshift-filtered'), null);
      await page.evaluate(path => history.pushState({}, '', path), feed.next);
      await visible(page, 'unrelated');
      await page.evaluate(path => history.pushState({}, '', path), new URL(feed.url).pathname);
      await hidden(page, 'unrelated');
      await page.reload();
      await append(page, feed, 'matching', feed.match);
      await append(page, feed, 'unrelated', feed.other);
      await visible(page, 'matching');
      await hidden(page, 'unrelated');
      assert.equal(await page.locator('#feedshift-more, #feedshift-videos').count(), 0);
      t.diagnostic(platform + ' matched and hid cards, filtered a newly inserted card, and restored its filter after navigation and reload.');
    }

    // A cached page and its loader must be ignored. Simulate YouTube's
    // observer with a prefetch margin larger than the viewport.
    const home = pages.YouTube;
    await home.bringToFront();
    await home.evaluate(() => {
      const root = document.querySelector('ytd-browse');
      const cached = root.cloneNode(true);
      cached.hidden = true;
      cached.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
      cached.querySelector('ytd-rich-grid-renderer').append(document.createElement('ytd-continuation-item-renderer'));
      root.before(cached);
      document.querySelector('#matching').remove();
      const marker = document.createElement('ytd-continuation-item-renderer');
      marker.style.cssText = 'display:block;height:40px';
      root.querySelector('ytd-rich-grid-renderer').append(marker);
      let entries = 0;
      window.observer = new IntersectionObserver(changes => {
        for (const change of changes) {
          if (!change.isIntersecting || ++entries !== 2) continue;
          marker.insertAdjacentHTML('beforebegin', '<ytd-rich-item-renderer id="matching"><h3>JavaScript tutorial</h3></ytd-rich-item-renderer>');
          window.observer.disconnect();
        }
      }, {rootMargin:'3000px'});
      window.observer.observe(marker);
    });
    await visible(home,'unrelated');
    await visible(home,'matching');
    await hidden(home,'unrelated');
    await controller.close();
    const reopened = await context.newPage();
    await reopened.goto(controllerUrl);
    await reopened.getByRole('button', {name: 'Session active'}).waitFor();
    const power = reopened.getByRole('switch', {name:'Enable Feedshift on YouTube'});
    await power.click();
    for (const page of Object.values(pages)) await visible(page, 'unrelated');
    await reopened.reload();
    await reopened.locator('#power[aria-checked="false"]').waitFor();
    await power.click();
    for (const page of Object.values(pages)) await hidden(page, 'unrelated');
    await reopened.getByRole('button', {name: 'Original feed'}).click();
    await visible(pages.YouTube, 'unrelated');
    await pages.YouTube.locator('#feedshift-videos').waitFor({state: 'detached'});
    await pages.YouTube.reload();
    await append(pages.YouTube, feeds.YouTube, 'matching', feeds.YouTube.match);
    await append(pages.YouTube, feeds.YouTube, 'unrelated', feeds.YouTube.other);
    await visible(pages.YouTube, 'unrelated');
    await reopened.getByRole('button', {name: 'Resume filter'}).click();
    await hidden(pages.YouTube, 'unrelated');
    assert.equal(await reopened.getByText('Technology', {exact:true}).getAttribute('aria-pressed'), 'true');
    assert.equal(await reopened.getByRole('button', {name: 'Travel', exact: true}).isDisabled(), true);
    const keys = ['feed:YouTube'];
    const saved = await worker.evaluate(keys => chrome.storage.local.get(keys), keys);
    for (const [platform, feed] of Object.entries(feeds)) {
      assert.deepEqual(saved['feed:' + platform].selected, feed.topics);
    }

    const earlyCommit = await reopened.evaluate(() => chrome.runtime.sendMessage({
      type: 'commit', platform: 'YouTube', selected: ['Travel', 'Entertainment']
    }));
    assert.match(earlyCommit.error, /still running/);

    // Shorten one lock and let the popup observe the deadline passing.
    await worker.evaluate(state => chrome.storage.local.set({'feed:YouTube': {...state, until: Date.now() + 1500}}), saved['feed:YouTube']);
    await reopened.getByRole('button', {name: 'Confirm session'}).waitFor();
    await hidden(pages.YouTube, 'unrelated');
    await reopened.getByText('Technology', {exact:true}).click();
    await reopened.getByText('Education', {exact:true}).click();
    await reopened.getByRole('button', {name: 'Travel', exact: true}).click();
    await reopened.getByRole('button', {name: 'Entertainment', exact: true}).click();
    await hidden(pages.YouTube, 'unrelated');
    await reopened.getByRole('button', {name: 'Confirm session'}).click();
    await visible(pages.YouTube, 'unrelated');
    await hidden(pages.YouTube, 'matching');
  } finally {
    await context?.close();
    await browser?.close();
    await rm(profile, {recursive: true, force: true});
  }
});

function append(page, feed, id, text) {
  return page.locator(feed.destination).evaluate((node, markup) => {
    node.insertAdjacentHTML('beforeend', markup);
  }, feed.card(id, text));
}
