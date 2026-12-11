#!/usr/bin/env node
import fs from "node:fs";
import { newPools, trendingPools, tokenPools, tokenInfo, normPack } from "./lib/api.mjs";
import { scoreOf } from "./lib/score.mjs";
import { audit, briefNew, briefToken, briefWhy, sourcesBlock } from "./lib/report.mjs";

const DEFAULTS = { minLiq: 2000, minVol: 5000, maxAgeH: 48, top: 5 };
const CONFIG = (() => {
  try { return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(new URL("./config.json", import.meta.url), "utf8")) }; }
  catch { return DEFAULTS; }
})();
const STATE = new URL("./.scout-state.json", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const args = process.argv.slice(2);
const cmd = args[0] || "new";
const rest = args.slice(1);
const json = rest.includes("--json");

function dedupe(packs) {
  const seen = new Set();
  const rows = [];
  for (const p of packs) for (const r of p.rows) {
    if (!r.addr || seen.has(r.addr)) continue;
    seen.add(r.addr);
    rows.push(r);
  }
  return rows;
}

function ageH(r) {
  return r.bornAt ? (Date.now() - r.bornAt) / 36e5 : null;
}

function screen(rows) {
  const kept = [];
  let skipped = 0;
  for (const r of rows) {
    const a = ageH(r);
    if (!(r.liq >= CONFIG.minLiq) || !(r.vol24 >= CONFIG.minVol)) { skipped++; continue; }
    if (a !== null && a > CONFIG.maxAgeH && r.vol24 < CONFIG.minVol * 10) { skipped++; continue; }
    kept.push(r);
  }
  return { kept, skipped };
}

function classify(rows) {
  const passes = [], watches = [], traps = [];
  for (const r of rows) {
    const s = scoreOf(r);
    if (s.band === "CLEAN") passes.push(r);
    else if (s.band === "WATCH") watches.push(r);
    else traps.push(r);
  }
  passes.sort((a, b) => scoreOf(a).score - scoreOf(b).score || b.liq - a.liq);
  watches.sort((a, b) => scoreOf(a).score - scoreOf(b).score);
  return { passes, watches, traps };
}

function emit(text, used, extra = {}) {
  const full = text + sourcesBlock(used);
  const a = audit(full, used);
  const footer = `\naudit: ${a.citations} citations, ${a.endpoints} endpoints, ${a.broken.length} broken`;
  if (json) {
    console.log(JSON.stringify({ ...extra, text, audit: a }, null, 2));
    return;
  }
  console.log(full + footer);
  if (a.broken.length) process.exitCode = 1;
}

async function cmdNew() {
  const [np, tp] = await Promise.all([newPools(), trendingPools()]);
  const rows = dedupe([normPack(np), normPack(tp)]);
  const { kept, skipped } = screen(rows);
  const { passes, watches, traps } = classify(kept);
  const used = { new: np.url, trend: tp.url };
  const text = briefNew({
    passes: passes.slice(0, CONFIG.top), watches: watches.slice(0, CONFIG.top), traps,
    skipped, scannedNew: np.json.data.length, scannedTrend: tp.json.data.length,
    rules: CONFIG, src: { new: "src.new", trend: "src.trend" },
  }).replace(/\[src\.new\]/g, "[s1]").replace(/\[src\.trend\]/g, "[s2]");
  const used2 = { s1: np.url, s2: tp.url };
  emit(text, used2, { passes: passes.length, watches: watches.length, traps: traps.length, kept: kept.length });
}

async function cmdToken(mint) {
  if (!mint) throw new Error("usage: node scout.mjs token <mint>");
  const [tp, ti] = await Promise.allSettled([tokenPools(mint), tokenInfo(mint)]);
  if (tp.status === "rejected") throw tp.reason;
  const pools = normPack(tp.value).rows.sort((a, b) => (b.liq || 0) - (a.liq || 0));
  const info = ti.status === "fulfilled" ? ti.value.json.data?.attributes : null;
  const used = { s1: tp.value.url };
  if (ti.status === "fulfilled") used.s2 = ti.value.url;
  const text = briefToken({ mint, info, pools, src: { pools: "s1" } });
  emit(text, used, { pools: pools.length });
}

async function cmdWhy(mint) {
  if (!mint) throw new Error("usage: node scout.mjs why <mint>");
  const [tp, ti] = await Promise.allSettled([tokenPools(mint), tokenInfo(mint)]);
  if (tp.status === "rejected") throw tp.reason;
  const pools = normPack(tp.value).rows.sort((a, b) => (b.liq || 0) - (a.liq || 0));
  const info = ti.status === "fulfilled" ? ti.value.json.data?.attributes : null;
  const used = { s1: tp.value.url };
  const text = briefWhy({ mint, info, pools, src: { pools: "s1" } });
  emit(text, used, { pools: pools.length });
}

async function cmdWatch() {
  const i = rest.indexOf("--every");
  const every = Math.max(1, Number(rest[i + 1] || 5));
  let seen = new Set();
  try { seen = new Set(JSON.parse(fs.readFileSync(STATE, "utf8")).seen || []); } catch {}
  console.log(`poolscout watch: every ${every}m, ${seen.size} pools already seen. ctrl-c to stop.`);
  for (;;) {
    try {
      const np = await newPools();
      const rows = normPack(np).rows.filter((r) => !seen.has(r.addr));
      const { kept } = screen(rows);
      const { passes, watches } = classify(kept);
      const hits = [...passes, ...watches];
      for (const r of rows) seen.add(r.addr);
      fs.writeFileSync(STATE, JSON.stringify({ seen: [...seen].slice(-2000) }));
      if (hits.length) {
        console.log(`\n[${new Date().toISOString()}] ${hits.length} new pool(s) pass the rules out of ${rows.length} fresh:`);
        for (const r of hits) {
          const s = scoreOf(r);
          console.log(`  ${r.symbol}  ${s.band} ${s.score}/100  liq $${Math.round(r.liq)}  churn ${s.churn.toFixed(1)}x  https://www.geckoterminal.com/solana/pools/${r.addr}`);
        }
        await notify(`PoolScout: ${hits.map((r) => `${r.symbol} ${scoreOf(r).band}${scoreOf(r).score}`).join(", ")}`);
      } else {
        console.log(`[${new Date().toISOString()}] ${rows.length} fresh pool(s), none pass the rules.`);
      }
    } catch (e) {
      console.log(`[${new Date().toISOString()}] scan failed: ${e.message} - retrying next cycle`);
    }
    await sleep(every * 60 * 1000);
  }
}

async function notify(text) {
  const t = process.env.TELEGRAM_BOT_TOKEN, c = process.env.TELEGRAM_CHAT_ID;
  if (!t || !c) return;
  try {
    await fetch(`https://api.telegram.org/bot${t}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: c, text }),
    });
  } catch {}
}

try {
  if (cmd === "new") await cmdNew();
  else if (cmd === "token") await cmdToken(rest[0]);
  else if (cmd === "why") await cmdWhy(rest[0]);
  else if (cmd === "watch") await cmdWatch();
  else {
    console.log("poolscout v1.0 - a Solana pool agent that cites every number\n");
    console.log("  node scout.mjs new                 screen fresh pools against your rules");
    console.log("  node scout.mjs token <mint>        due-diligence memo with exit-cost math");
    console.log("  node scout.mjs why <mint>          explain a token's move from live pool data");
    console.log("  node scout.mjs watch --every 5     poll new pools, alert on rule hits");
    console.log("  add --json to any read command for machine output");
  }
} catch (e) {
  console.error("error:", e.message);
  process.exitCode = 1;
}
