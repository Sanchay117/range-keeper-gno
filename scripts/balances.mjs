// Print GNOT, wrapped GNOT and GNS for addresses, in whole tokens.
// Usage: node scripts/balances.mjs [name=g1address ...]
// With no arguments it shows the project's test keys and realms.
import { abci } from "./q.mjs";

const defaults = {
  deployer: "g1fc9e5fhnpzx2y57qnyas78cnd4wk9n5lcu6ajf",
  lp: "g1t806cuu7zxeg3e4z3mh3wvddtle80yxs95u28x",
  mm: "g1nrsjazveeqwtn2gh8nhm7u8y4xewgm7l4ut9rn",
  keeper: "g1udq0zq8ewha2a47tz4ygqakkdcxxx027p0dqeg",
  judge: "g1z48m5ms9apzrnd4xld5sy92equn5ja883snu8c",
  fund: "g1zmhh4zhujf62jp8kcd6mvk2t46mkhpk4snzcnp",
  rangekeeper: "g13j6rjpznwqyk903c634sghaqstx2wq89z20ud5",
  "rangekeeper (v1)": "g1fqxxwcf29dzuusu75dljh0fcg5pr2jzukjghkh",
  sandbox: "g1qzs580eslagsw4pk5794lqapz0388ug43e66jc",
  "sandbox (v1)": "g1jmd34g6dt9rdlrrng4kw8a7hev24gy9mszmpzr",
};
const args = process.argv.slice(2);
const list = args.length ? Object.fromEntries(args.map((a) => a.split("="))) : defaults;

const units = (s) => (Number(s) / 1e6).toFixed(4);
for (const [name, addr] of Object.entries(list)) {
  const gnot = (await abci("bank/balances/" + addr, "")).out.replace(/"|ugnot/g, "") || "0";
  const wugnot = (await abci("vm/qeval", `gno.land/r/gnoland/wugnot.BalanceOf(address("${addr}"))`)).out.match(/-?\d+/)?.[0] ?? "?";
  const gns = (await abci("vm/qeval", `gno.land/r/gnoswap/gns.BalanceOf(address("${addr}"))`)).out.match(/-?\d+/)?.[0] ?? "?";
  console.log(`${name.padEnd(12)} ${units(gnot).padStart(10)} GNOT ${units(wugnot).padStart(10)} wugnot ${units(gns).padStart(10)} GNS`);
}
