const FEEDS = {
  technology: 'Africa technology OR AI OR digital Nigeria',
  politics: 'Africa politics OR election OR government Nigeria'
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') return json({ ok: true, service: 'Naija Pulse Hour feed proxy' });
    if (url.pathname !== '/api/feed') return env.ASSETS.fetch(request);
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET' } });

    const topic = url.searchParams.get('topic');
    const query = FEEDS[topic];
    if (!query) return json({ error: 'Choose technology or politics.' }, 400);

    const feedUrl = new URL('https://news.google.com/rss/search');
    feedUrl.searchParams.set('q', query);
    feedUrl.searchParams.set('hl', 'en-NG');
    feedUrl.searchParams.set('gl', 'NG');
    feedUrl.searchParams.set('ceid', 'NG:en');

    try {
      const upstream = await fetch(feedUrl.toString(), {
        headers: { accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8' },
        cf: { cacheTtl: 600, cacheEverything: true }
      });
      if (!upstream.ok) return json({ error: 'The upstream news feed is temporarily unavailable.' }, 502);
      const xml = await upstream.text();
      if (!xml.includes('<rss') || xml.length > 2_000_000) return json({ error: 'The upstream response was not a usable RSS feed.' }, 502);
      return new Response(xml, {
        headers: {
          'content-type': 'application/rss+xml; charset=utf-8',
          'cache-control': 'public, max-age=300, s-maxage=600',
          'x-content-type-options': 'nosniff',
          'vary': 'accept-encoding'
        }
      });
    } catch (error) {
      return json({ error: 'Could not reach the upstream news feed.' }, 502);
    }
  }
};
