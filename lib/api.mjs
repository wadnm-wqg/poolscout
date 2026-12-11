const BASE = "https://api.geckoterminal.com/api/v2";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(BASE + path, { headers: { accept: "application/json" } });
      if (r.ok) return { json: await r.json(), url: BASE + path };
      last = new Error(`HTTP ${r.status} on ${path}`);
    } catch (e) {
      last = e;
    }
    await sleep(r429(i));
  }
  throw last;
}
const r429 = (i) => 900 * (i + 1) * (i + 1);

export const newPools = () => get("/networks/solana/new_pools?include=base_token");
export const trendingPools = () => get("/networks/solana/trending_pools?include=base_token");
export const topPools = (page = 1) => get(`/networks/solana/pools?page=${page}&sort=h24_volume_usd_desc&include=base_token`);
export const tokenInfo = (addr) => get(`/networks/solana/tokens/${addr}?include=top_pools`);
export const tokenPools = (addr) => get(`/networks/solana/tokens/${addr}/pools?include=base_token`);

const num = (v) => (v === null || v === undefined ? null : Number(v));

export function normPool(p, included) {
  const a = p.attributes;
  const baseId = p.relationships?.base_token?.data?.id || "";
  const base = included.get(baseId);
  return {
    addr: p.attributes.address,
    name: a.name,
    symbol: base?.attributes?.symbol || a.name.split("/")[0].trim(),
    price: num(a.base_token_price_usd),
    liq: num(a.reserve_in_usd),
    vol24: num(a.volume_usd?.h24),
    buys24: num(a.transactions?.h24?.buys),
    sells24: num(a.transactions?.h24?.sells),
    chg5m: num(a.price_change_percentage?.m5),
    chg1h: num(a.price_change_percentage?.h1),
    chg6h: num(a.price_change_percentage?.h6),
    chg24: num(a.price_change_percentage?.h24),
    fdv: num(a.fdv_usd),
    bornAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null,
  };
}

export function normPack(pack) {
  const included = new Map((pack.json.included || []).map((i) => [i.id, i]));
  const rows = (pack.json.data || []).map((p) => normPool(p, included));
  return { rows, url: pack.url, fetchedAt: Date.now() };
}
