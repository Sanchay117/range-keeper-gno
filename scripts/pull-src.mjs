// Download the on-chain source of packages under a prefix into a local folder.
// Usage: RPC=... node scripts/pull-src.mjs <prefix> <outdir>
import fs from "node:fs";
import path from "node:path";
import { abci } from "./q.mjs";

const [prefix, outdir] = process.argv.slice(2);
const paths = (await abci("vm/qpaths", prefix)).out.split("\n").filter(Boolean);
for (const pkg of paths) {
  const files = (await abci("vm/qfile", pkg)).out.split("\n").filter(Boolean);
  const dir = path.join(outdir, pkg);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) {
    const r = await abci("vm/qfile", pkg + "/" + f);
    fs.writeFileSync(path.join(dir, f), r.out);
  }
  console.log(pkg, files.length);
}
