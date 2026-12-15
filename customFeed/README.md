# Feedshift

Feedshift filters the desktop home feeds on YouTube, Instagram, and X. Each platform has independent interests and a one-minute session.

The **Feedshift ON/OFF** switch at the top of the toolbar popup controls filtering across all supported tabs. OFF restores the original feeds and stops loading retries. ON reuses saved selections and respects individually paused platforms. The one-minute deadline keeps running.

At the bottom of a filtered feed, Feedshift signals the site to check for more posts. On YouTube it also briefly moves the loading marker out of view to trigger the next batch. Retries stop after three attempts without new cards or eight total attempts before further user input. Sites determine which posts are available.

1. Open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**. Select this folder.
2. Refresh any supported feed that was open before installation.
3. Open Feedshift from the Chrome toolbar, select a platform and two or three interests, and click **Start session**. Use **Open home feed** to go to that platform.
4. When the timer reaches zero, edit your interests and click **Confirm session** to apply them. Your previous interests keep filtering the feed until then.

5. Click **Original feed** at any time to restore all posts for that platform, including in other open tabs. **Resume filter** restores your topics. Pausing does not reset the one-minute limit on changing topics.

Feedshift uses the existing home feeds. On YouTube Home, when All is active, it can select one matching native topic chip on activation or reload. Original feed returns that selection to All. A manually selected different topic is left alone. If no supported chip is available, Feedshift filters the supplied cards locally, as it does on Instagram and X. No separate feed, search fetches, or post history are added. The platforms control which recommendations are available.

Feedshift uses English keywords in titles, captions, and available descriptions. It hides unrelated cards it can read, leaves cards without readable text visible, and applies the same rules to cards added as you scroll. Filtering happens in the browser. The sites still supply the posts and recommendations.

## Test

`npm test` checks session rules and topic matching. The browser suite loads the unpacked extension in an isolated Chromium profile and exercises the popup, service worker, and content scripts against sample home feeds for all three platforms.

```sh
npm ci
npx playwright install chromium
npm run test:browser
```
