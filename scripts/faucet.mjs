// Ask the Onyx agent faucet (the service gnomcp uses) to fund an address.
// Usage: node scripts/faucet.mjs <g1address> [--limits]
const FAUCET = "https://faucet-agent.onyx.testnets.gno.land";
const [address, flag] = process.argv.slice(2);

const limits = await fetch(FAUCET + "/limits").then((r) => r.text());
console.log("limits:", limits);
if (flag === "--limits" || !address) process.exit(0);

const res = await fetch(FAUCET + "/fund", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ address, chain_id: "onyx-1" }),
});
console.log(res.status, (await res.text()).slice(0, 400));
