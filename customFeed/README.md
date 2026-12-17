# Feedshift for YouTube

Load the customFeed folder using Developer mode → Load unpacked in chrome://extensions. For an existing installation, replace the files in the same folder and click Reload on the extension. Refresh open tabs after updating.

Open YouTube Home and choose two or three interests in the toolbar popup. Start session applies the filter. After one minute, choose new interests and click Confirm session. The current filter stays active until you confirm. Original feed pauses filtering and Resume filter restores it. The ON/OFF switch persists across reloads. Neither control resets the timer.

The content script runs only on youtube.com and www.youtube.com so it can detect navigation back to Home. Filtering is limited to the Home path. The extension keeps the existing YouTube settings and ignores older unrelated preferences.

When All is selected, Feedshift can click a matching native topic on activation or reload. A manual topic is preserved. English keywords filter readable titles. Cards without text remain visible. YouTube supplies the recommendations and can repeat videos. Feedshift does not fetch search results or replace the homepage.

Near the bottom, the extension retries loading up to three times without new cards or eight times before another downward scroll, swipe, wheel or key input. If nothing matches, native cards stay visible until a match arrives. If loading stalls on hidden cards, up to eight trailing cards become visible so you can keep scrolling. A new batch restores filtering. OFF and Original feed stop retries.

Run npm test for logic checks. For the unpacked extension test, install dependencies and Chromium with npm ci and npx playwright install chromium, then run npm run test:browser. The test uses simulated YouTube cards.

Version 1.6.2 ignores hidden cached pages and nested shelf loaders. It briefly hides and restores the active continuation marker to reset visibility even with large prefetch margins. The toolbar popup shows counts for the current YouTube Home tab and whether a continuation marker exists. The counts stay in the extension and do not include account details or titles. If the popup reports no connection, refresh the YouTube tab after reloading the extension.
