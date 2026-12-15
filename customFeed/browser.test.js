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
  Instagram: {
    url: 'https://www.instagram.com/',
    container: '<main></main>',
    destination: 'main',
    card: (id, text) => '<article id="' + id + '"><span dir="auto">' + text + '</span></article>',
    topics: ['Fitness', 'Motivation'],
    match: '#StrengthTraining',
    other: 'Venture capital and startups',
    next: '/explore/'
  },
  X: {
    url: 'https://x.com/home',
    container: '<main data-testid="primaryColumn"></main>',
    destination: 'main',
    card: (id, text) => '<div id="' + id + '" data-testid="cellInnerDiv"><article data-testid="tweet"><div data-testid="tweetText">' + text + '</div></article></div>',
    topics: ['Business', 'News'],
    match: 'Stock market headlines',
    other: 'Minecraft gameplay',
    next: '/explore'
  }
};

async function visible(page, id) {
  await page.locator('#' + id).waitFor({state: 'visible', timeout: 5000});
}

async function hidden(page, id) {
  const card = page.locator('#' + id);
  await card.waitFor({state: 'hidden', timeout: 5000});
  assert.equal(await card.getAttribute('data-feedshift-filtered'), '');
}

test('unpacked extension applies, persists and switches independent home-feed filters', {timeout: 180000}, async t => {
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
      if (platform === 'YouTube') {
        await page.route('https://i.ytimg.com/**', route => route.abort());
        await page.route('https://www.youtube.com/results?**', route => {
          const prefix = route.request().url().includes('Technology') ? 'T' : 'E';
          const contents = Array.from({length: 20}, (_, i) => ({videoRenderer: {
            videoId: prefix + String(i).padStart(10, '0'), title: {simpleText: 'Video ' + i}
          }}));
          const data = {contents: {twoColumnSearchResultsRenderer: {primaryContents: {
            sectionListRenderer: {contents: [{itemSectionRenderer: {contents}}]}
          }}}};
          return route.fulfill({contentType: 'text/html', body: '<script>var ytInitialData = ' + JSON.stringify(data) + ';</script>'});
        });
      }
      await page.goto(feed.url);
      await append(page, feed, 'matching', feed.match);
      await append(page, feed, 'unrelated', feed.other);
      await visible(page, 'unrelated');

      await controller.getByRole('button', {name: platform, exact: true}).click();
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
      const path = {YouTube: '/watch?v=abc', Instagram: '/p/abc/', X: '/creator/status/123'}[platform];
      await page.locator('#matching').evaluate((item, path) => {
        const link = document.createElement('a');
        link.href = path;
        item.append(link);
      }, path);
      await worker.evaluate(async path => {
        for (let i = 0; i < 100; i++) {
          const cache = await chrome.storage.session.get(null);
          if (Object.values(cache).some(entry => entry.posts.some(post => post.url.endsWith(path)))) return;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw Error('Missing matching post');
      }, path);
      if (platform === 'YouTube') {
        const cards = page.locator('#feedshift-videos div a');
        await cards.nth(5).waitFor();
        const links = () => cards.evaluateAll(nodes => nodes.map(a => a.href));
        const before = await links();
        await page.reload();
        await cards.nth(5).waitFor();
        const after = await links();
        assert.equal(new Set([...before, ...after]).size, 12);
        await page.getByRole('button', {name: 'Load more videos'}).click();
        await page.waitForFunction(url => document.querySelector('#feedshift-videos div a')?.href !== url, after[0]);
        assert.equal(new Set([...before, ...after, ...await links()]).size, 18);
      } else {
        await page.reload();
        await visible(page, 'feedshift-more');
        const more = page.locator('#feedshift-more a');
        await more.nth(2).waitFor();
        assert.equal(await more.nth(2).getAttribute('href'), new URL(path, feed.url).href);
        assert.deepEqual((await more.allTextContents()).slice(0, 2), feed.topics);
      }
      await append(page, feed, 'matching', feed.match);
      await append(page, feed, 'unrelated', feed.other);
      await visible(page, 'matching');
      await hidden(page, 'unrelated');
      t.diagnostic(platform + ' matched and hid cards, filtered a newly inserted card, and restored its filter after navigation and reload.');
    }

    await controller.close();
    const reopened = await context.newPage();
    await reopened.goto(controllerUrl);
    await reopened.getByRole('button', {name: 'Session active'}).waitFor();
    await reopened.getByRole('button', {name: 'Original feed'}).click();
    await visible(pages.YouTube, 'unrelated');
    await pages.YouTube.locator('#feedshift-videos').waitFor({state: 'detached'});
    await hidden(pages.X, 'unrelated');
    await pages.YouTube.reload();
    await append(pages.YouTube, feeds.YouTube, 'matching', feeds.YouTube.match);
    await append(pages.YouTube, feeds.YouTube, 'unrelated', feeds.YouTube.other);
    await visible(pages.YouTube, 'unrelated');
    await reopened.getByRole('button', {name: 'Resume filter'}).click();
    await hidden(pages.YouTube, 'unrelated');
    assert.equal(await reopened.getByRole('button', {name: 'Technology', exact: true}).getAttribute('aria-pressed'), 'true');
    assert.equal(await reopened.getByRole('button', {name: 'Travel', exact: true}).isDisabled(), true);
    const keys = ['feed:YouTube', 'feed:Instagram', 'feed:X'];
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
    await reopened.getByRole('button', {name: 'Technology', exact: true}).click();
    await reopened.getByRole('button', {name: 'Education', exact: true}).click();
    await reopened.getByRole('button', {name: 'Travel', exact: true}).click();
    await reopened.getByRole('button', {name: 'Entertainment', exact: true}).click();
    await hidden(pages.YouTube, 'unrelated');
    await reopened.getByRole('button', {name: 'Confirm session'}).click();
    await visible(pages.YouTube, 'unrelated');
    await hidden(pages.YouTube, 'matching');
    await hidden(pages.Instagram, 'unrelated');
    await hidden(pages.X, 'unrelated');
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
