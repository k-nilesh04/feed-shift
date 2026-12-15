# Feedshift

Feedshift filters the desktop home feeds on YouTube, Instagram, and X. Each platform has independent interests and a five-minute session.

1. Open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**. Select this folder.
2. Refresh any supported feed that was open before installation.
3. Open Feedshift from the Chrome toolbar, select a platform and two or three interests, and click **Start session**. Use **Open home feed** to go to that platform.
4. When the timer reaches zero, edit your interests and click **Confirm session** to apply them. Your previous interests keep filtering the feed until then.

Feedshift uses English keywords in titles, captions, and available descriptions. It hides unrelated cards it can read, leaves cards without readable text visible, and applies the same rules to cards added as you scroll. Filtering happens in the browser. The sites still supply the posts and recommendations.

## Test

`npm test` checks session rules and topic matching. The browser suite loads the unpacked extension in an isolated Chromium profile and exercises the popup, service worker, and content scripts against sample home feeds for all three platforms.

```sh
npm ci
npx playwright install chromium
npm run test:browser
```
