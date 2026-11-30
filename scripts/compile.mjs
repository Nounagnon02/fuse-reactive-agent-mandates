import fs from "node:fs";
import solc from "solc";
export function compile() {
  const sources = Object.fromEntries(
    fs
      .readdirSync("contracts", { recursive: true })
      .filter((f) => f.endsWith(".sol"))
      .map((f) => [
        "contracts/" + f,
        { content: fs.readFileSync("contracts/" + f, "utf8") },
      ]),
  );
  const resolvedSources = { ...sources };
  const result = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: "Solidity",
        sources,
        settings: {
          optimizer: { enabled: true, runs: 200 },
          evmVersion: "shanghai",
          outputSelection: {
            "*": {
              "*": [
                "abi",
                "evm.bytecode.object",
                "evm.deployedBytecode.object",
                "metadata",
              ],
            },
          },
        },
      }),
      {
        import: (p) => {
          try {
            const contents = fs.readFileSync(
              p.startsWith("reactive/") ? "vendor/" + p : "node_modules/" + p,
              "utf8",
            );
            resolvedSources[p] = { content: contents };
            return { contents };
          } catch {
            return { error: "Missing " + p };
          }
        },
      },
    ),
  );
  const errors = (result.errors || []).filter((e) => e.severity === "error");
  if (errors.length)
    throw Error(errors.map((e) => e.formattedMessage).join("\n"));
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync(
    "artifacts/build-input.json",
    JSON.stringify(
      {
        language: "Solidity",
        sources: resolvedSources,
        settings: {
          optimizer: { enabled: true, runs: 200 },
          evmVersion: "shanghai",
          outputSelection: {
            "*": {
              "*": [
                "abi",
                "evm.bytecode.object",
                "evm.deployedBytecode.object",
                "metadata",
              ],
            },
          },
        },
      },
      null,
      2,
    ),
  );
  for (const file of Object.values(result.contracts))
    for (const [name, artifact] of Object.entries(file))
      fs.writeFileSync(
        "artifacts/" + name + ".json",
        JSON.stringify(artifact, null, 2),
      );
  return result;
}
if (process.argv[1]?.endsWith("compile.mjs")) {
  compile();
  console.log("Contracts compiled");
}
