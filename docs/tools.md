# Tools

Twelve read-only tools. None of them can sign, send, or ask for secrets.

| Tool | What it does |
| --- | --- |
| `chain_status` | Base block, gas, and RPC health |
| `guard_check` | Transparent 0–100 risk score with per-factor reasons |
| `token_intel` | Price, liquidity, volume, holders, tax, and pool data |
| `most_traded` | Live ranking of Clanker pools by 24h volume |
| `launches_feed` | Fresh Clanker launches, newest first |
| `creator_fees` | Creator tax, total volume, accrued fees, payout state |
| `fee_calculator` | Exact Clanker fee math for any volume and creator tax |
| `wallet_profile` | Read-only balances and activity on chain 8453 |
| `quote_simulate` | Estimated quote with price impact — labelled estimate |
| `copycat_check` | Canonical contract, or a same-symbol copycat? |
| `risk_check` | PASS / WARN / BLOCK for an approval or transaction intent |
| `token_search` | Find Clanker tokens by name or symbol |

Fee math used by `fee_calculator` (Clanker v5): traders pay the creator tax (1–10%); Clanker share is min(1%, max(10% of tax, 0.5%)), the rest goes to the creator. Example: $10,000 volume at 2% creator tax → creator $150, Clanker $50, trader total $200.
