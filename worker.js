const FEEDS = {
  technology: 'Africa technology OR AI OR digital Nigeria',
  politics: 'Africa politics OR election OR government Nigeria'
};
const FALLBACK_FEEDS = {
  technology: 'https://techcabal.com/feed/',
  politics: 'https://www.premiumtimesng.com/tag/2027-elections/feed/'
};
const RSS_HEADERS = {
  accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
  'user-agent': 'Mozilla/5.0 (compatible; NaijaPulseHour/1.0)'
};
const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'Accept'
};
const CACHE_PREFIX = 'feed:';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...CORS_HEADERS
    }
  });
}

function googleNewsUrl(topic) {
  const url = new URL('https://news.google.com/rss/search');
  url.searchParams.set('q', FEEDS[topic]);
  url.searchParams.set('hl', 'en-NG');
  url.searchParams.set('gl', 'NG');
  url.searchParams.set('ceid', 'NG:en');
  return url.toString();
}

async function fetchRss(feedUrl) {
  try {
    const upstream = await fetch(feedUrl, {
      headers: RSS_HEADERS,
      cf: { cacheTtl: 300, cacheEverything: true }
    });
    if (!upstream.ok) return null;
    const xml = await upstream.text();
    if (!xml.includes('<rss') || xml.length > 2_000_000) return null;
    return xml;
  } catch (error) {
    return null;
  }
}

async function fetchFreshFeed(topic) {
  const primaryXml = await fetchRss(googleNewsUrl(topic));
  if (primaryXml) return { xml: primaryXml, source: 'google-news' };

  const fallbackXml = await fetchRss(FALLBACK_FEEDS[topic]);
  if (!fallbackXml) return null;
  return {
    xml: fallbackXml,
    source: topic === 'technology' ? 'techcabal' : 'premium-times-2027-elections'
  };
}

async function readSavedFeed(env, topic) {
  try {
    const value = await env.FEED_KV.get(`${CACHE_PREFIX}${topic}`);
    if (!value) return null;
    const saved = JSON.parse(value);
    if (typeof saved.xml !== 'string' || !saved.xml.includes('<rss')) return null;
    return {
      xml: saved.xml,
      source: typeof saved.source === 'string' ? saved.source : 'saved-feed',
      updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : ''
    };
  } catch (error) {
    return null;
  }
}

async function saveFeed(env, topic, feed) {
  const saved = { ...feed, updatedAt: new Date().toISOString() };
  await env.FEED_KV.put(`${CACHE_PREFIX}${topic}`, JSON.stringify(saved));
  return saved;
}

async function refreshTopic(env, topic) {
  const fresh = await fetchFreshFeed(topic);
  if (!fresh) return { topic, updated: false, reason: 'all-upstreams-failed' };

  try {
    const saved = await saveFeed(env, topic, fresh);
    return { topic, updated: true, source: saved.source, updatedAt: saved.updatedAt };
  } catch (error) {
    return { topic, updated: false, reason: 'kv-write-failed' };
  }
}

async function refreshAll(env) {
  const results = await Promise.all(Object.keys(FEEDS).map((topic) => refreshTopic(env, topic)));
  console.log(JSON.stringify({ event: 'hourly-feed-refresh', results }));
  return results;
}

function rssResponse(feed) {
  return new Response(feed.xml, {
    headers: {
      'content-type': 'application/rss+xml; charset=utf-8',
      'cache-control': 'public, max-age=300, s-maxage=600',
      'x-content-type-options': 'nosniff',
      'vary': 'accept-encoding',
      'x-feed-source': feed.source,
      ...(feed.updatedAt ? { 'x-feed-updated': feed.updatedAt } : {}),
      ...CORS_HEADERS
    }
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') {
      return json({ ok: true, service: 'Naija Pulse Hour feed proxy' });
    }
    if (url.pathname !== '/api/feed') return env.ASSETS.fetch(request);
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...CORS_HEADERS, 'access-control-max-age': '86400' }
      });
    }
    if (request.method !== 'GET') {
      return new Response('Method not allowed', {
        status: 405,
        headers: { allow: 'GET, OPTIONS', ...CORS_HEADERS }
      });
    }

    const topic = url.searchParams.get('topic');
    if (!FEEDS[topic]) return json({ error: 'Choose technology or politics.' }, 400);

    const saved = await readSavedFeed(env, topic);
    if (saved) return rssResponse(saved);

    // On first deploy, respond with a live feed and seed KV in the background.
    const fresh = await fetchFreshFeed(topic);
    if (!fresh) {
      return json({ error: 'The feed is not cached yet and all upstream feeds are temporarily unavailable.' }, 502);
    }
    ctx.waitUntil(saveFeed(env, topic, fresh).catch((error) => {
      console.error(`Unable to seed KV for ${topic}:`, error);
    }));
    return rssResponse(fresh);
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(refreshAll(env));
  }
};
