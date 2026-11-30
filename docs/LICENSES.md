# Licences and provenance

- **FUSE code** (contracts, server, UI, scripts, tests): MIT (`LICENSE`).
- **Reactive SDK** `reactive-lib-omni` (github.com/Reactive-Network/reactive-lib-omni), pinned at commit
  `3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8`: the repository has **no licence file** (GitHub API `license: null`,
  checked 2026-11-27) and its source headers say `SPDX-License-Identifier: UNLICENSED`.
  - FUSE does **not** redistribute these files: `vendor/reactive` is a git submodule pointing to the official public
    repository, the same way Reactive's own demos (`reactive-smart-contract-demos`, GPL-2.0-or-later) consume their library.
  - This is a technical choice, **not a legal clearance**. Whether compiling and deploying against an unlicensed SDK is
    permitted is unconfirmed. A question for the Reactive team is drafted below; it has not been sent on the team's behalf.
- **OpenZeppelin Contracts 5.0.2**: MIT (npm).
- **Models**: `onnx-community/Qwen2.5-1.5B-Instruct` and `-0.5B-Instruct` (ONNX conversions of Qwen2.5, released by
  Qwen under Apache-2.0 per the upstream model cards; the ONNX repositories do not restate a licence in their metadata).
  Weights are downloaded at setup, not redistributed.
- **Logo**: generated for FUSE (see `../FUSE_logo_concept.txt` in the delivery folder); no trademark search done.

## Draft question to Reactive (not sent)

> Hello Reactive team — our buildathon entry (FUSE) compiles against `reactive-lib-omni` at commit 3ade0dc, referenced
> as a git submodule (we do not copy the files into our MIT repository). The repository has no licence file and the
> sources are marked `UNLICENSED`. Could you confirm that using the library this way for a public, open-source
> buildathon submission is permitted, or tell us which licence applies? Thank you.
