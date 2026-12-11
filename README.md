# PoolScout

An agent that screens Solana pools for traps and real opportunities — and writes briefs where **every number cites the API call it came from**.

Built for the Superteam × CoinGecko *Long Tail* hackathon, **AI Agents** track.

Solana memecoin volume is cheap to fake. The honest number is liquidity. PoolScout turns live pool data into three things a trader can actually use:

- **`new`** — a morning brief of fresh pools: what passes your rules, what's a trap, what's near-trap, with exit-cost math.
- **`token <mint>`** — a due-diligence memo: deepest pool, churn, order flow, price impact for $1K/$10K/$50K exits, risk score.
- **`why <mint>`** — explains a move from live pool data: momentum, buy/sell pressure, turnover, book depth.
- **`watch`** — polls new pools every N minutes and alerts (terminal + optional Telegram) only on rule hits.

## Quickstart

Node 18+, zero dependencies, no API key:

```bash
git clone https://github.com/wadnm-wqg/poolscout
cd poolscout
node scout.mjs new
node scout.mjs token DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
node scout.mjs why DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
node scout.mjs watch --every 5
```

Add `--json` to any read command for machine output.

### Optional Telegram alerts

```bash
TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... node scout.mjs watch --every 5
```

### Rules

Edit `config.json`:

```json
{ "minLiq": 2000, "minVol": 5000, "maxAgeH": 48, "top": 5 }
```

## Why every number is sourced

Each figure in a brief carries a marker like `[s1]`; the footer maps markers to the exact GeckoTerminal endpoint + fetch time. Before printing, the agent runs an **audit**: it counts citations, confirms each marker resolves to a source, and fails loudly (`audit: N broken`) if any figure is unsourced. Example footer:

```
sources (all GeckoTerminal/CoinGecko onchain API, fetched 2026-12-12T21:44:05Z):
  [s1] https://api.geckoterminal.com/api/v2/networks/solana/new_pools?include=base_token
  [s2] https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?include=base_token
audit: 43 citations, 2 endpoints, 0 broken
```

## Risk score (0–100)

| Signal | Up to | Rule |
|---|---|---|
| churn | 35 | 24h volume / liquidity: ≥40x → 35, ≥20x → 24, ≥10x → 13, ≥5x → 6 |
| thin book | 20 | liquidity < $5K → 20, < $20K → 11, < $60K → 5 |
| dump | 18 | 24h price ≤ −50% → 18, ≤ −35% → 15, ≤ −20% → 8 |
| blow-off top | 10 | 24h price ≥ +300% → 10, ≥ +100% → 5 |
| fresh | 10 | pool age < 6h → 10, < 24h → 5 |
| quiet book | 10 | fewer than 20 trades in 24h → 10 |

Bands: **TRAP ≥ 60**, **WATCH ≥ 35**, **CLEAN** below.

Exit math uses the constant-product approximation on half the pool liquidity:
`impact = amount / (liq/2 + amount)` — the same formula shown for each suggestion, so you can verify it by hand.

## Data

- GeckoTerminal public API (CoinGecko onchain data): new pools, trending pools, token pools.
- All endpoints, filters and math are visible in `lib/` — nothing hidden.

## Structure

```
scout.mjs        CLI: new | token | why | watch
lib/api.mjs      GeckoTerminal client with retries
lib/score.mjs    churn/trap scoring + exit-impact math
lib/report.mjs   brief builders (with [sN] citations) + audit
config.json      your screening rules
```

## Disclaimer

Research tooling, not financial advice. Scores are heuristics from live pool data; always cross-check the linked pool page before trading.

Sister projects: [TrapScan](https://trapscan-ftqinp9pg78.qoder.zone) (live pool-trap scanner), [TokenCheck](https://tokencheck-ftqinp9pg78.qoder.zone) (token risk cards), [SolBrief](https://solbrief-ftqinp9pg78.qoder.zone) (daily onchain brief).

MIT.
