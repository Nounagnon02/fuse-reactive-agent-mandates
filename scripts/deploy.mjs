import "dotenv/config";
import fs from "node:fs";
import {
  JsonRpcProvider,
  Wallet,
  NonceManager,
  ContractFactory,
  parseEther,
  parseUnits,
} from "ethers";
import { compile } from "./compile.mjs";
const configs = [
  ["base", 84532, process.env.BASE_RPC, process.env.BASE_PROXY],
  ["unichain", 1301, process.env.UNICHAIN_RPC, process.env.UNICHAIN_PROXY],
  ["lasna", 5318007, process.env.LASNA_RPC],
];
for (const [name, chain, url, proxy] of configs) {
  if (!url) throw Error("RPC manquant : " + name);
  const provider = new JsonRpcProvider(url);
  if (Number((await provider.getNetwork()).chainId) !== chain)
    throw Error("Mauvais réseau : " + name);
  if (name !== "lasna" && !proxy) throw Error("Proxy manquant : " + name);
  if (proxy && (await provider.getCode(proxy)) === "0x")
    throw Error("Proxy sans code : " + name);
}
if (!process.argv.includes("--broadcast")) {
  console.log(
    "Réseaux vérifiés. --broadcast requis pour déployer avec la clé locale de test.",
  );
  process.exit(0);
}
if (!process.env.DEPLOYER_KEY) throw Error("DEPLOYER_KEY absente");
compile();
fs.mkdirSync("data", { recursive: true });
const manifest = {
  created: new Date().toISOString(),
  sdk: "3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8",
  networks: {},
};
const path = "data/deployment-" + Date.now() + ".json";
const persist = () => fs.writeFileSync(path, JSON.stringify(manifest, null, 2));
const signers = configs.map(
  (c) =>
    new NonceManager(
      new Wallet(process.env.DEPLOYER_KEY, new JsonRpcProvider(c[2])),
    ),
);
async function deploy(name, signer, args = [], value = 0n) {
  const a = JSON.parse(fs.readFileSync("artifacts/" + name + ".json"));
  const c = await new ContractFactory(
    a.abi,
    a.evm.bytecode.object,
    signer,
  ).deploy(...args, { value });
  await c.waitForDeployment();
  return c;
}
const coordinator = await deploy(
  "FuseCoordinator",
  signers[2],
  [],
  parseEther("0.1"),
);
manifest.coordinator = await coordinator.getAddress();
manifest.coordinatorTx = coordinator.deploymentTransaction().hash;
persist();
for (let i = 0; i < 2; i++) {
  const [name, chainId, , proxy] = configs[i];
  const token = await deploy("TestToken", signers[i]);
  manifest.networks[name] = {
    chainId,
    proxy,
    token: await token.getAddress(),
    tokenTx: token.deploymentTransaction().hash,
  };
  persist();
  const vault = await deploy(
    "FuseVault",
    signers[i],
    [await signers[i].getAddress(), proxy, manifest.coordinator],
    parseEther("0.005"),
  );
  manifest.networks[name] = {
    chainId,
    proxy,
    token: await token.getAddress(),
    vault: await vault.getAddress(),
    tokenTx: token.deploymentTransaction().hash,
    vaultTx: vault.deploymentTransaction().hash,
  };
  persist();
  const funding = await (
    await token.transfer(await vault.getAddress(), parseUnits("10000", 6))
  ).wait();
  manifest.networks[name].fundingTx = funding.hash;
  persist();
  await (await coordinator.configure(chainId, await vault.getAddress())).wait();
}
await (await coordinator.lock()).wait();
manifest.configured = true;
persist();
console.log("Manifeste enregistré : " + path);
