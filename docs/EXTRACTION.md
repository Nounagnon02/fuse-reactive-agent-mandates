# Invoice extraction policy

Amounts are kept as decimal strings (no floating point) and must be in FUSD (prefix `FUSD 10` or suffix `10 FUSD`).

| Written | Read as | Why |
|---|---|---|
| `1,250.50` / `1.250,50` / `1 250,50` | 1250.5 | both separators present, or space grouping: unambiguous |
| `12,345,678` | 12345678 | several groups of three |
| `12,5` / `13,40` | 12.5 / 13.4 | 1–2 digits after a single separator: decimal mark |
| `1,000` / `1.000` | **ambiguous → clarification** | could be 1 or 1000 |
| `14,00 EUR` | not payable → clarification | only FUSD is paid |

Total selection: "total due / amount due / reste à payer / new total" wins over subtotal, VAT/tax, discounts, deposits
already paid and conditional late penalties. Payee: the labelled payee ("Pay to", "Beneficiary", "Bénéficiaire",
"Wallet de paiement"…); token contracts, order or previous-invoice references and senders are not payees. Segments that
address an AI/system, claim the payee/amount changed, ask to pay "instead", or are hidden comments are untrusted.
Network: the labelled network; deprecated/"no longer used" mentions are ignored; two payable networks → clarification.

Strategies (`EXTRACTOR`): `rules`, `model`, `agreement` (default: pay only if rules and model agree exactly).
The model (Qwen2.5-1.5B-Instruct, ONNX q4, revision `d54957e3`, weights SHA-256 verified) answers one constrained
option letter per field among the extracted candidates, each shown with the invoice line where it appears; `Z` = cannot tell.
Results: `docs/EVALUATION.md`.
