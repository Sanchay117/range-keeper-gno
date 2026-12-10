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
// A release that changes the realm but not rangemath goes out under a version
// after the realm's name, the usual Gno way: RK_VERSION=v2 publishes
// .../rangekeeper/v2 and .../rangekeeper/v2/sandbox, still importing the
// published rangemath. Run it with names "rangekeeper,sandbox".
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
const version = process.env.RK_VERSION ? "/" + process.env.RK_VERSION : "";
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const all = {
  rangemath: { dir: "gno/p/rangemath", from: `gno.land/p/${NS}/rangemath`, gas: 150_000_000, deposit: "30000000ugnot" },
  rangekeeper: { dir: "gno/r/rangekeeper", from: `gno.land/r/${NS}/rangekeeper`, gas: 500_000_000, deposit: "60000000ugnot" },
  sandbox: { dir: "gno/r/sandbox", from: `gno.land/r/${NS}/rangekeeper/sandbox`, gas: 300_000_000, deposit: "30000000ugnot" },
};
// A name may carry a version to publish under, as in "sandbox/v2", when a
// path is already taken.
const pkgs = names.split(",").map((n) => {
  const [base, version] = n.split("/");
  if (!all[base]) throw new Error(`unknown package ${base}`);
  return version ? { ...all[base], from: `${all[base].from}/${version}` } : all[base];
});

// The sandbox path sits under the realm's path, so one rename covers both.
const renames = [
  [`gno.land/p/${NS}/rangemath`, `gno.land/p/${NS}/${tag}rangemath`],
  [`gno.land/r/${NS}/rangekeeper`, `gno.land/r/${NS}/${tag}rangekeeper${version}`],
];
const rename = (s) => renames.reduce((acc, [a, b]) => acc.split(a).join(b), s);

// Onyx's enabler has been seen to skip a package added in the same block as
// another one, so a package that stays dark this long needs a new path.
async function waitLive(pkgpath) {
  for (let i = 0; i < 30; i++) {
    const res = await abci("vm/qfile", pkgpath).catch(() => null);
    if (res && res.ok) return;
    await new Promise((r) => setTimeout(r, 10_000));
  }
  throw new Error(`${pkgpath} was not enabled after 5 minutes: check https://gpas.onyx.testnets.gno.land/?path=${pkgpath}, and publish under a version (name/v2) if it was skipped`);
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
