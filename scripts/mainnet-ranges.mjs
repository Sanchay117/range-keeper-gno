// Read every live GnoSwap position on gno.land mainnet in a few queries and
// say which are out of range right now.
// Usage: node scripts/mainnet-ranges.mjs [page size, default 400] [--json]
const RPC = process.env.RPC || "https://rpc.gno.land:443";
const pageSize = Number(process.argv[2]) || 400;
const asJson = process.argv.includes("--json");

async function qeval(expr) {
  const body = { jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: "vm/qeval", data: Buffer.from(expr).toString("base64") } };
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const res = (await r.json()).result.response.ResponseBase;
  if (res.Error) throw new Error((res.Log || "").split("\n")[0]);
  const out = Buffer.from(res.Data || "", "base64").toString();
  const m = out.match(/^\("([\s\S]*)" string\)/);
  return m ? m[1].replace(/\\n/g, "\n") : out;
}

// Runs inside gno.land/r/gnoswap/position: no imports, so integers are
// printed by hand. One line per position that still holds liquidity.
const listPage = (offset, count) => `gno.land/r/gnoswap/position.func() string {
  itoa := func(n int) string { if n == 0 { return "0" }; neg := n < 0; if neg { n = -n }; s := ""; for n > 0 { s = string(rune(48 + n%10)) + s; n /= 10 }; if neg { s = "-" + s }; return s }
  out := ""
  GetPositions().IterateByOffset(${offset}, ${count}, func(k string, v any) bool {
    p := v.(Position)
    if p.Burned() || p.Liquidity() == "0" { return false }
    id := uint64(0)
    for _, c := range k { id = id*10 + uint64(c-48) }
    owner, _ := GetPositionOwner(id)
    out += k + "|" + p.PoolKey() + "|" + p.Liquidity() + "|" + itoa(int(p.TickLower())) + "|" + itoa(int(p.TickUpper())) + "|" + owner.String() + "\\n"
    return false
  })
  return out
}()`;

const t0 = Date.now();
const positions = [];
for (let offset = 0; ; offset += pageSize) {
  const text = await qeval(listPage(offset, pageSize));
  const lines = text.split("\n").filter(Boolean);
  for (const l of lines) {
    const [id, pool, liquidity, lower, upper, owner] = l.split("|");
    positions.push({ id: Number(id), pool, liquidity, lower: Number(lower), upper: Number(upper), owner });
  }
  if (offset > 5000) break;
  // Stop when a page past the end comes back empty twice over.
  const probe = await qeval(`gno.land/r/gnoswap/position.func() string { n := 0; GetPositions().IterateByOffset(${offset + pageSize}, 1, func(k string, v any) bool { n++; return false }); if n == 0 { return "end" }; return "more" }()`);
  if (probe.includes("end")) break;
}

const pools = [...new Set(positions.map((p) => p.pool))];
const ticks = {};
for (const pool of pools) {
  const out = await qeval(`gno.land/r/gnoswap/pool.GetSlot0Tick("${pool}")`);
  ticks[pool] = Number(out.match(/-?\d+/)[0]);
}
const staker = "g1q6d4ns7zkr492rgl0pcgf5ajaf2dlz0nnptky3";
let out = 0, staked = 0, stakedOut = 0;
for (const p of positions) {
  const t = ticks[p.pool];
  p.side = t < p.lower ? "below" : t >= p.upper ? "above" : "inside";
  p.staked = p.owner === staker;
  if (p.side !== "inside") out++;
  if (p.staked) staked++;
  if (p.staked && p.side !== "inside") stakedOut++;
}
if (asJson) {
  console.log(JSON.stringify({ at: new Date().toISOString(), ticks, positions }));
} else {
  console.log(`${positions.length} positions hold liquidity; ${out} out of range (${((100 * out) / positions.length).toFixed(1)}%); ${staked} staked, ${stakedOut} of them out of range. ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  for (const pool of pools) {
    const ps = positions.filter((p) => p.pool === pool);
    console.log(`  ${pool.replace(/gno\.land\/r\//g, "")} tick ${ticks[pool]}: ${ps.length} live, ${ps.filter((p) => p.side !== "inside").length} out`);
  }
}
