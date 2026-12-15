# Feedshift

Feedshift filters the desktop home feeds on YouTube, Instagram, and X. Each platform has independent interests and a one-minute session.

1. Open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**. Select this folder.
2. Refresh any supported feed that was open before installation.
3. Open Feedshift from the Chrome toolbar, select a platform and two or three interests, and click **Start session**. Use **Open home feed** to go to that platform.
4. When the timer reaches zero, edit your interests and click **Confirm session** to apply them. Your previous interests keep filtering the feed until then.

5. Click **Original feed** at any time to restore all posts for that platform, including in other open tabs. **Resume filter** restores your topics. Pausing does not reset the one-minute limit on changing topics.

On YouTube Home, **Videos for you** requests public YouTube search results for each selected topic when you activate the filter or reload. **Load more videos** varies the search terms. The shelf mixes up to six video links with thumbnails, skipping recently displayed URLs in the current tab. Searches send your topic terms to YouTube without cookies. When YouTube blocks a request or results run out, use the search links. These are search results, not a guarantee of recent uploads or unwatched videos.

On Instagram and X, reload a filtered home feed to open **More for you**. It links to X video searches or Instagram hashtags for the selected topics and up to four matching posts previously loaded in that tab that are absent from the current feed. Click its heading to collapse it. On first use or when no suitable links were found, only topic links appear. Feedshift keeps up to 30 matching links and short excerpts per tab in browser session memory. Closing the tab clears them. No external recommendation service is used.

Feedshift uses English keywords in titles, captions, and available descriptions. It hides unrelated cards it can read, leaves cards without readable text visible, and applies the same rules to cards added as you scroll. Filtering happens in the browser. The sites still supply the posts and recommendations.

## Test

`npm test` checks session rules and topic matching. The browser suite loads the unpacked extension in an isolated Chromium profile and exercises the popup, service worker, and content scripts against sample home feeds for all three platforms.

```sh
npm ci
npx playwright install chromium
npm run test:browser
```
