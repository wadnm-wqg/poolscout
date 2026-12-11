import { bandIcon, churn, exitImpact, fmt0, fmtAge, fmtImpact, fmtPct, scoreOf } from "./score.mjs";

export const poolUrl = (addr) => `https://www.geckoterminal.com/solana/pools/${addr}`;

const now = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");

function lines(arr) {
  return arr.join("\n");
}

export function briefNew({ passes, watches, traps, skipped, scannedNew, scannedTrend, rules, src }) {
  const out = [];
  out.push("POOLSCOUT - new pool brief");
  out.push(`${now()}  |  rules: liq>=${fmt0(rules.minLiq)}, vol24>=${fmt0(rules.minVol)}, age<${rules.maxAgeH}h`);
  out.push(`scanned ${scannedNew} new pools [${src.new}] + ${scannedTrend} trending [${src.trend}]; ${passes.length + watches.length} pass the rules, ${skipped} filtered out`);
  out.push("");
  if (passes.length) {
    out.push("LEADS - pass your rules, clean or watch-level book:");
    passes.forEach((r, i) => {
      const s = scoreOf(r);
      out.push(`${i + 1}. ${r.symbol}  ${s.band}  score ${s.score}/100`);
      out.push(`   liq ${fmt0(r.liq)} [${src.new}], vol24 ${fmt0(r.vol24)} (${s.churn.toFixed(1)}x liquidity) [${src.new}]`);
      out.push(`   price ${fmtPct(r.chg24)} 24h [${src.new}], buys ${r.buys24 ?? "?"} / sells ${r.sells24 ?? "?"} [${src.new}], age ${fmtAge(s.ageH)} [${src.new}]`);
      out.push(`   exit $1K costs ${fmtImpact(exitImpact(r.liq, 1000))} of price; $10K costs ${fmtImpact(exitImpact(r.liq, 10000))}`);
      out.push(`   ${poolUrl(r.addr)}`);
    });
    out.push("");
  }
  if (watches.length) {
    out.push("WATCH - interesting but carries flags:");
    watches.forEach((r) => {
      const s = scoreOf(r);
      out.push(`- ${r.symbol}  ${s.band} ${s.score}/100  liq ${fmt0(r.liq)} [${src.new}], churn ${s.churn.toFixed(1)}x [${src.new}], ${fmtPct(r.chg24)} 24h [${src.new}]`);
      out.push(`  why: ${s.parts.map((p) => p.reason).join("; ")}`);
      out.push(`  ${poolUrl(r.addr)}`);
    });
    out.push("");
  }
  if (traps.length) {
    out.push("TRAPS - what your rules kept you out of:");
    traps.slice(0, 5).forEach((r) => {
      const s = scoreOf(r);
      out.push(`- ${r.symbol}  ${bandIcon("TRAP")} ${s.score}/100  liq ${fmt0(r.liq)} [${src.new}], vol24 ${fmt0(r.vol24)} = ${s.churn.toFixed(1)}x [${src.new}]`);
      out.push(`  ${poolUrl(r.addr)}`);
    });
    out.push("");
  }
  return lines(out);
}

export function briefToken({ mint, info, pools, src }) {
  const sym = info?.symbol || mint.slice(0, 6);
  const totalLiq = pools.reduce((s, p) => s + (p.liq || 0), 0);
  const best = pools[0];
  const s = best ? scoreOf(best) : null;
  const out = [];
  out.push(`POOLSCOUT - due-diligence memo: ${sym}`);
  out.push(`${now()}  |  token ${mint}`);
  out.push("");
  out.push(`pools found: ${pools.length} [${src.pools}]${pools.length ? `, combined liquidity ${fmt0(totalLiq)}` : ""}`);
  if (best) {
    out.push(`deepest pool: ${best.name}, liq ${fmt0(best.liq)} [${src.pools}], vol24 ${fmt0(best.vol24)} (${s.churn.toFixed(1)}x liq) [${src.pools}]`);
    out.push(`price ${fmtPct(best.chg24)} 24h / ${fmtPct(best.chg1h)} 1h [${src.pools}], buys ${best.buys24 ?? "?"} / sells ${best.sells24 ?? "?"} [${src.pools}]`);
    out.push("");
    out.push(`risk score ${s.score}/100 -> ${s.band}${s.parts.length ? "" : " (no flags)"}`);
    s.parts.forEach((p) => out.push(`  +${p.pts} ${p.label}: ${p.reason}`));
    out.push("");
    out.push("exit math on the deepest pool (constant-product approximation):");
    for (const amt of [1000, 10000, 50000]) {
      out.push(`  sell $${amt} -> ${fmtImpact(exitImpact(best.liq, amt))} price impact (liq ${fmt0(best.liq)} [${src.pools}])`);
    }
  } else {
    out.push("no Solana pools found under this mint [src: tokenPools]");
  }
  out.push("");
  return lines(out);
}

export function briefWhy({ mint, info, pools, src }) {
  const sym = info?.symbol || pools[0]?.symbol || mint.slice(0, 6);
  const out = [];
  out.push(`POOLSCOUT - why is ${sym} moving?`);
  out.push(`${now()}  |  token ${mint}`);
  out.push("");
  if (!pools.length) {
    out.push("no Solana pools found for this mint [src: tokenPools]");
    return lines(out);
  }
  const best = pools[0];
  const buys = best.buys24 || 0, sells = best.sells24 || 0, n = buys + sells;
  out.push(`price: ${fmtPct(best.chg5m)} 5m / ${fmtPct(best.chg1h)} 1h / ${fmtPct(best.chg24)} 24h [${src.pools}]`);
  out.push(`volume: ${fmt0(best.vol24)} in 24h on ${fmt0(best.liq)} liquidity (${churn(best).toFixed(1)}x) [${src.pools}]`);
  if (n > 0) out.push(`order flow: ${buys} buys vs ${sells} sells (${((buys / n) * 100).toFixed(0)}% buy side) [${src.pools}]`);
  const signs = [];
  if ((best.chg1h ?? 0) > 2) signs.push("short-term momentum up");
  if ((best.chg1h ?? 0) < -2) signs.push("short-term momentum down");
  if (n > 0 && buys / n > 0.6) signs.push("buy pressure dominates");
  if (n > 0 && buys / n < 0.4) signs.push("sell pressure dominates");
  if (churn(best) > 10) signs.push("turnover is high relative to liquidity - moves are cheap to engineer");
  if (best.liq < 20000) signs.push("book is thin - price is easy to push");
  if (!signs.length) signs.push("no strong directional signal right now - flat price and balanced flow");
  out.push("");
  out.push("reading the data:");
  signs.forEach((x) => out.push(`- ${x}`));
  out.push(`confidence: this is a heuristic from live pool data, not a forecast. cross-check ${poolUrl(best.addr)}`);
  return lines(out);
}

export function sourcesBlock(used) {
  const out = ["", "sources (all GeckoTerminal/CoinGecko onchain API, fetched " + now() + "):"];
  for (const [k, url] of Object.entries(used)) out.push(`  [${k}] ${url}`);
  return lines(out);
}

export function audit(text, used) {
  const marks = [...text.matchAll(/\[(s\d+)\]/g)].map((m) => m[1]);
  const broken = marks.filter((m) => !used[m]);
  const endpoints = new Set(marks.map((m) => used[m]).filter(Boolean));
  return { citations: marks.length, endpoints: endpoints.size, broken };
}
