// A Range Keeper keeper: asks the realm which positions are ready to move and
// calls Rebalance on each, earning the owners' tips.
//
// Usage: node scripts/keeper.mjs [--once] [--every 30]
//
// Environment:
//   KEEPER_KEY      gnokey key name to sign with (default rk-keeper)
//   PASSWORD_FILE   file holding that key's password (default ~/.gno/range-keeper/password)
//   GNOKEY          gnokey binary (default ~/.gno/bin/gnokey)
//   REALM           realm path (default the deployed Range Keeper)
//   RPC, CHAIN      network (default Onyx)
//   GAS             gas wanted per move (default 800000000)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { abci } from "./q.mjs";

const run = promisify(execFile);
const home = os.homedir();
const KEY = process.env.KEEPER_KEY || "rk-keeper";
const PASSWORD_FILE = process.env.PASSWORD_FILE || path.join(home, ".gno/range-keeper/password");
const GNOKEY = process.env.GNOKEY || path.join(home, ".gno/bin/gnokey");
const REALM = process.env.REALM || "gno.land/r/g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf/rangekeeper/v4";
const RPC = process.env.RPC || "https://rpc.onyx.testnets.gno.land:443";
const CHAIN = process.env.CHAIN || "onyx-1";
const GAS = Number(process.env.GAS || 800_000_000);

const args = process.argv.slice(2);
const once = args.includes("--once");
const every = Number(args[args.indexOf("--every") + 1]) || 30;

const log = (...a) => console.log(new Date().toISOString(), ...a);

async function ready() {
  const res = await abci("vm/qeval", `${REALM}.Ready()`);
  if (!res.ok) throw new Error("Ready() failed: " + res.out.split("\n")[0]);
  const m = res.out.match(/^\("(.*)" string\)/);
  return m && m[1] ? m[1].split(",") : [];
}

async function rebalance(id) {
  // gnokey reads the password up to a newline and fails without one
  const password = fs.readFileSync(PASSWORD_FILE, "utf8").replace(/\n?$/, "\n");
  const cmd = [
    "maketx", "call", "-pkgpath", REALM, "-func", "Rebalance", "-args", id,
    "-gas-fee", `${Math.ceil(GAS / 1000)}ugnot`, "-gas-wanted", String(GAS),
    "-broadcast", "-chainid", CHAIN, "-remote", RPC, "-insecure-password-stdin", KEY,
  ];
  const child = run(GNOKEY, cmd, { timeout: 120_000 });
  child.child.stdin.end(password);
  try {
    const { stdout } = await child;
    const used = stdout.match(/GAS USED:\s+(\d+)/)?.[1];
    const height = stdout.match(/HEIGHT:\s+(\d+)/)?.[1];
    log(`moved #${id} at block ${height}, gas ${used}`);
  } catch (e) {
    // Another keeper may have moved it first, or the price came back: the
    // realm refuses and nothing changes.
    const why = ((e.stdout || "") + (e.stderr || "")).match(/Data: (.*)/)?.[1] || e.message;
    log(`#${id} not moved: ${why.slice(0, 1000)}`);
  }
}

async function pass() {
  try {
    const ids = await ready();
    if (ids.length) log("ready:", ids.join(", "));
    for (const id of ids) await rebalance(id);
  } catch (e) {
    log("pass failed:", e.message);
  }
}

log(`keeper ${KEY} watching ${REALM}${once ? " once" : ` every ${every}s`}`);
await pass();
while (!once) {
  await new Promise((r) => setTimeout(r, every * 1000));
  await pass();
}
