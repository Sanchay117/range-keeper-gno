// Reads every live GnoSwap position on gno.land mainnet straight from the
// public RPC, in a handful of queries, and says which are out of range now.
// Read-only: nothing here signs or sends a transaction.

const RPC = 'https://rpc.gno.land:443';
const STAKER = 'g1q6d4ns7zkr492rgl0pcgf5ajaf2dlz0nnptky3'; // GnoSwap's staker realm
const PAGE = 400;

// Our own reading, shown (and labelled) only if the RPC does not answer.
const SNAPSHOT = {
  at: 'Dec 10 2026, about 03:30 UTC',
  live: 566,
  out: 140,
  pools: [
    ['GNOT / GNS · 0.3%', 473, 85],
    ['BUBBLE / GNOT · 0.3%', 73, 46],
    ['GNOT / GNOMIC · 0.3%', 6, 4],
    ['PERUN / GNS · 1%', 4, 3],
    ['PERUN / GNOT · 1%', 3, 1],
    ['PERUN / GNOMIC · 1%', 3, 1],
  ],
  smallPools: 4,
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function qeval(expr) {
  const body = { jsonrpc: '2.0', id: 1, method: 'abci_query', params: { path: 'vm/qeval', data: btoa(expr) } };
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('the RPC answered ' + r.status);
  const res = (await r.json()).result.response.ResponseBase;
  if (res.Error) throw new Error((res.Log || 'the query failed').split('\n')[0]);
  return atob(res.Data || '');
}
const asString = (out) => { const m = out.match(/^\("([\s\S]*)" string\)/); return m ? m[1].replace(/\\n/g, '\n') : ''; };
const asInt = (out) => Number((out.match(/-?\d+/) || ['0'])[0]);

// Runs inside GnoSwap's position realm. That file imports nothing we can use
// for numbers, so integers are printed by hand. One line per position that
// still holds liquidity: id|pool|lower|upper|owner.
const pageExpr = (offset) => `gno.land/r/gnoswap/position.func() string {
  itoa := func(n int) string { if n == 0 { return "0" }; neg := n < 0; if neg { n = -n }; s := ""; for n > 0 { s = string(rune(48 + n%10)) + s; n /= 10 }; if neg { s = "-" + s }; return s }
  out := ""
  GetPositions().IterateByOffset(${offset}, ${PAGE}, func(k string, v any) bool {
    p := v.(Position)
    if p.Burned() || p.Liquidity() == "0" { return false }
    id := uint64(0)
    for _, c := range k { id = id*10 + uint64(c-48) }
    owner, _ := GetPositionOwner(id)
    out += k + "|" + p.PoolKey() + "|" + itoa(int(p.TickLower())) + "|" + itoa(int(p.TickUpper())) + "|" + owner.String() + "\\n"
    return false
  })
  return out
}()`;

// Runs inside GnoSwap's staker realm: who staked each position.
const ownersExpr = (ids) => `gno.land/r/gnoswap/staker.func() string {
  out := ""
  for _, id := range []uint64{${ids.join(',')}} {
    o, err := GetDepositOwner(id)
    if err == nil { out += o.String() }
    out += ","
  }
  return out
}()`;

const symbol = (path) => { const s = path.split('.').pop(); return s === 'wugnot' ? 'GNOT' : s; };
const poolName = (key) => { const [a, b, fee] = key.split(':'); return `${symbol(a)} / ${symbol(b)} · ${Number(fee) / 10000}%`; };

function away(p, tick) {
  if (tick >= p.upper) return { side: 'above', pct: (Math.pow(1.0001, tick - p.upper) - 1) * 100 };
  if (tick < p.lower) return { side: 'below', pct: (1 - Math.pow(1.0001, tick - p.lower)) * 100 };
  return { side: 'inside', pct: 0 };
}
const pctText = (pct) => (pct < 1 ? pct.toFixed(2) : pct < 10 ? pct.toFixed(1) : Math.round(pct).toLocaleString('en-US')) + '%';

let state = null;      // filled once mainnet is read

async function readMainnet() {
  const size = asInt(await qeval('gno.land/r/gnoswap/position.GetPositions().Size()'));
  const pages = await Promise.all(Array.from({ length: Math.ceil(size / PAGE) }, (_, i) => qeval(pageExpr(i * PAGE))));
  const positions = [];
  for (const out of pages) {
    for (const line of asString(out).split('\n')) {
      if (!line) continue;
      const [id, pool, lower, upper, owner] = line.split('|');
      positions.push({ id: Number(id), pool, lower: Number(lower), upper: Number(upper), owner, staked: owner === STAKER });
    }
  }

  const staked = positions.filter((p) => p.staked);
  const chunks = [];
  for (let i = 0; i < staked.length; i += PAGE) chunks.push(staked.slice(i, i + PAGE));
  const poolKeys = [...new Set(positions.map((p) => p.pool))];
  const [ownerLists, ticks] = await Promise.all([
    Promise.all(chunks.map((c) => qeval(ownersExpr(c.map((p) => p.id))).then((o) => asString(o).split(',')))),
    Promise.all(poolKeys.map((k) => qeval(`gno.land/r/gnoswap/pool.GetSlot0Tick("${k}")`).then(asInt))),
  ]);
  chunks.forEach((c, i) => c.forEach((p, j) => { p.holder = ownerLists[i][j] || ''; }));
  const tickOf = Object.fromEntries(poolKeys.map((k, i) => [k, ticks[i]]));
  for (const p of positions) {
    if (!p.staked) p.holder = p.owner;
    Object.assign(p, away(p, tickOf[p.pool]));
  }
  return { positions, at: new Date() };
}

function renderPools(rows, more) {
  $('pools').innerHTML = rows.map(([name, live, out]) => `
    <li><div class="rk-pool__top"><span>${esc(name)}</span><span>${out} of ${live}</span></div>
    <div class="rk-pool__bar"><i style="width:${live ? Math.round((100 * out) / live) : 0}%"></i></div></li>`).join('');
  $('pools-more').textContent = more ? `Plus ${more} smaller pool${more === 1 ? '' : 's'}.` : '';
}

function row(p) {
  const where = p.side === 'inside'
    ? '<span class="rk-away is-in">In range</span>'
    : `<span class="rk-away">${pctText(p.pct)} ${p.side}</span>`;
  return `<li><a class="rk-id" href="https://gno.land/r/gnoswap/position:id/${p.id}">#${p.id}</a>` +
    `<span class="rk-pair">${esc(poolName(p.pool))}${p.staked ? ' · staked' : ''}</span>${where}</li>`;
}

const clock = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function showLive(s) {
  const out = s.positions.filter((p) => p.side !== 'inside');
  $('n-out').textContent = out.length.toLocaleString('en-US');
  $('n-live').textContent = s.positions.length.toLocaleString('en-US');
  $('live-dot').classList.add('is-live');
  $('live-label').textContent = `Live, read at ${clock(s.at)}`;
  const stakedOut = out.filter((p) => p.staked).length;
  $('source-note').textContent = `Read from rpc.gno.land by your browser at ${clock(s.at)}. ${stakedOut} of the ${out.length} out of range are staked, so they earn neither swap fees nor GNS rewards.`;

  const byPool = new Map();
  for (const p of s.positions) {
    const r = byPool.get(p.pool) || [poolName(p.pool), 0, 0];
    r[1]++;
    if (p.side !== 'inside') r[2]++;
    byPool.set(p.pool, r);
  }
  const pools = [...byPool.values()].sort((a, b) => b[1] - a[1]);
  renderPools(pools.slice(0, 3), Math.max(0, pools.length - 3));

  // The very furthest are mostly in thin pools with wild prices; show the
  // furthest in each of the two busiest pools instead, which are the ones a
  // reader is likely to hold.
  const furthest = [...out].sort((a, b) => b.pct - a.pct);
  const busiest = pools.slice(0, 2).map((r) => r[0]);
  const picks = busiest.flatMap((name) => furthest.filter((p) => poolName(p.pool) === name).slice(0, 2));
  $('furthest').innerHTML = picks.map(row).join('') || '<li><span class="rk-id">0</span><span class="rk-pair">Nothing is out of range right now.</span><span></span></li>';
}

function showSnapshot(err) {
  $('live-label').textContent = `${SNAPSHOT.at}`;
  $('source-note').textContent = `rpc.gno.land did not answer just now (${err.message}), so these are our own numbers from ${SNAPSHOT.at}. Reload to try again.`;
  renderPools(SNAPSHOT.pools.slice(0, 3), SNAPSHOT.smallPools + SNAPSHOT.pools.length - 3);
  $('furthest').innerHTML = '<li><span class="rk-id">…</span><span class="rk-pair">Needs a live read</span><span></span></li>';
}

function fieldError(on) {
  $('addr').setAttribute('aria-invalid', on ? 'true' : 'false');
  $('addr-err').hidden = !on;
}

function showMine(addr) {
  const box = $('result');
  const mine = state.positions.filter((p) => p.holder === addr).sort((a, b) => (a.side === 'inside') - (b.side === 'inside') || b.pct - a.pct);
  if (!mine.length) {
    $('check-status').textContent = 'No live GnoSwap positions for this address. Positions with no liquidity left are not counted.';
    box.innerHTML = '';
    return;
  }
  const out = mine.filter((p) => p.side !== 'inside').length;
  $('check-status').textContent = `${mine.length} position${mine.length === 1 ? '' : 's'}, ${out} out of range. ` +
    (out ? 'Range Keeper is not on mainnet yet, so it cannot move these for you today.' : mine.length === 1 ? 'It is earning.' : 'All of them are earning.');
  const shown = mine.slice(0, 4).map((p) => `<li><a class="link" href="https://gno.land/r/gnoswap/position:id/${p.id}">#${p.id} ${esc(poolName(p.pool))}</a>` +
    `<span class="rk-away">${p.side === 'inside' ? 'In range' : `${pctText(p.pct)} ${p.side}`}</span></li>`).join('');
  box.innerHTML = `<ul class="rk-mine">${shown}</ul>` + (mine.length > 4 ? `<p class="rk-more">And ${mine.length - 4} more.</p>` : '');
}

let reading = null;
function refresh() {
  reading = readMainnet()
    .then((s) => { state = s; showLive(s); return s; })
    .finally(() => { reading = null; });
  return reading;
}

$('check-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const addr = $('addr').value.trim().toLowerCase();
  if (!/^g1[a-z0-9]{38}$/.test(addr)) {
    fieldError(true);
    $('result').innerHTML = '';
    $('check-status').textContent = '';
    $('addr').focus();
    return;
  }
  fieldError(false);
  // Every check reads mainnet again, so the answer is as of now.
  $('check-status').textContent = 'Reading mainnet for this address…';
  try {
    await (reading || refresh());
    showMine(addr);
  } catch (err) {
    $('check-status').textContent = `rpc.gno.land did not answer (${err.message}). Try again in a moment.`;
  }
});
$('addr').addEventListener('input', () => { if ($('addr').getAttribute('aria-invalid') === 'true') fieldError(false); });

refresh().catch(showSnapshot);
