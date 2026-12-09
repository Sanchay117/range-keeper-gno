// Query the tx-indexer GraphQL API.
// Usage: node scripts/gql.mjs '<graphql query>'   (INDEXER env var, default Onyx)
const INDEXER = process.env.INDEXER || "https://indexer.onyx.testnets.gno.land/graphql/query";
const q = process.argv[2];
const r = await fetch(INDEXER, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: q }) });
const t = await r.text();
console.log(t.length > 20000 ? t.slice(0, 20000) + "\n...truncated" : t);
