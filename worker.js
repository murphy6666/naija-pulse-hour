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

function rssResponse(xml, source) {
  return new Response(xml, {
    headers: {
      'content-type': 'application/rss+xml; charset=utf-8',
      'cache-control': 'public, max-age=300, s-maxage=600',
      'x-content-type-options': 'nosniff',
      'vary': 'accept-encoding',
      'x-feed-source': source,
      ...CORS_HEADERS
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') return json({ ok: true, service: 'Naija Pulse Hour feed proxy' });
    if (url.pathname !== '/api/feed') return env.ASSETS.fetch(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS_HEADERS, 'access-control-max-age': '86400' } });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, OPTIONS', ...CORS_HEADERS } });

    const topic = url.searchParams.get('topic');
    const query = FEEDS[topic];
    if (!query) return json({ error: 'Choose technology or politics.' }, 400);

    const feedUrl = new URL('https://news.google.com/rss/search');
    feedUrl.searchParams.set('q', query);
    feedUrl.searchParams.set('hl', 'en-NG');
    feedUrl.searchParams.set('gl', 'NG');
    feedUrl.searchParams.set('ceid', 'NG:en');

    const primaryXml = await fetchRss(feedUrl.toString());
    if (primaryXml) return rssResponse(primaryXml, 'google-news');

    const fallbackXml = await fetchRss(FALLBACK_FEEDS[topic]);
    if (fallbackXml) {
      const source = topic === 'technology' ? 'techcabal' : 'premium-times-2027-elections';
      return rssResponse(fallbackXml, source);
    }
    return json({ error: 'The primary and publisher fallback feeds are temporarily unavailable.' }, 502);
  }
};
