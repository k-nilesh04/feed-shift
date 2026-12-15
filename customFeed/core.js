const FeedCore = (() => {
  const topics = {
    Technology: ['technology', 'tech', 'coding', 'programming', 'software', 'developer', 'robotics', 'artificial intelligence', 'machine learning', 'chatgpt', 'cybersecurity', 'javascript', 'python'],
    Startups: ['startup', 'founder', 'fundraising', 'venture capital', 'entrepreneurship', 'pitch deck', 'seed round', 'bootstrapping'],
    Motivation: ['motivation', 'motivational', 'mindset', 'self improvement', 'inspiration', 'personal growth', 'productivity', 'self discipline'],
    Education: ['education', 'educational', 'learning', 'tutorial', 'lecture', 'lesson', 'study', 'explained', 'classroom', 'course'],
    Gaming: ['gaming', 'gamer', 'gameplay', 'video game', 'esports', 'minecraft', 'playstation', 'nintendo', 'xbox', 'fortnite', 'speedrun'],
    Entertainment: ['entertainment', 'movie', 'music', 'comedy', 'cinema', 'celebrity', 'stand up', 'anime', 'tv show', 'trailer'],
    Business: ['business', 'finance', 'investing', 'marketing', 'economy', 'management', 'stock market', 'accounting', 'sales strategy'],
    Fitness: ['fitness', 'workout', 'exercise', 'gym', 'strength training', 'running', 'weightlifting', 'bodybuilding', 'yoga', 'pilates'],
    News: ['news', 'breaking news', 'headline', 'journalism', 'current affairs', 'election', 'press conference', 'live updates'],
    Travel: ['travel', 'tourism', 'vacation', 'itinerary', 'backpacking', 'destination', 'road trip', 'travel vlog', 'sightseeing']
  };
  const homepages = {
    YouTube: 'https://www.youtube.com/',
    Instagram: 'https://www.instagram.com/',
    X: 'https://x.com/home'
  };
  const platforms = Object.keys(homepages);
  const patterns = Object.fromEntries(Object.entries(topics).map(([topic, keywords]) => {
    const alternatives = keywords.map(keyword => keyword.split(' ').join('[ -]?'));
    return [topic, new RegExp('\\b(?:' + alternatives.join('|') + ')(?:s|es)?\\b', 'i')];
  }));

  // Older installations saved a five-minute deadline without a duration.
  function deadline(state) {
    if (!state) return 0;
    return state.duration ? state.until : state.until - 240_000;
  }

  function session(platform, selected, prior, now = Date.now()) {
    if (!platforms.includes(platform) || !Array.isArray(selected) ||
        selected.length < 2 || selected.length > 3 ||
        new Set(selected).size !== selected.length ||
        selected.some(topic => !Object.hasOwn(topics, topic))) {
      throw new Error('Choose 2–3 unique topics.');
    }
    if (prior && now < deadline(prior)) {
      throw new Error('Your current session is still running.');
    }
    return {selected: [...selected], duration: 60_000, until: now + 60_000};
  }

  function matches(text, selected) {
    const normalized = text.normalize('NFKC').replace(/[\s_\p{Pd}]+/gu, ' ');
    return selected.some(topic => patterns[topic]?.test(normalized));
  }

  return {topics, homepages, platforms, deadline, session, matches, storageKey: platform => 'feed:' + platform};
})();
if (typeof module === 'object') module.exports = FeedCore;
