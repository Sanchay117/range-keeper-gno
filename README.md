# Range Keeper

Keeps GnoSwap liquidity in range on gno.land. When the price stays outside your range, any keeper can move it back for the tip you set. Only you can withdraw.

- **Try it, no setup beyond a test wallet (about 5 minutes):** [the sandbox on Onyx](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4/sandbox)
- **Watch it (72 seconds):** [the demo film on YouTube](https://youtu.be/ciC-gptJzkw)
- **The realm:** [gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4) on Onyx testnet
- **A staked move, told in words:** [position #25's history](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4:position/25)
- **The site, with a live mainnet check:** [range-keeper-gno-site.vercel.app](https://range-keeper-gno-site.vercel.app/), which reads every GnoSwap position on mainnet from your browser and checks your own address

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
| `spreadBps` | 10 to 20,000 | How far a new range reaches each side of the price (500 is about ±5%), rounded to whole tick spacings: 60 ticks (about 0.6%) in 0.3% pools, 200 (about 2%) in 1% pools |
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

Every position here is one of our own test positions on testnet. The first move below we set up; the second followed other people's trades.

- **A staked move in the deployed realm:** position #25 in GnoSwap's GNOT/GNS 0.3% pool, the pool its staker rewards. We opened it just above the price and deposited it staked. The price had already been below it for longer than its 5-minute wait, so our keeper bot (`scripts/keeper.mjs`) moved it at its next check: block 1,754,076, 381 million gas. In one transaction the realm unstaked it, took out 0.9999 GNOT, paid the 0.0009 GNOT tip, sold 0.4357 GNOT for 1.7288 GNS (the oracle floor was 1.7114 GNS), put the rest back around the price and staked it again. [Its page](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4:position/25) tells the same story.
- **Moves after other people's trades:** between Dec 10 and Dec 13, other Onyx users traded in that 0.3% pool (we saw swaps from two addresses that aren't ours, at blocks 1,761,223 and 1,764,158), and the price ended below staked positions #21, #23 and #25. On Dec 13 our keeper bot moved all three back within 14 seconds (blocks 1,829,935 to 1,829,939, 412 to 420 million gas each). [#21's move](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4:position/21) also collected the 0.0023 GNOT of swap fees it had earned.
- **The first move, in the first release:** position #17 at block 1,748,600, after the price went above its range: 323 million gas, sold 2.93 GNS for 0.706 GNOT against an oracle floor of 0.697.
- **The judge path with a brand-new key**, run by a reviewer who had not seen the code: faucet, demo position, Approve, Deposit, push the demo price. Our keeper bot moved the position 1 min 24 s after the push. We ran the path again on v4 on Dec 13 (position #32): one push took the price out of range and the keeper moved it back at block 1,830,085.
- **Refusals we checked:** a stranger's `Withdraw`, a `Rebalance` before the wait was over, `restake` on a pool with no rewards (GnoSwap refuses it), and the owner's `Withdraw` of a staked position (it works).
- After every move the realm held zero tokens.

## What it doesn't do, today

- **Run on mainnet.** It runs on Onyx testnet with test tokens. The mainnet page only reads.
- **Make a trend free.** Re-centring sells some of one token at the new price. If the price keeps going, each move locks that in, as any rebalance does.
- **Pay for small moves.** A move costs a keeper about 0.3 GNOT of gas plus 0.8 to 1.5 GNOT of storage on Onyx (7.8 to 14.9 KB, mostly in GnoSwap's own realms). A small position's tip won't cover that unless someone keeps for free.
- **Move fast in a pool with one observation.** GnoSwap's GNOT/GNS pool keeps a single price observation on both mainnet and Onyx, so a move there needs the whole wait to pass with no swap. Anyone can add observation slots with `pool.IncreaseObservationCardinalityNext` (about 0.09 GNOT a slot), which fixes it for every user of the pool.
- **Pick your range for you.** It centres the new range on the price at the width you chose. It predicts nothing.

## Try it

The [sandbox](https://onyx.testnets.gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4/sandbox) is a separate realm for testing on Onyx only. It gives each address one small position a day in a demo pool, a GNOT/GNS 1% pool we opened on GnoSwap's Onyx contracts and added liquidity to, and a `PushPrice` button that moves that pool's price just past your range, because nobody else trades there. Range Keeper never calls the sandbox: a move after a push passes the same oracle checks as any other. Each step's page links a prefilled form. With [Adena](https://adena.app) the form signs in the browser; without it, gnoweb shows the `gnokey` command. The four steps cost up to about 6 test GNOT in gas and storage; the [Onyx faucet](https://faucet.gno.land) gives 50.

## Run a keeper

```sh
node scripts/keeper.mjs --every 30
```

It asks `Ready()` for work and calls `Rebalance` on each id. It signs with a local `gnokey` key (`KEEPER_KEY`, default `rk-keeper`) and reads its password from `PASSWORD_FILE`. Measured on Onyx: 0.27 to 0.40 billion gas a move, including GnoSwap's own unstake, collect, swap, mint and stake.

Our keeper runs on GitHub Actions ([`.github/workflows/keeper.yml`](.github/workflows/keeper.yml)): each run checks every 30 seconds for about five and a half hours and then queues the next, so its logs on the Actions tab show every move it makes. Anyone else can run the same script with their own key; the realm pays the tip to whoever moves a position first.

## Repository

| Path | What it is |
|---|---|
| `gno/p/rangemath` | Pure maths: centred ranges rounded to the tick spacing, a swap plan that accounts for its own price impact, and the minimum output from an oracle price. 13 tests. |
| `gno/r/rangekeeper` | The realm: custody, rules, the readiness check, `Rebalance`, and the pages. |
| `gno/r/sandbox` | Demo positions and the demo price pusher. Onyx only. Its publisher can `Retire` it, which hands its demo tokens back for the next release; Range Keeper itself has no admin. |
| `site/` | The site, live at [range-keeper-gno-site.vercel.app](https://range-keeper-gno-site.vercel.app/): static HTML with the live mainnet check. Vercel serves this folder as it is. |
| `web-src/` | The source of the hero's three.js scene. `npm install && npm run build` there writes `site/js/hero-scene.js`. |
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
| Realm | `gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4` (address `g1jl02k70857wj4karfy8hqdwkrd92fz5apa6gk2`) |
| Sandbox | `gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4/sandbox` (address `g1a4ednqpc56r5m8whm3eq48y6whmkr2y26tpmry`) |

Published Gno packages can't be replaced, so each fix ships under a new version and positions move across with `Withdraw` and `Deposit`. Earlier releases (`.../rangekeeper`, v2 and v3) are still on chain, unused. `RK_VERSION=v5 node scripts/deploy.mjs <key> "" rangekeeper,sandbox` publishes the next one.

Built for the Gnome Tavern hackathon on gno.land.
