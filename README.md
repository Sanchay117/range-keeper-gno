# Range Keeper

Keeps GnoSwap liquidity in range on gno.land. When the price stays outside your range, any keeper can move it back for the tip you set. Only you can withdraw.

- **Try it, no setup beyond a test wallet (about 5 minutes):** [the sandbox on Onyx](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/sandbox)
- **The realm:** [gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper) on Onyx testnet
- **A real move, told in words:** [position #17's history](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper:position/17)
- **Live mainnet check:** [`site/`](site/), a static page that reads every GnoSwap position on mainnet from your browser

## The problem

On gno.land mainnet, **140 of the 566 GnoSwap positions that still hold liquidity are out of range**, and 121 of those are staked (read Dec 10 2026, about 03:30 UTC; `node scripts/mainnet-ranges.mjs` reads it again). Out of range, a position earns no swap fees, and GnoSwap's staker pays GNS rewards to in-range liquidity only.

GnoSwap can't move a range for you. `Reposition` is owner-only and needs the position emptied first, and a position's operator can only collect fees. So today someone has to notice, unstake, collect, withdraw, swap, mint and stake again by hand.

## What it does

Range Keeper is a Gno realm that holds your position NFT and re-centres it on the price when the price stays out, by rules you set. Anyone can run the move and earn your tip. Nobody but you can withdraw.

1. **Approve.** One call on GnoSwap's `gnft` realm lets Range Keeper hold your position NFT.
2. **Deposit with your rules.** How wide a new range reaches each side of the price, how long to wait, a slippage limit, the keeper's tip, and whether to keep it staked.
3. **A keeper moves it.** `Rebalance(positionId)` unstakes, collects, takes the liquidity out, pays the tip, swaps so the tokens fit the new range, puts them back, sends anything left over to you and stakes again. One transaction. Your position page then says what happened in plain words.

## Why it needs Gno

- **The realm is the custodian and the guard at once.** It owns the NFT and calls GnoSwap's `position`, `pool`, `router` and `staker` realms directly, in the same transaction that checks the price. No off-chain service decides when a move is allowed.
- **GnoSwap's own oracle is the trigger.** `pool.OracleConsult` gives the average price over the owner's wait window and over the last minute. Both must agree before a keeper can move anything.
- **The realm's page is the app.** `Render` shows positions, rules, readiness and move history, with gnoweb forms prefilled through `$help` links, so on Onyx there is no front end to host and nothing to trust but the chain.

## Rules an owner sets

| Rule | Range | Meaning |
|---|---|---|
| `spreadBps` | 10 to 20,000 | How far a new range reaches each side of the price (500 is about ±5%) |
| `waitMinutes` | 1 to 1,440 | How long the price must stay outside before a move |
| `slippageBps` | 5 to 500 | The most a move's swap may lose against the oracle's one-minute average |
| `tipBps` | 0 to 50 | What a keeper earns per move, as a share of the position |
| `restake` | true or false | Keep the position in GnoSwap's staker |

`SetRules` changes them, `Pause` and `Resume` switch moves off and on, and `Withdraw` returns the NFT at any time, unstaking it first if needed.

## When a keeper may move a position

All of these, checked inside `Rebalance` itself:

- the price is outside the range, and the owner hasn't paused moves;
- the last move was at least one wait window ago;
- GnoSwap's oracle shows the **average** price over the whole wait window was outside on the same side, so a short spike can't trigger a move;
- the price is within the owner's slippage of its one-minute average, so it wasn't pushed in the same transaction;
- the move's swap returns at least the oracle price minus the slippage limit, or the whole move is undone.

If another keeper got there first, or the price came back, `Rebalance` refuses and nothing changes, so two keepers racing can't both move a position. `Status(id)` explains in words why a position is or isn't ready, and `Ready()` lists the ids a keeper may move now.

## Proof, on Onyx (Dec 9 to 10 2026)

- **The deployed realm's first move:** position #17 at block 1,748,600, moved by our keeper bot (`scripts/keeper.mjs`) for 323 million gas. The price had gone above the range. The realm sold 2.93 GNS for 0.706 GNOT (the oracle floor was 0.697 GNOT), put 0.7055 GNOT and 3.66 GNS into the new range, and sent the 0.0001 GNOT that didn't fit back to the owner.
- **A staked move in GnoSwap's main GNOT/GNS pool**, on a dev build: unstake, collect, re-centre and stake again in one transaction at block 1,748,477, 397 million gas.
- **The full judge path with a brand-new key:** faucet, demo position, Approve, Deposit, push the demo price, keeper move. The move left 0.0015 GNOT over, returned to the owner.
- **Refusals we checked:** a stranger's `Withdraw`, a `Rebalance` before the wait was over, `restake` on a pool with no rewards (GnoSwap refuses it), and the owner's `Withdraw` of a staked position (it works).
- After every move the realm held zero tokens.

## What it doesn't do, today

- **Run on mainnet.** It runs on Onyx testnet with test tokens. The mainnet page only reads.
- **Make a trend free.** Re-centring sells some of one token at the new price. If the price keeps going, each move locks that in, as any rebalance does.
- **Pay for small moves.** A move costs a keeper about 0.3 GNOT of gas plus 0.8 to 1.5 GNOT of storage on Onyx (7.8 to 14.9 KB, mostly in GnoSwap's own realms). A small position's tip won't cover that unless someone keeps for free.
- **Move fast in a pool with one observation.** GnoSwap's GNOT/GNS pool keeps a single price observation on both mainnet and Onyx, so a move there needs the whole wait to pass with no swap. Anyone can add observation slots with `pool.IncreaseObservationCardinalityNext` (about 0.09 GNOT a slot), which fixes it for every user of the pool.
- **Pick your range for you.** It centres the new range on the price at the width you chose. It predicts nothing.

## Try it

The [sandbox](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/sandbox) is a separate realm for testing on Onyx only. It gives each address one small position a day in a demo GNOT/GNS pool, and a `PushPrice` button that moves the demo pool's price just past your range, because the demo pool has no other traders. Each step's page links a prefilled form. With [Adena](https://adena.app) the form signs in the browser; without it, gnoweb shows the `gnokey` command. Test GNOT comes from the [Onyx faucet](https://faucet.gno.land).

## Run a keeper

```sh
node scripts/keeper.mjs --every 30
```

It asks `Ready()` for work and calls `Rebalance` on each id. It signs with a local `gnokey` key (`KEEPER_KEY`, default `rk-keeper`) and reads its password from `PASSWORD_FILE`. Measured on Onyx: 0.27 to 0.40 billion gas a move, including GnoSwap's own unstake, collect, swap, mint and stake.

## Repository

| Path | What it is |
|---|---|
| `gno/p/rangemath` | Pure maths: centred ranges rounded to the tick spacing, a swap plan that accounts for its own price impact, and the minimum output from an oracle price. 13 tests. |
| `gno/r/rangekeeper` | The realm: custody, rules, the readiness check, `Rebalance`, and the pages. |
| `gno/r/sandbox` | Demo positions and the demo price pusher. Onyx only. |
| `site/` | The static page with the live mainnet check. No build step. |
| `scripts/` | `deploy.mjs`, `keeper.mjs`, `mainnet-ranges.mjs`, `balances.mjs`, and small query and transaction helpers. |

```sh
cd gno && gno test ./p/rangemath ./r/rangekeeper   # unit tests
node scripts/mainnet-ranges.mjs                      # count out-of-range positions on mainnet
python3 -m http.server 4319 --directory site         # the page, at http://127.0.0.1:4319
```

### Deployed on Onyx (`onyx-1`)

| Package | Path |
|---|---|
| Range maths | `gno.land/p/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangemath` |
| Realm | `gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper` (address `g1fqxxwcf29dzuusu75dljh0fcg5pr2jzukjghkh`) |
| Sandbox | `gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/sandbox` |

Built for the Gnome Tavern hackathon on gno.land.
