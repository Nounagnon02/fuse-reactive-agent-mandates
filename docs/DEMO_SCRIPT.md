# Demo video script (< 3 minutes, English, burned-in captions)

Recorded from the real UI (`npm start`), browser capture + ffmpeg captions. Every number shown on screen comes from
the running system. The local-lab cut is labelled "simulated Reactive transport"; the submission cut uses public testnets.

| Time | Screen | Caption |
|---|---|---|
| 0:00–0:15 | Header + mandate cards | "An AI agent pays invoices. FUSE gives it a mandate: allowed payee, 20 FUSD cap, quotas per network, expiry." |
| 0:15–0:35 | Valid invoice → 3 steps → PaymentExecuted | "Invoice → model proposal → deterministic pre-check → signature → vault. Paid." |
| 0:35–0:55 | Over-the-cap invoice (25 FUSD) | "Out of mandate: refused BEFORE signing. No transaction, the agent keeps working." |
| 0:55–1:15 | Injected invoice | "Injected payee and amount are ignored; rules and the local model must agree." |
| 1:15–1:40 | Test scenario: signed violation | "Test scenario: a compromised signer signs an out-of-mandate intent. The vault refuses it and records an incident." |
| 1:40–2:05 | Remote vault: Revocation pending → closed | "Reactive picks up the incident on Lasna and revokes the other vault. Pending state shows the exposure window." |
| 2:05–2:25 | Retry after revocation | "Any further payment is refused before signing — and on-chain." |
| 2:25–2:45 | Journal / explorer links + limits | "Every step has a receipt. Limits: permissions are not legitimacy; revocation is asynchronous." |
