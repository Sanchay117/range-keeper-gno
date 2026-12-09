// Read-only chain queries: render, eval, file, balance.
// Usage:
//   node scripts/q.mjs render <pkgpath>:<path>
//   node scripts/q.mjs eval '<pkgpath>.Expr(...)'
//   node scripts/q.mjs file <pkgpath>[/<file>]
//   node scripts/q.mjs bal <g1address>
// Network: RPC env var, default Onyx.
const RPC = process.env.RPC || "https://rpc.onyx.testnets.gno.land:443";

export async function abci(path, data) {
  const body = { jsonrpc: "2.0", id: 1, method: "abci_query", params: { path, data: Buffer.from(data).toString("base64") } };
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  const res = j.result.response.ResponseBase;
  const out = Buffer.from(res.Data || "", "base64").toString();
  if (res.Error) return { ok: false, out: res.Log || JSON.stringify(res.Error) };
  return { ok: true, out };
}

import { pathToFileURL } from "node:url";
const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const [cmd, arg] = isMain ? process.argv.slice(2) : [];
if (cmd) {
  const paths = { render: "vm/qrender", eval: "vm/qeval", file: "vm/qfile", bal: "bank/balances/" + arg };
  const p = paths[cmd];
  if (!p) { console.error("unknown command", cmd); process.exit(1); }
  const res = await abci(p, cmd === "bal" ? "" : arg);
  console.log(res.out);
  if (!res.ok) process.exit(2);
}
