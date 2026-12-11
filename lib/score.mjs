export function churn(r) {
  return r.liq > 0 ? (r.vol24 || 0) / r.liq : Infinity;
}

export function exitImpact(liq, amount) {
  return liq > 0 ? amount / (liq / 2 + amount) : 1;
}

export function scoreOf(r) {
  const parts = [];
  const add = (label, pts, reason) => parts.push({ label, pts, reason });
  const c = churn(r);
  const cpts = c >= 40 ? 35 : c >= 20 ? 24 : c >= 10 ? 13 : c >= 5 ? 6 : 0;
  if (cpts) add("churn", cpts, `24h volume is ${c.toFixed(1)}x liquidity`);
  const thin = r.liq < 5000 ? 20 : r.liq < 20000 ? 11 : r.liq < 60000 ? 5 : 0;
  if (thin) add("thin book", thin, `liquidity ${fmt0(r.liq)}`);
  const sells = (r.sells24 || 0) + (r.buys24 || 0);
  const dumps = r.chg24 !== null ? r.chg24 : 0;
  const dpt = dumps <= -50 ? 18 : dumps <= -35 ? 15 : dumps <= -20 ? 8 : 0;
  if (dpt) add("dump", dpt, `price ${dumps.toFixed(0)}% in 24h`);
  const bpt = dumps >= 300 ? 10 : dumps >= 100 ? 5 : 0;
  if (bpt) add("blow-off top", bpt, `price +${dumps.toFixed(0)}% in 24h`);
  const ageH = r.bornAt ? (Date.now() - r.bornAt) / 36e5 : null;
  const apt = ageH === null ? 0 : ageH < 6 ? 10 : ageH < 24 ? 5 : 0;
  if (apt) add("fresh", apt, `pool is ${ageH.toFixed(1)}h old`);
  const qpt = sells > 0 && sells < 20 ? 10 : 0;
  if (qpt) add("quiet book", qpt, `only ${sells} trades in 24h`);
  const score = Math.min(100, parts.reduce((s, p) => s + p.pts, 0));
  const band = score >= 60 ? "TRAP" : score >= 35 ? "WATCH" : "CLEAN";
  return { score, band, parts, churn: c, ageH };
}

export const bandIcon = (b) => (b === "TRAP" ? "[X]" : b === "WATCH" ? "[!]" : "[ok]");

export const fmt0 = (v) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${Math.round(v)}`);
export const fmtPct = (v) => (v === null || v === undefined ? "n/a" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(1)}%`);
export const fmtAge = (h) => (h === null ? "n/a" : h < 1 ? `${Math.round(h * 60)}m` : h < 48 ? `${Math.round(h)}h` : `${(h / 24).toFixed(1)}d`);
export const fmtImpact = (v) => `${(v * 100).toFixed(v < 0.01 ? 2 : 1)}%`;
