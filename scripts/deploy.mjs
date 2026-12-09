// Publish the Gno packages to a chain with gnokey.
//
// Usage: node scripts/deploy.mjs <key> [suffix] [names]
//
// names is a comma-separated list of rangemath, rangekeeper and sandbox
// (default: all three, in that order).
//
// Deployed Gno packages can never be replaced, so dev builds go out under an
// extra path element: "d2" publishes .../d2/rangemath, .../d2/rangekeeper and
// .../d2/rangekeeper/sandbox, with imports rewritten to match. No suffix
// publishes the real paths. Test files are left out.
//
// Onyx enables a new package a minute or so after it is deployed, so the
// script waits until each one can be read before deploying the next.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { abci } from "./q.mjs";

const [key, suffix = "", names = "rangemath,rangekeeper,sandbox"] = process.argv.slice(2);
if (!key) {
  console.error("usage: node scripts/deploy.mjs <key> [suffix] [rangemath,rangekeeper,sandbox]");
  process.exit(1);
}
const NS = "g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf";
const REMOTE = process.env.REMOTE || "https://rpc.onyx.testnets.gno.land:443";
const CHAIN = process.env.CHAIN || "onyx-1";
const tag = suffix ? suffix + "/" : "";
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const all = {
  rangemath: { dir: "gno/p/rangemath", from: `gno.land/p/${NS}/rangemath`, gas: 150_000_000, deposit: "30000000ugnot" },
  rangekeeper: { dir: "gno/r/rangekeeper", from: `gno.land/r/${NS}/rangekeeper`, gas: 500_000_000, deposit: "60000000ugnot" },
  sandbox: { dir: "gno/r/sandbox", from: `gno.land/r/${NS}/rangekeeper/sandbox`, gas: 300_000_000, deposit: "30000000ugnot" },
};
const pkgs = names.split(",").map((n) => {
  if (!all[n]) throw new Error(`unknown package ${n}`);
  return all[n];
});

// The sandbox path sits under the realm's path, so one rename covers both.
const renames = [
  [`gno.land/p/${NS}/rangemath`, `gno.land/p/${NS}/${tag}rangemath`],
  [`gno.land/r/${NS}/rangekeeper`, `gno.land/r/${NS}/${tag}rangekeeper`],
];
const rename = (s) => renames.reduce((acc, [a, b]) => acc.split(a).join(b), s);

async function waitLive(pkgpath) {
  for (let i = 0; i < 40; i++) {
    const res = await abci("vm/qfile", pkgpath).catch(() => null);
    if (res && res.ok) return;
    await new Promise((r) => setTimeout(r, 10_000));
  }
  throw new Error(`${pkgpath} was not live after about 7 minutes`);
}

const password = fs.readFileSync(path.join(os.homedir(), ".gno/range-keeper/password"));
for (const p of pkgs) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "rk-deploy-"));
  for (const f of fs.readdirSync(path.join(repo, p.dir))) {
    if (f.endsWith("_test.gno") || f.endsWith("_filetest.gno")) continue;
    const src = fs.readFileSync(path.join(repo, p.dir, f), "utf8");
    fs.writeFileSync(path.join(out, f), rename(src));
  }
  const pkgpath = rename(p.from);
  console.log(`deploying ${pkgpath} from ${out}`);
  const args = [
    "maketx", "addpkg",
    "-pkgpath", pkgpath, "-pkgdir", out,
    "-max-deposit", p.deposit,
    "-gas-fee", `${Math.ceil(p.gas / 1000)}ugnot`, "-gas-wanted", String(p.gas),
    "-broadcast", "-chainid", CHAIN, "-remote", REMOTE,
    "-insecure-password-stdin", key,
  ];
  try {
    const res = execFileSync(path.join(os.homedir(), ".gno/bin/gnokey"), args, { input: password });
    console.log(res.toString().split("\n").filter((l) => !l.startsWith("EVENTS")).join("\n"));
  } catch (e) {
    console.error((e.stdout || "").toString() + (e.stderr || "").toString());
    process.exit(1);
  }
  process.stdout.write(`waiting for ${pkgpath} to go live...`);
  await waitLive(pkgpath);
  console.log(" live");
}
