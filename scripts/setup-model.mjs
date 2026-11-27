import { loadLocalModel, localModelName } from "../lib/local-model.mjs";
console.log("Chargement du modèle CPU : " + localModelName);
await loadLocalModel();
console.log(
  "Modèle disponible. L’extraction réelle est évaluée par npm run evaluate.",
);
