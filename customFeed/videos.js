const FeedVideos = (() => {
  // Read JSON only. Never execute page scripts or insert markup from search.
  function parse(html, topic) {
    const marker = /(?:var\s+ytInitialData|window\s*\[["']ytInitialData["']\])\s*=\s*/.exec(html);
    if (!marker) return [];
    const start = marker.index + marker[0].length;
    const end = html.indexOf('</script>', start);
    if (end < 0) return [];
    const data = JSON.parse(html.slice(start, html.lastIndexOf('}', end) + 1));
    const sections = data.contents?.twoColumnSearchResultsRenderer?.primaryContents
      ?.sectionListRenderer?.contents || [];
    const text = field => field?.simpleText || field?.runs?.map(r => r.text).join('') || '';
    const videos = [];
    for (const section of sections) {
      for (const {videoRenderer: video} of section.itemSectionRenderer?.contents || []) {
        if (!video || !/^[\w-]{11}$/.test(video.videoId)) continue;
        const title = text(video.title);
        if (title) videos.push({id: video.videoId, topic, title, channel: text(video.ownerText),
          age: text(video.publishedTimeText), url: location.origin + '/watch?v=' + video.videoId});
      }
    }
    return videos;
  }

  function mix(groups, excluded) {
    const used = new Set(excluded), result = [];
    for (let i = 0; i < Math.max(0, ...groups.map(g => g.length)); i++) {
      for (const group of groups) {
        const video = group[i];
        if (!video || used.has(video.url)) continue;
        used.add(video.url);
        result.push(video);
        if (result.length === 6) return result;
      }
    }
    return result;
  }

  function create(topics, history, remember) {
    const root = document.createElement('section');
    root.id = 'feedshift-videos';
    const heading = document.createElement('strong');
    heading.textContent = 'Videos for you';
    const button = document.createElement('button');
    button.textContent = 'Load more videos';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const grid = document.createElement('div');
    root.append(heading, button, status, grid);
    const shown = new Set();
    let current = new Set(), request, round = 0;

    function link(parent, title, url) {
      const a = document.createElement('a');
      a.href = url;
      a.textContent = title;
      parent.append(a);
      return a;
    }
    function card(video) {
      const a = link(grid, video.title, video.url);
      const image = document.createElement('img');
      image.src = 'https://i.ytimg.com/vi/' + video.id + '/mqdefault.jpg';
      image.alt = '';
      a.prepend(image);
      const meta = document.createElement('small');
      meta.textContent = [video.topic, video.channel, video.age].filter(Boolean).join(' · ');
      a.append(meta);
    }
    async function load() {
      const controller = request = new AbortController();
      button.disabled = true;
      status.textContent = 'Finding videos on YouTube…';
      const timer = setTimeout(() => controller.abort(), 12000);
      const groups = await Promise.all(topics.map(async topic => {
        const terms = FeedCore.topics[topic];
        const query = round ? topic + ' ' + terms[1 + (round - 1) % (terms.length - 1)] : topic;
        try {
          const res = await fetch('/results?search_query=' + encodeURIComponent(query),
            {signal: controller.signal, credentials: 'omit', cache: 'no-store'});
          return res.ok ? parse(await res.text(), topic) : [];
        } catch { return []; }
      }));
      clearTimeout(timer);
      const previous = await history;
      if (request !== controller) return;
      const videos = mix(groups, [...current, ...shown, ...previous.map(p => p.url)]);
      round++;
      button.disabled = false;
      status.textContent = videos.length ? 'From YouTube search · ' :
        'No new videos found. Try again or search YouTube · ';
      for (const topic of topics) link(status, topic, '/results?search_query=' + encodeURIComponent(topic));
      if (!videos.length) return;
      grid.replaceChildren();
      for (const video of videos) {
        shown.add(video.url);
        card(video);
      }
      remember(videos.map(({url, title}) => ({url, title: title.slice(0, 110)})));
    }
    button.onclick = load;
    return {
      mount(target, urls) {
        current = urls;
        if (root.parentElement !== target) target.prepend(root);
        if (!request) load();
      },
      remove() {
        request?.abort();
        request = null;
        root.remove();
      }
    };
  }
  return {parse, mix, create};
})();
if (typeof module === 'object') module.exports = FeedVideos;
