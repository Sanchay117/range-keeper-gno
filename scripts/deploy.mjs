// Publish the Gno packages to a chain with gnokey.
//
// Usage: node scripts/deploy.mjs <key> [suffix] [p|r|both]
//
// Deployed Gno packages can never be replaced, so dev builds go out under an
// extra path element: "d1" publishes rangemath as .../d1/rangemath and the
// realm as .../d1/rangekeeper, with the realm's import rewritten to match. No
// suffix publishes the real paths. Test files are left out.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const [key, suffix = "", which = "both"] = process.argv.slice(2);
if (!key) {
  console.error("usage: node scripts/deploy.mjs <key> [suffix] [p|r|both]");
  process.exit(1);
}
const NS = "g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf";
const REMOTE = process.env.REMOTE || "https://rpc.onyx.testnets.gno.land:443";
const CHAIN = process.env.CHAIN || "onyx-1";
const tag = suffix ? suffix + "/" : "";
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const pkgs = [
  { dir: "gno/p/rangemath", from: `gno.land/p/${NS}/rangemath`, gas: 120_000_000, deposit: "30000000ugnot" },
  { dir: "gno/r/rangekeeper", from: `gno.land/r/${NS}/rangekeeper`, gas: 400_000_000, deposit: "60000000ugnot" },
].filter((p) => which === "both" || p.dir.includes(`/${which}/`));

const renames = [
  [`gno.land/p/${NS}/rangemath`, `gno.land/p/${NS}/${tag}rangemath`],
  [`gno.land/r/${NS}/rangekeeper`, `gno.land/r/${NS}/${tag}rangekeeper`],
];
const rename = (s) => renames.reduce((acc, [a, b]) => acc.split(a).join(b), s);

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
}
