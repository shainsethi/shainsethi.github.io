/* GET /api/visits: the number of visits, for the laptop on the first screen. Asked from here and not from the page, because Brave and ad blockers stop every request to goatcounter.com */
export async function GET() {
  const headers = { 'access-control-allow-origin': '*' };
  try {
    // any start before the first visit gives them all; another one every hour gets past an old answer stuck in their cache
    const start = new Date(9467e8 + Math.floor(Date.now() / 36e5) % 9000 * 864e5).toISOString().slice(0, 10);
    const r = await fetch(`https://shainsethi.goatcounter.com/counter//.json?start=${start}`, { signal: AbortSignal.timeout(5000) });
    const visits = r.ok ? +String((await r.json()).count).replace(/\D/g, '') : 0; // it comes as '1,234'
    if (!visits) throw new Error(`goatcounter ${r.status}`);
    return Response.json({ visits }, { headers: { ...headers, 'cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch (e) { console.error(e.message); return Response.json({ visits: 0 }, { status: 502, headers }); }
}
