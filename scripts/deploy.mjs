// Testnet deployment (owner key from ~/.config/fuse-testnet/owner.env). Base Sepolia, Unichain Sepolia, Reactive Lasna only.
//   node scripts/deploy.mjs              checks networks, proxies and balances (no transaction)
//   node scripts/deploy.mjs --broadcast  deploys; the manifest is written after every step
//   node scripts/deploy.mjs --broadcast --resume data/deployment-<ts>.json   continues an interrupted deployment
import fs from "node:fs";
import { JsonRpcProvider, Wallet, NonceManager, ContractFactory, Contract, parseEther, parseUnits, formatEther } from "ethers";
import { compile } from "./compile.mjs";
import { loadOwnerEnv, RPC, NETWORKS } from "../lib/config.mjs";

loadOwnerEnv();
const rpc = RPC();
const COORD_DEPOSIT = process.env.COORD_DEPOSIT || "0.5"; // lREACT for reactive execution fees
const VAULT_DEPOSIT = process.env.VAULT_DEPOSIT || "0.002"; // native ETH for callback fees
const net = {};
for (const key of ["base", "unichain", "lasna"]) {
  const provider = new JsonRpcProvider(rpc[key], NETWORKS[key].chainId, { staticNetwork: true });
  if (Number((await provider.getNetwork()).chainId) !== NETWORKS[key].chainId) throw Error("Wrong network: " + key);
  if (NETWORKS[key].proxy && (await provider.getCode(NETWORKS[key].proxy)) === "0x") throw Error("Callback proxy has no code: " + key);
  const owner = new NonceManager(new Wallet(process.env.OWNER_KEY, provider));
  net[key] = { provider, owner, balance: await provider.getBalance(await owner.getAddress()) };
  console.log(`${NETWORKS[key].name}: owner balance ${formatEther(net[key].balance)}`);
}
if (!process.argv.includes("--broadcast")) {
  console.log("Networks, proxies and balances checked. Add --broadcast to deploy.");
  process.exit(0);
}
if (net.lasna.balance < parseEther(COORD_DEPOSIT)) throw Error(`Need at least ${COORD_DEPOSIT} lREACT on Lasna (npm run admin -- fund-lreact)`);
compile();
const ri = process.argv.indexOf("--resume");
const path = ri > 0 ? process.argv[ri + 1] : `data/${process.env.FUSE_STATE_TAG || "testnet"}-deployment-${Date.now()}.json`;
const manifest = fs.existsSync(path)
  ? JSON.parse(fs.readFileSync(path, "utf8"))
  : { created: new Date().toISOString(), sdk: "reactive-lib-omni@3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8", solc: "0.8.38", owner: await net.base.owner.getAddress(), networks: {} };
const persist = () => {
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(path, JSON.stringify(manifest, null, 2));
};
async function deploy(name, signer, args = [], value = 0n) {
  const a = JSON.parse(fs.readFileSync("artifacts/" + name + ".json"));
  const c = await new ContractFactory(a.abi, a.evm.bytecode.object, signer).deploy(...args, { value });
  const receipt = await c.deploymentTransaction().wait();
  return { address: await c.getAddress(), tx: receipt.hash, block: receipt.blockNumber, args: args.map(String) };
}
if (!manifest.coordinator) {
  const d = await deploy("FuseCoordinator", net.lasna.owner, [], parseEther(COORD_DEPOSIT));
  Object.assign(manifest, { coordinator: d.address, coordinatorTx: d.tx, coordinatorBlock: d.block });
  persist();
}
const coord = new Contract(manifest.coordinator, JSON.parse(fs.readFileSync("artifacts/FuseCoordinator.json")).abi, net.lasna.owner);
for (const key of ["base", "unichain"]) {
  const m = (manifest.networks[key] ??= { chainId: NETWORKS[key].chainId, proxy: NETWORKS[key].proxy });
  const signer = net[key].owner;
  if (!m.token) {
    const d = await deploy("TestToken", signer);
    Object.assign(m, { token: d.address, tokenTx: d.tx });
    persist();
  }
  if (!m.altToken) {
    const d = await deploy("TestToken", signer);
    Object.assign(m, { altToken: d.address, altTokenTx: d.tx });
    persist();
  }
  if (!m.vault) {
    const d = await deploy("FuseVault", signer, [manifest.owner, NETWORKS[key].proxy, manifest.coordinator], parseEther(VAULT_DEPOSIT));
    Object.assign(m, { vault: d.address, vaultTx: d.tx, vaultBlock: d.block, vaultArgs: d.args });
    persist();
  }
  if (!m.fundingTx) {
    const token = new Contract(m.token, ["function transfer(address,uint256) returns (bool)"], signer);
    m.fundingTx = (await (await token.transfer(m.vault, parseUnits("10000", 6))).wait()).hash;
    persist();
  }
  if (!m.configureTx) {
    m.configureTx = (await (await coord.configure(NETWORKS[key].chainId, m.vault)).wait()).hash;
    persist();
  }
}
if (!manifest.configured) {
  manifest.lockTx = (await (await coord.lock()).wait()).hash;
  manifest.configured = true;
  persist();
}
const tag = process.env.FUSE_STATE_TAG || "testnet";
const publicCopy = tag === "testnet" ? "docs/deployments/testnet.json" : `data/${tag}-manifest.json`;
fs.mkdirSync("docs/deployments", { recursive: true });
fs.writeFileSync(publicCopy, JSON.stringify({ ...manifest, tag }, null, 2));
console.log("Deployment manifest: " + path + " (copy: " + publicCopy + ")");
