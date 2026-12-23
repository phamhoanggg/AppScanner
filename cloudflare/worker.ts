/**
 * Optional Cloudflare Worker proxy for live on-demand App Store (iTunes) keyword lookups.
 * Deploy with: `npx wrangler deploy` inside cloudflare/
 */
export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    if (url.pathname === '/api/itunes-search') {
      const term = url.searchParams.get('term') || '';
      const country = url.searchParams.get('country') || 'us';
      const limit = Math.min(25, Number(url.searchParams.get('limit') || '15'));

      if (!term.trim()) {
        return new Response(JSON.stringify({ error: 'Missing term parameter' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const upstream = `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&country=${encodeURIComponent(country)}&entity=software&genreId=6014&limit=${limit}`;

      const res = await fetch(upstream);
      const body = await res.text();
      return new Response(body, {
        status: res.status,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=1800',
        },
      });
    }

    return new Response(
      JSON.stringify({
        service: 'appscanner-worker',
        endpoints: ['/api/itunes-search?term=screw+puzzle&country=us&limit=15'],
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  },
};
