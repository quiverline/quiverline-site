// Quiverline MCP server — read-only tools for Base (8453) + Clanker.
// Stateless Streamable HTTP (JSON-RPC 2.0). No auth: every tool is read-only.
// This server never accepts private keys or seeds, never signs, never sends
// transactions or approvals. Data comes from the Base RPC, the public
// Clanker API (server-side), and GeckoTerminal / DexScreener indexers.

const RPC = process.env.BASE_RPC || "https://mainnet.base.org";
const CHAIN_ID = 8453;
const GECKO = "https://api.geckoterminal.com/api/v2";
const DEX = "https://api.dexscreener.com";
const CLANKER = "https://www.clanker.world/api";
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER = { name: "quiverline", version: "2.0.0" };

// Canonical Base contracts Quiverline tracks; same symbol at another
// address is treated as a copycat by guard_check / copycat_check.
// $QUIVERLINE deliberately has NO entry: there is no official
// $QUIVERLINE contract on Base yet, so no Base address may be treated
// as canonical for that symbol. Add it here only when the official
// Base contract is announced.
const CANONICAL = {
  WETH: "0x4200000000000000000000000000000000000006",
  USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
};
const NO_OFFICIAL_BASE_CA = new Set(["QUIVERLINE"]);

const ADDR = /^0x[0-9a-fA-F]{40}$/;
const cache = new Map();
const rate = new Map();

function now() { return new Date().toISOString(); }
function num(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }
function round(v, d = 4) { return v == null ? null : Math.round(v * 10 ** d) / 10 ** d; }

async function fetchJson(url, opts = {}, ttlMs = 30000) {
  const key = (opts.method || "GET") + " " + url + (opts.body || "");
  if (ttlMs > 0) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.data;
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: ctl.signal,
      headers: { accept: "application/json", "user-agent": "quiverline-mcp/2.0", ...(opts.headers || {}) },
    });
    if (!res.ok) throw new Error(`upstream ${res.status} from ${new URL(url).hostname}`);
    const data = await res.json();
    if (ttlMs > 0) cache.set(key, { at: Date.now(), data });
    return data;
  } finally { clearTimeout(timer); }
}

let rpcId = 0;
async function rpc(method, params = []) {
  const data = await fetchJson(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  }, method === "eth_blockNumber" || method === "eth_gasPrice" ? 5000 : 15000);
  if (data.error) throw new Error(`RPC ${method}: ${data.error.message || "error"}`);
  return data.result;
}
const hexNum = (h) => (h == null ? null : Number(BigInt(h)));

// ------------------------------------------------------------- Clanker ---

// Clanker tax extension rates are scaled so 1,000,000 = 1% (2,000,000 = 2%).
function taxPctOf(token) {
  const fees = token?.extensions?.tax?.fees;
  if (!fees) return null;
  const buy = num(fees.buyTaxRate), sell = num(fees.sellTaxRate);
  if (buy == null && sell == null) return null;
  return {
    buyTaxPct: buy == null ? null : round(buy / 1e6, 4),
    sellTaxPct: sell == null ? null : round(sell / 1e6, 4),
    recipients: Array.isArray(fees.recipients)
      ? fees.recipients.map((r) => ({ recipient: r.recipient || null, bps: r.bps ?? null, isCreator: !!r.isCreator }))
      : [],
  };
}

function clankerRow(t) {
  if (!t) return null;
  const socials = {};
  for (const s of t.socialLinks || []) if (s?.name && s?.link) socials[s.name] = s.link;
  for (const s of t.metadata?.socialMediaUrls || []) if (s?.platform && s?.url && !socials[s.platform]) socials[s.platform] = s.url;
  return {
    address: t.contract_address || null,
    name: t.name || null,
    symbol: t.symbol || null,
    type: t.type || null,
    pair: t.pair || null,
    chainId: t.chain_id ?? CHAIN_ID,
    deployer: t.msg_sender || t.admin || null,
    admin: t.admin || null,
    poolAddress: t.pool_address || null,
    factoryAddress: t.factory_address || null,
    createdAt: t.created_at || t.deployed_at || null,
    imageUrl: t.img_url || null,
    description: t.description || t.metadata?.description || null,
    website: socials.website || null,
    twitter: socials.x || socials.twitter || null,
    tax: taxPctOf(t),
    priceUsd: num(t.priceUsd),
  };
}

async function clankerSearch(query) {
  const data = await fetchJson(`${CLANKER}/tokens/search?q=${encodeURIComponent(query)}`);
  return (data.data || []).filter((t) => (t.chain_id ?? CHAIN_ID) === CHAIN_ID);
}

async function clankerToken(address) {
  try {
    const rows = await clankerSearch(address.toLowerCase());
    const hit = rows.find((t) => (t.contract_address || "").toLowerCase() === address.toLowerCase());
    return hit ? clankerRow(hit) : null;
  } catch { return null; }
}

async function geckoPoolsForToken(address) {
  const data = await fetchJson(`${GECKO}/networks/base/tokens/${address.toLowerCase()}/pools?include=dex,base_token,quote_token`);
  return { pools: data.data || [], included: data.included || [] };
}

function poolRow(pool, included = [], venue = null) {
  const a = pool.attributes || {};
  const dexId = pool.relationships?.dex?.data?.id || venue || null;
  const baseId = pool.relationships?.base_token?.data?.id || "";
  const base = included.find((i) => i.id === baseId);
  const tx = a.transactions?.h24 || {};
  return {
    pool: a.address,
    name: a.name,
    dex: dexId,
    venue: venue || dexId,
    baseToken: base?.attributes?.address || baseId.replace(/^base_/, "") || null,
    symbol: base?.attributes?.symbol || (a.name || "").split("/")[0].trim() || null,
    priceUsd: num(a.base_token_price_usd),
    volume24hUsd: num(a.h24_volume_usd ?? a.volume_usd?.h24),
    liquidityUsd: num(a.reserve_in_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    change24hPct: num(a.price_change_percentage?.h24),
    change1hPct: num(a.price_change_percentage?.h1),
    txns24h: (tx.buys != null || tx.sells != null) ? (tx.buys || 0) + (tx.sells || 0) : num(a.h24_tx_count),
    poolCreatedAt: a.pool_created_at || null,
  };
}

async function dexPairs(address) {
  try {
    const data = await fetchJson(`${DEX}/latest/dex/tokens/${address.toLowerCase()}`);
    return (data.pairs || []).filter((p) => p.chainId === "base");
  } catch { return []; }
}

function requireAddress(args, field = "address") {
  const v = args?.[field];
  if (typeof v !== "string" || !ADDR.test(v)) throw new Error(`"${field}" must be a 0x-prefixed 40-hex address`);
  return v.toLowerCase();
}
function clampLimit(args, def = 10, max = 25) {
  const n = Math.floor(Number(args?.limit ?? def));
  return Number.isFinite(n) ? Math.min(max, Math.max(1, n)) : def;
}

// ---------------------------------------------------------------- tools ---

async function chainStatus() {
  const [chainId, block, gasPrice] = await Promise.all([
    rpc("eth_chainId"), rpc("eth_blockNumber"), rpc("eth_gasPrice"),
  ]);
  return {
    chain: "Base", chainId: hexNum(chainId), expectedChainId: CHAIN_ID,
    latestBlock: hexNum(block),
    gasPriceGwei: round(hexNum(gasPrice) / 1e9, 6),
    source: "Base RPC", timestamp: now(),
  };
}

async function tokenIntel(args) {
  const address = requireAddress(args);
  const [launch, gecko, pairs, code] = await Promise.all([
    clankerToken(address),
    geckoPoolsForToken(address).catch(() => ({ pools: [], included: [] })),
    dexPairs(address),
    rpc("eth_getCode", [address, "latest"]).catch(() => null),
  ]);
  const pools = gecko.pools.map((p) => poolRow(p, gecko.included))
    .sort((x, y) => (y.liquidityUsd || 0) - (x.liquidityUsd || 0));
  if (!launch && pools.length === 0 && pairs.length === 0 && code === "0x") {
    throw new Error("No Clanker launch, pool, or contract found for this address on Base");
  }
  return {
    address,
    name: launch?.name || pools[0]?.name?.split("/")[0].trim() || pairs[0]?.baseToken?.name || null,
    symbol: launch?.symbol || pools[0]?.symbol || pairs[0]?.baseToken?.symbol || null,
    isContract: code == null ? null : code !== "0x",
    clanker: launch,
    pools: pools.slice(0, 5),
    dexScreenerPairs: pairs.slice(0, 3).map((p) => ({
      dex: p.dexId, pair: p.pairAddress, priceUsd: num(p.priceUsd),
      volume24hUsd: p.volume?.h24 ?? null, liquidityUsd: p.liquidity?.usd ?? null,
      url: p.url,
    })),
    sources: ["Clanker API", "GeckoTerminal", "DexScreener", "Base RPC"],
    timestamp: now(),
  };
}

function scoreToken({ launch, pools, isContract, symbol, address }) {
  const factors = [];
  const add = (factor, points, max, reason) => factors.push({ factor, points, max, reason });
  add("contract", isContract == null ? 5 : isContract ? 10 : 0, 10,
    isContract == null ? "RPC check unavailable; contract presence unverified"
      : isContract ? "Contract code exists on Base" : "No contract code at this address");
  add("clanker_launch", launch ? 15 : 0, 15,
    launch ? `Clanker launch found (type: ${launch.type || "unknown"})` : "Not a Clanker launch");
  const liq = Math.max(0, ...pools.map((p) => p.liquidityUsd || 0));
  add("liquidity", liq >= 50000 ? 20 : liq >= 10000 ? 16 : liq >= 2000 ? 11 : liq >= 500 ? 6 : liq > 0 ? 3 : 0, 20,
    `Deepest pool liquidity $${Math.round(liq).toLocaleString("en-US")}`);
  const vol = Math.max(0, ...pools.map((p) => p.volume24hUsd || 0));
  add("volume", vol >= 50000 ? 15 : vol >= 10000 ? 12 : vol >= 1000 ? 8 : vol >= 100 ? 4 : vol > 0 ? 2 : 0, 15,
    `24h pool volume $${Math.round(vol).toLocaleString("en-US")}`);
  const created = pools[0]?.poolCreatedAt ? Date.parse(pools[0].poolCreatedAt)
    : (launch?.createdAt ? Date.parse(launch.createdAt) : null);
  const ageDays = created ? (Date.now() - created) / 86400000 : null;
  add("age", ageDays == null ? 2 : ageDays >= 30 ? 10 : ageDays >= 7 ? 8 : ageDays >= 1 ? 5 : 2, 10,
    ageDays == null ? "Age unknown" : `Oldest pool/launch is ${ageDays.toFixed(1)} days old`);
  const chg = Math.abs(pools[0]?.change24hPct || 0);
  add("volatility", chg <= 25 ? 10 : chg <= 60 ? 7 : chg <= 150 ? 4 : 1, 10,
    `24h price change ${pools[0]?.change24hPct ?? "unknown"}%`);
  const socials = [launch?.website, launch?.twitter].filter(Boolean).length;
  add("identity", socials === 2 ? 10 : socials === 1 ? 6 : launch ? 3 : 0, 10,
    socials ? `Clanker profile links ${socials} of website/X` : "No website/X on the Clanker profile");
  const canonical = symbol ? CANONICAL[symbol.toUpperCase()] : null;
  const copycat = canonical && canonical.toLowerCase() !== address;
  const noOfficial = !!symbol && NO_OFFICIAL_BASE_CA.has(symbol.toUpperCase());
  add("canonical", copycat ? 0 : noOfficial ? 3 : 10, 10,
    copycat ? `Symbol ${symbol} is a known Base asset but this is NOT its canonical contract (${canonical})`
      : canonical ? "Matches the canonical Base contract Quiverline tracks for this symbol"
      : noOfficial ? `There is no official $${symbol.toUpperCase()} contract on Base yet, so this address is unverified — treat any $${symbol.toUpperCase()} on Base as a copycat until the official contract is announced`
      : "No canonical conflict known for this symbol");
  const score = factors.reduce((s, f) => s + f.points, 0);
  const verdict = copycat || score < 35 ? "BLOCK" : score < 60 || noOfficial ? "WARN" : "PASS";
  return { score, verdict, factors, copycat: !!copycat, canonicalAddress: canonical || null, noOfficialBaseContract: noOfficial };
}

async function guardCheck(args) {
  const address = requireAddress(args);
  const intel = await tokenIntel({ address });
  const scored = scoreToken({
    launch: intel.clanker, pools: intel.pools,
    isContract: intel.isContract, symbol: intel.symbol, address,
  });
  return {
    address, name: intel.name, symbol: intel.symbol,
    verdict: scored.verdict, score: scored.score, maxScore: 100,
    copycat: scored.copycat, canonicalAddress: scored.canonicalAddress,
    noOfficialBaseContract: scored.noOfficialBaseContract,
    factors: scored.factors,
    note: "Transparent heuristic from public indexer + RPC data, not financial advice. Verify the contract before signing anything.",
    sources: intel.sources, timestamp: now(),
  };
}

function dedupeByToken(rows, limit) {
  const byToken = new Map();
  for (const r of rows) {
    if (!r.baseToken) continue;
    const k = r.baseToken.toLowerCase();
    const prev = byToken.get(k);
    if (!prev || (r.volume24hUsd || 0) > (prev.volume24hUsd || 0)) byToken.set(k, r);
  }
  return [...byToken.values()]
    .sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0))
    .slice(0, limit);
}

async function mostTraded(args) {
  const limit = clampLimit(args);
  try {
    const data = await fetchJson(`${CLANKER}/tokens/trending`);
    const rows = (data.trending || []).map((p) => poolRow(p, [], "Clanker"));
    if (rows.length) {
      return {
        ranking: "Most-traded on Clanker (Base) by 24h volume, from the public Clanker trending API",
        tokens: dedupeByToken(rows, limit),
        source: "Clanker API (trending)", timestamp: now(),
      };
    }
    throw new Error("Clanker trending returned no pools");
  } catch (clankerErr) {
    try {
      const data = await fetchJson(`${GECKO}/networks/base/trending_pools?page=1&include=dex,base_token,quote_token`);
      const rows = (data.data || []).map((p) => poolRow(p, data.included || []));
      if (rows.length) {
        return {
          ranking: "Fallback: trending Base pools by 24h volume (Clanker trending API did not answer; Clanker venue unverified)",
          tokens: dedupeByToken(rows, limit),
          source: "GeckoTerminal (network: base) — fallback",
          fallbackReason: clankerErr.message, timestamp: now(),
        };
      }
      throw new Error("GeckoTerminal returned no Base pools");
    } catch (geckoErr) {
      const data = await fetchJson(`${DEX}/latest/dex/search?q=${encodeURIComponent("WETH")}`);
      const rows = (data.pairs || []).filter((p) => p.chainId === "base").map((p) => ({
        pool: p.pairAddress, name: `${p.baseToken?.symbol} / ${p.quoteToken?.symbol}`,
        dex: p.dexId, venue: p.dexId, baseToken: p.baseToken?.address,
        symbol: p.baseToken?.symbol, priceUsd: num(p.priceUsd),
        volume24hUsd: p.volume?.h24 ?? null, liquidityUsd: p.liquidity?.usd ?? null,
        fdvUsd: p.fdv ?? null, marketCapUsd: p.marketCap ?? null,
        change24hPct: p.priceChange?.h24 ?? null, change1hPct: p.priceChange?.h1 ?? null,
        txns24h: null, poolCreatedAt: p.pairCreatedAt ? new Date(p.pairCreatedAt).toISOString() : null,
      }));
      if (!rows.length) throw new Error("Clanker, GeckoTerminal and DexScreener all returned nothing right now; try again shortly");
      return {
        ranking: "Fallback: Base pairs from DexScreener search by 24h volume (Clanker and GeckoTerminal did not answer; Clanker venue unverified)",
        tokens: dedupeByToken(rows, limit),
        source: "DexScreener (chain: base) — fallback",
        fallbackReason: `${clankerErr.message}; ${geckoErr.message}`, timestamp: now(),
      };
    }
  }
}

async function launchesFeed(args) {
  const limit = clampLimit(args);
  try {
    const data = await fetchJson(`${CLANKER}/tokens?limit=${Math.min(50, limit * 2)}`);
    const rows = (data.data || [])
      .filter((t) => (t.chain_id ?? CHAIN_ID) === CHAIN_ID)
      .map(clankerRow)
      .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))
      .slice(0, limit);
    if (rows.length) return { launches: rows, source: "Clanker API (newest tokens)", timestamp: now() };
    throw new Error("Clanker API returned no launches");
  } catch (clankerErr) {
    const data = await fetchJson(`${GECKO}/networks/base/new_pools?page=1&include=dex,base_token,quote_token`);
    const rows = (data.data || []).map((p) => poolRow(p, data.included || []))
      .sort((a, b) => Date.parse(b.poolCreatedAt || 0) - Date.parse(a.poolCreatedAt || 0))
      .slice(0, limit);
    if (!rows.length) throw new Error("No new Base pools returned right now; try again shortly");
    return {
      launches: rows,
      source: "GeckoTerminal (new Base pools) — fallback, Clanker venue unverified",
      fallbackReason: clankerErr.message, timestamp: now(),
    };
  }
}

// Clanker v5: the creator sets a buy/sell tax of 1–10%. Clanker takes
// max(10% of the tax, 0.5% of the trade), capped at 1% of the trade;
// the rest of the tax goes to the creator. Older (v4) tokens use a
// different fee model and are not covered by this formula.
function feeMath(volumeUsd, creatorTaxBps) {
  const taxPct = creatorTaxBps / 100;
  const clankerPct = Math.min(1, Math.max(0.1 * taxPct, 0.5));
  const creatorPct = taxPct - clankerPct;
  return {
    model: "Clanker v5",
    volumeUsd: round(volumeUsd, 2),
    creatorTaxBps, creatorTaxPct: round(taxPct, 4),
    traderTotalFeePct: round(taxPct, 4),
    creatorTakePct: round(creatorPct, 4),
    clankerTakePct: round(clankerPct, 4),
    creatorUsd: round(volumeUsd * creatorPct / 100, 2),
    clankerUsd: round(volumeUsd * clankerPct / 100, 2),
    traderTotalUsd: round(volumeUsd * taxPct / 100, 2),
    note: "Clanker v5: creator sets a 1-10% buy/sell tax; Clanker takes max(10% of the tax, 0.5% of the trade) capped at 1% of the trade, the rest goes to the creator. Older v4 tokens use a different fee model.",
  };
}

async function creatorFees(args) {
  const address = requireAddress(args);
  const launch = await clankerToken(address);
  if (!launch) throw new Error("Not a Clanker launch; creator fee data is only available for Clanker tokens");
  const gecko = await geckoPoolsForToken(address).catch(() => ({ pools: [], included: [] }));
  const pools = gecko.pools.map((p) => poolRow(p, gecko.included));
  const volume24hUsd = pools.reduce((s, p) => s + (p.volume24hUsd || 0), 0);
  const tax = launch.tax;
  const avgTaxPct = tax
    ? [tax.buyTaxPct, tax.sellTaxPct].filter((v) => v != null)
      .reduce((s, v, _i, arr) => s + v / arr.length, 0)
    : null;
  return {
    address, name: launch.name, symbol: launch.symbol, type: launch.type,
    deployer: launch.deployer, admin: launch.admin,
    feeRecipients: tax?.recipients || [],
    buyTaxPct: tax?.buyTaxPct ?? null, sellTaxPct: tax?.sellTaxPct ?? null,
    volume24hUsd: round(volume24hUsd, 2),
    accruedEstimate24h: avgTaxPct != null && avgTaxPct >= 1 && avgTaxPct <= 10
      ? feeMath(volume24hUsd, Math.round(avgTaxPct * 100))
      : null,
    estimateNote: avgTaxPct == null
      ? "No v5 tax extension on this token (older v4-style launch): its fee model differs, so no v5 estimate is quoted."
      : "Estimate applies the Clanker v5 split to the last 24h of pool volume only; it is not a claimable balance.",
    claimNote: "Claiming requires connecting the fee-recipient wallet on Clanker; Quiverline never signs or claims for you.",
    source: "Clanker API + GeckoTerminal", timestamp: now(),
  };
}

async function feeCalculator(args) {
  const volume = Number(args?.volume_usd);
  const taxBps = Number(args?.creator_tax_bps ?? 200);
  if (!Number.isFinite(volume) || volume < 0 || volume > 1e12) throw new Error('"volume_usd" must be a non-negative number');
  if (!Number.isFinite(taxBps) || taxBps < 100 || taxBps > 1000) {
    throw new Error('"creator_tax_bps" must be between 100 and 1000 (Clanker v5 creator tax is 1-10%)');
  }
  return { ...feeMath(volume, taxBps), source: "Clanker v5 fee rules", timestamp: now() };
}

async function walletProfile(args) {
  const address = requireAddress(args);
  const [balance, nonce, code] = await Promise.all([
    rpc("eth_getBalance", [address, "latest"]),
    rpc("eth_getTransactionCount", [address, "latest"]),
    rpc("eth_getCode", [address, "latest"]),
  ]);
  return {
    address,
    nativeBalanceEth: round(Number(BigInt(balance)) / 1e18, 8),
    transactionCount: hexNum(nonce),
    isContract: !!code && code !== "0x",
    holdings: null,
    holdingsNote: "Token holdings need an indexer this read-only server does not query; balance/nonce/code are direct RPC reads.",
    source: "Base RPC", timestamp: now(),
  };
}

async function quoteSimulate(args) {
  const address = requireAddress(args);
  const side = args?.side === "sell" ? "sell" : "buy";
  const amountUsd = Number(args?.amount_usd);
  if (!Number.isFinite(amountUsd) || amountUsd <= 0 || amountUsd > 1e9) throw new Error('"amount_usd" must be a positive number');
  const intel = await tokenIntel({ address });
  const pool = intel.pools[0];
  if (!pool || !pool.priceUsd) throw new Error("No priced pool found; cannot estimate a quote");
  const liq = pool.liquidityUsd || 0;
  const impactPct = liq > 0 ? Math.min(90, (amountUsd / (liq / 2 + amountUsd)) * 100) : null;
  const tokens = amountUsd / pool.priceUsd;
  return {
    address, symbol: intel.symbol, side, amountUsd,
    poolPriceUsd: pool.priceUsd, poolLiquidityUsd: liq,
    estimatedTokens: side === "buy" ? round(tokens * (1 - (impactPct || 0) / 100), 4) : null,
    estimatedUsdOut: side === "sell" ? round(amountUsd * (1 - (impactPct || 0) / 100), 2) : null,
    estimatedPriceImpactPct: impactPct == null ? null : round(impactPct, 2),
    label: "ESTIMATE from current pool price/liquidity only. Not an executable quote; Quiverline does not trade or sign.",
    source: "GeckoTerminal pool data", timestamp: now(),
  };
}

async function copycatCheck(args) {
  const address = requireAddress(args);
  const intel = await tokenIntel({ address }).catch(() => null);
  const symbol = (args?.symbol || intel?.symbol || "").toUpperCase();
  if (!symbol) throw new Error("Could not determine the token symbol; pass \"symbol\" explicitly");
  const canonical = CANONICAL[symbol] || null;
  let sameSymbol = [];
  try {
    const data = await fetchJson(`${DEX}/latest/dex/search?q=${encodeURIComponent(symbol)}`);
    sameSymbol = (data.pairs || [])
      .filter((p) => p.chainId === "base" && (p.baseToken?.symbol || "").toUpperCase() === symbol)
      .map((p) => ({ address: p.baseToken.address, name: p.baseToken.name, dex: p.dexId, liquidityUsd: p.liquidity?.usd ?? null }))
      .filter((t, i, arr) => arr.findIndex((x) => x.address.toLowerCase() === t.address.toLowerCase()) === i)
      .slice(0, 10);
  } catch { /* indexer optional */ }
  const isCanonical = canonical && canonical.toLowerCase() === address;
  const noOfficial = NO_OFFICIAL_BASE_CA.has(symbol);
  return {
    address, symbol,
    verdict: canonical ? (isCanonical ? "CANONICAL" : "COPYCAT") : noOfficial ? "UNVERIFIED_NO_OFFICIAL_BASE_CA" : "UNKNOWN",
    canonicalAddress: canonical,
    noOfficialBaseContract: noOfficial,
    sameSymbolOnBase: sameSymbol,
    note: canonical
      ? (isCanonical ? "This is the canonical Base contract Quiverline tracks." : "A known Base asset uses this symbol at a different contract. Treat this address as a copycat unless the project itself says otherwise.")
      : noOfficial ? `There is no official $${symbol} contract on Base yet. This address is unverified; treat it as a copycat until the official Base contract is announced. Verify by contract, never by symbol.`
      : "No canonical contract tracked for this symbol; compare same-symbol contracts and project channels yourself.",
    sources: ["Quiverline canonical registry", "DexScreener"], timestamp: now(),
  };
}

async function riskCheck(args) {
  const action = String(args?.action || "").toLowerCase();
  const amount = Number(args?.amount_usd ?? NaN);
  const unlimited = args?.unlimited_approval === true || /unlimited|infinite|max approval/.test(action);
  const reasons = [];
  let verdict = "PASS";
  if (unlimited) { verdict = "BLOCK"; reasons.push("Unlimited/infinite approval requested. Approve an exact amount instead."); }
  if (/private key|seed|mnemonic/.test(action)) { verdict = "BLOCK"; reasons.push("Action involves sharing a private key or seed phrase. Never share either."); }
  if (/send|transfer|bridge/.test(action) && Number.isFinite(amount) && amount >= 10000) {
    if (verdict !== "BLOCK") verdict = "WARN";
    reasons.push(`Large value movement ($${amount.toLocaleString("en-US")}). Re-verify recipient, chain, and amount before signing.`);
  }
  if (args?.contract) {
    const address = requireAddress(args, "contract");
    const guard = await guardCheck({ address }).catch((e) => ({ verdict: "WARN", score: null, factors: [], error: e.message }));
    reasons.push(`Contract guard verdict: ${guard.verdict}${guard.score != null ? ` (score ${guard.score}/100)` : ""}.`);
    if (guard.verdict === "BLOCK") verdict = "BLOCK";
    else if (guard.verdict === "WARN" && verdict === "PASS") verdict = "WARN";
  }
  if (reasons.length === 0) reasons.push("No policy violations detected. You still sign every transaction yourself.");
  return { verdict, reasons, policy: "Quiverline deterministic policy check; the user signs, Quiverline never does.", timestamp: now() };
}

async function tokenSearch(args) {
  const q = String(args?.query || "").trim();
  if (!q || q.length > 64) throw new Error('"query" must be 1-64 characters');
  if (ADDR.test(q)) return tokenIntel({ address: q });
  const limit = clampLimit(args);
  try {
    const rows = (await clankerSearch(q)).map(clankerRow).slice(0, limit);
    if (rows.length) return { query: q, results: rows, source: "Clanker API (search)", timestamp: now() };
  } catch { /* fall through to indexers */ }
  const data = await fetchJson(`${DEX}/latest/dex/search?q=${encodeURIComponent(q)}`);
  const pairs = (data.pairs || []).filter((p) => p.chainId === "base")
    .sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0)).slice(0, limit)
    .map((p) => ({
      name: p.baseToken?.name, symbol: p.baseToken?.symbol, address: p.baseToken?.address,
      dex: p.dexId, priceUsd: num(p.priceUsd), volume24hUsd: p.volume?.h24 ?? null,
      liquidityUsd: p.liquidity?.usd ?? null, url: p.url,
    }));
  if (pairs.length > 0) return { query: q, results: pairs, source: "DexScreener (chain: base) — fallback", timestamp: now() };
  const gecko = await fetchJson(`${GECKO}/search/pools?query=${encodeURIComponent(q)}&network=base&include=dex,base_token,quote_token`);
  const rows = (gecko.data || []).map((p) => poolRow(p, gecko.included || []))
    .sort((a, b) => (b.liquidityUsd || 0) - (a.liquidityUsd || 0)).slice(0, limit);
  if (rows.length === 0) throw new Error(`No Base pairs found for "${q}"`);
  return { query: q, results: rows, source: "GeckoTerminal (network: base) — fallback", timestamp: now() };
}

const TOOLS = [
  { name: "chain_status", description: "Base (8453) latest block and gas price, direct from RPC.", inputSchema: { type: "object", properties: {} }, run: chainStatus },
  { name: "guard_check", description: "Transparent 0-100 safety score with per-factor reasons and PASS/WARN/BLOCK verdict for a Base token contract.", inputSchema: { type: "object", properties: { address: { type: "string", description: "Token contract address (0x...)" } }, required: ["address"] }, run: guardCheck },
  { name: "token_intel", description: "Token profile: Clanker launch data, pools, price, volume, liquidity, socials.", inputSchema: { type: "object", properties: { address: { type: "string" } }, required: ["address"] }, run: tokenIntel },
  { name: "most_traded", description: "Most-traded Clanker tokens on Base ranked by 24h volume (Clanker trending API; GeckoTerminal/DexScreener Base fallback, labelled).", inputSchema: { type: "object", properties: { limit: { type: "number", description: "1-25, default 10" } } }, run: mostTraded },
  { name: "launches_feed", description: "Newest Clanker launches on Base.", inputSchema: { type: "object", properties: { limit: { type: "number" } } }, run: launchesFeed },
  { name: "creator_fees", description: "Clanker creator fee data for a token: buy/sell tax, fee recipients, and a Clanker v5 estimate on 24h volume.", inputSchema: { type: "object", properties: { address: { type: "string" } }, required: ["address"] }, run: creatorFees },
  { name: "fee_calculator", description: "Clanker v5 fee split for a given volume and creator tax (1-10%): Clanker takes max(10% of the tax, 0.5% of the trade) capped at 1%, the rest goes to the creator.", inputSchema: { type: "object", properties: { volume_usd: { type: "number" }, creator_tax_bps: { type: "number", description: "100-1000, default 200 = 2%" } }, required: ["volume_usd"] }, run: feeCalculator },
  { name: "wallet_profile", description: "Read-only wallet profile via RPC: native balance, transaction count, contract or EOA.", inputSchema: { type: "object", properties: { address: { type: "string" } }, required: ["address"] }, run: walletProfile },
  { name: "quote_simulate", description: "Estimate-only buy/sell quote from current pool price and liquidity. Not executable; Quiverline never trades.", inputSchema: { type: "object", properties: { address: { type: "string" }, side: { type: "string", enum: ["buy", "sell"] }, amount_usd: { type: "number" } }, required: ["address", "amount_usd"] }, run: quoteSimulate },
  { name: "copycat_check", description: "Check whether a contract is the canonical Base one for its symbol (WETH/USDC) or a same-symbol copycat.", inputSchema: { type: "object", properties: { address: { type: "string" }, symbol: { type: "string" } }, required: ["address"] }, run: copycatCheck },
  { name: "risk_check", description: "Deterministic policy check for a planned action. Unlimited approvals and key/seed sharing are BLOCKed.", inputSchema: { type: "object", properties: { action: { type: "string", description: "What the agent plans to do" }, contract: { type: "string" }, amount_usd: { type: "number" }, unlimited_approval: { type: "boolean" } }, required: ["action"] }, run: riskCheck },
  { name: "token_search", description: "Search Base/Clanker tokens by name/symbol, or pass a contract address for full intel.", inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "number" } }, required: ["query"] }, run: tokenSearch },
];

// ------------------------------------------------------------- protocol ---

function rpcResult(id, result) { return { jsonrpc: "2.0", id, result }; }
function rpcError(id, code, message) { return { jsonrpc: "2.0", id: id ?? null, error: { code, message } }; }

async function handleMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg?.id, -32600, "Invalid Request");
  }
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;
  try {
    switch (method) {
      case "initialize": {
        const wanted = params?.protocolVersion;
        return rpcResult(id, {
          protocolVersion: PROTOCOLS.includes(wanted) ? wanted : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER,
          instructions: "Quiverline read-only MCP for Base (8453) + Clanker. No auth needed. Tools never sign, send, or approve anything; the user signs every transaction themselves. Never send private keys or seed phrases to this server.",
        });
      }
      case "notifications/initialized":
      case "notifications/cancelled":
        return null;
      case "ping":
        return rpcResult(id, {});
      case "tools/list":
        return rpcResult(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case "tools/call": {
        const tool = TOOLS.find((t) => t.name === params?.name);
        if (!tool) return rpcError(id, -32602, `Unknown tool: ${params?.name}`);
        try {
          const data = await tool.run(params?.arguments || {});
          return rpcResult(id, {
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            structuredContent: data,
            isError: false,
          });
        } catch (e) {
          return rpcResult(id, {
            content: [{ type: "text", text: `Error: ${e.message}` }],
            isError: true,
          });
        }
      }
      default:
        return isNotification ? null : rpcError(id, -32601, `Method not found: ${method}`);
    }
  } catch (e) {
    return isNotification ? null : rpcError(id, -32603, `Internal error: ${e.message}`);
  }
}

function rateLimited(req) {
  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const bucket = Math.floor(Date.now() / 60000);
  const key = `${ip}:${bucket}`;
  const count = (rate.get(key) || 0) + 1;
  rate.set(key, count);
  if (rate.size > 5000) rate.clear();
  return count > 120;
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type, mcp-protocol-version, mcp-session-id, authorization");
  res.setHeader("Access-Control-Expose-Headers", "mcp-protocol-version, mcp-session-id");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method === "GET") {
    return res.status(200).json({
      name: "Quiverline MCP", transport: "streamable-http", endpoint: "/mcp",
      chain: "Base (8453)", auth: "none (read-only tools)",
      tools: TOOLS.map((t) => t.name),
      note: "POST JSON-RPC 2.0 MCP messages here. This server never signs or sends transactions.",
    });
  }
  if (req.method !== "POST") return res.status(405).json(rpcError(null, -32600, "Method not allowed"));
  if (rateLimited(req)) return res.status(429).json(rpcError(null, -32000, "Rate limit exceeded; retry in a minute"));

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { return res.status(400).json(rpcError(null, -32700, "Parse error")); } }
  if (!body) return res.status(400).json(rpcError(null, -32700, "Parse error: empty body"));

  if (Array.isArray(body)) {
    const out = [];
    for (const msg of body) { const r = await handleMessage(msg); if (r) out.push(r); }
    if (out.length === 0) return res.status(202).end();
    return res.status(200).json(out);
  }
  const out = await handleMessage(body);
  if (!out) return res.status(202).end();
  return res.status(200).json(out);
}
