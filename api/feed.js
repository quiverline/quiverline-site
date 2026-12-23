// Quiverline board feed — same-origin proxy for the public Clanker API.
// The Clanker API sends no CORS headers, so the browser board reads
// trending pools + newest launches through here instead. Read-only
// public data for Base (8453). No keys, no signing, no transactions.
const CLANKER = "https://www.clanker.world/api";
const CHAIN_ID = 8453;

async function getJson(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: { accept: "application/json", "user-agent": "quiverline-feed/1.0" },
    });
    if (!res.ok) throw new Error("upstream " + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  try {
    const [trending, launches] = await Promise.all([
      getJson(CLANKER + "/tokens/trending"),
      getJson(CLANKER + "/tokens?limit=20"),
    ]);
    const rows = ((launches && launches.data) || [])
      .filter((t) => (t.chain_id == null ? CHAIN_ID : t.chain_id) === CHAIN_ID)
      .map((t) => ({
        contract_address: t.contract_address || null,
        name: t.name || null,
        symbol: t.symbol || null,
        type: t.type || null,
        pair: t.pair || null,
        pool_address: t.pool_address || null,
        created_at: t.created_at || t.deployed_at || null,
        img_url: t.img_url || null,
        priceUsd: typeof t.priceUsd === "number" ? t.priceUsd : null,
      }));
    res.setHeader("cache-control", "public, s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json({
      trending: (trending && trending.trending) || [],
      launches: rows,
      source: "Clanker API (trending + newest launches, Base 8453)",
      timestamp: new Date().toISOString(),
    });
  } catch (e) {
    return res.status(502).json({ error: "Clanker API did not answer: " + (e.message || e) });
  }
}
