# BLACKOUT — public testnet evidence

Generated 2026-12-05T03:18:06.710Z by `npm run blackout:evidence` from the public manifest, the public campaign reports and public RPC reads. Every hash below is a transaction on a public test network (Unichain Sepolia, Reactive Lasna, Base Sepolia). Test tokens only. Local rehearsal results are reported separately in [COMPLETION.md](COMPLETION.md) and are not repeated here.

Demo video: [YouTube](https://youtu.be/CA-m6bz2P9o) · file [media/blackout-public-demo-narrated.mp4](media/blackout-public-demo-narrated.mp4) (2 min 38 s with text-to-speech voice-over; silent 2 min 18 s cut: [media/blackout-public-demo.mp4](media/blackout-public-demo.mp4)). It shows explanatory cards, explorer screenshots of the loop below, and a captioned time-lapse of the public renewal-stopped scenario captured from the read-only dashboard.

## Deployment

Deployed 2026-12-04T20:49:43.802Z from branch `feature/blackout` (Reactive SDK `reactive-lib-omni@3ade0dc`). Owner test account: [`0x274c9605409A52a474CD29D5c608E067208B559b`](https://sepolia.basescan.org/address/0x274c9605409A52a474CD29D5c608E067208B559b).

Parameters: Cron100 (one tick every ≈108 s measured on Lasna), TTL 420 s counted from the source timestamp, recovery K = 3 distinct observations at least 90 s apart, future skew ≤ 30 s.

| Network | Contract | Address | Creation tx | Sourcify |
|---|---|---|---|---|
| Reactive Lasna | BlackoutCoordinator | [`0xC49418A7A3eCDddc73EBd72c34899f0EcDDf0076`](https://lasna.reactscan.net/address/0xC49418A7A3eCDddc73EBd72c34899f0EcDDf0076) | [0xbb62871e…95f34a](https://lasna.reactscan.net/tx/0xbb62871ee3ef87cc04b536f6394c17963449effd2408586130afac924095f34a) | [exact_match](https://repo.sourcify.dev/5318007/0xC49418A7A3eCDddc73EBd72c34899f0EcDDf0076) |
| Unichain Sepolia | DemoDependency | [`0xC49418A7A3eCDddc73EBd72c34899f0EcDDf0076`](https://sepolia.uniscan.xyz/address/0xC49418A7A3eCDddc73EBd72c34899f0EcDDf0076) | [0xd25fc015…3ab1e7](https://sepolia.uniscan.xyz/tx/0xd25fc015b5c0031c976dcd632349d3b861d4bb1487c235124f7f59881d3ab1e7) | [exact_match](https://repo.sourcify.dev/1301/0xC49418A7A3eCDddc73EBd72c34899f0EcDDf0076) |
| Unichain Sepolia | ObservationSource | [`0x402944B795C93ef90E2b351C21DED0B34977D9Fd`](https://sepolia.uniscan.xyz/address/0x402944B795C93ef90E2b351C21DED0B34977D9Fd) | [0xe319093b…30f672](https://sepolia.uniscan.xyz/tx/0xe319093bc9d1effc9308a50b134195303559935d68d5c6d877c5e021af30f672) | [exact_match](https://repo.sourcify.dev/1301/0x402944B795C93ef90E2b351C21DED0B34977D9Fd) |
| Base Sepolia | BlackoutToken | [`0x402944B795C93ef90E2b351C21DED0B34977D9Fd`](https://sepolia.basescan.org/address/0x402944B795C93ef90E2b351C21DED0B34977D9Fd) | [0x5d1542cf…98e694](https://sepolia.basescan.org/tx/0x5d1542cf6bc36c809083f7811bf21b1182745caea01ffdce7a1cfd3dd498e694) | [exact_match](https://repo.sourcify.dev/84532/0x402944B795C93ef90E2b351C21DED0B34977D9Fd) |
| Base Sepolia | BlackoutToken | [`0x08678474956DA761A330c0e70347828B53166e5c`](https://sepolia.basescan.org/address/0x08678474956DA761A330c0e70347828B53166e5c) | [0xa344fca5…844b1f](https://sepolia.basescan.org/tx/0xa344fca52c4611589e871260e9b359674a1dc51ab365e235dc6b68ea26844b1f) | [exact_match](https://repo.sourcify.dev/84532/0x08678474956DA761A330c0e70347828B53166e5c) |
| Base Sepolia | LeaseRegistry | [`0x91d38b17FD8F92149c222361935CE7390022DE15`](https://sepolia.basescan.org/address/0x91d38b17FD8F92149c222361935CE7390022DE15) | [0x00e828da…339373](https://sepolia.basescan.org/tx/0x00e828dab7baf4d4ab2a297fd513dedd94ef527bd440f2da4139d77e27339373) | [exact_match](https://repo.sourcify.dev/84532/0x91d38b17FD8F92149c222361935CE7390022DE15) |
| Base Sepolia | FreshnessGate | [`0x219840471A709F4A506E4Dc2c75616c715AD09f1`](https://sepolia.basescan.org/address/0x219840471A709F4A506E4Dc2c75616c715AD09f1) | [0x519653aa…498120](https://sepolia.basescan.org/tx/0x519653aa9f8bc1cd6d7098fecb46b0287db303a403c61ef9957fd0b16e498120) | [exact_match](https://repo.sourcify.dev/84532/0x219840471A709F4A506E4Dc2c75616c715AD09f1) |
| Base Sepolia | NaiveGate | [`0xf35Ed59B5F5a8F77f1fAa9b2b973579f3BbCA797`](https://sepolia.basescan.org/address/0xf35Ed59B5F5a8F77f1fAa9b2b973579f3BbCA797) | [0x04c34a80…790dce](https://sepolia.basescan.org/tx/0x04c34a8000f25a8d1b063a2d1b93fb6d4632ea94800e40893ab2aaf74b790dce) | [exact_match](https://repo.sourcify.dev/84532/0xf35Ed59B5F5a8F77f1fAa9b2b973579f3BbCA797) |
| Base Sepolia | LendingPool | [`0xcCFd94F1Cd1E2Bbe7717Fc6533D42FA8BE5e457F`](https://sepolia.basescan.org/address/0xcCFd94F1Cd1E2Bbe7717Fc6533D42FA8BE5e457F) | [0x8689135c…244758](https://sepolia.basescan.org/tx/0x8689135cbe4197a036bff0fc89414d941f2a3900785035b8eb045440cc244758) | [exact_match](https://repo.sourcify.dev/84532/0xcCFd94F1Cd1E2Bbe7717Fc6533D42FA8BE5e457F) |
| Base Sepolia | LendingPool | [`0xe6A603b77dB695B2E1fCc7787De21C5Ae3cC404b`](https://sepolia.basescan.org/address/0xe6A603b77dB695B2E1fCc7787De21C5Ae3cC404b) | [0xd6746457…719dee](https://sepolia.basescan.org/tx/0xd674645782c136a482ee624bb5249f6f6af87f4c4c9f7018cae9c0ee9c719dee) | [exact_match](https://repo.sourcify.dev/84532/0xe6A603b77dB695B2E1fCc7787De21C5Ae3cC404b) |
| Base Sepolia | LendingPool | [`0xE55aCc40822479D01F0044AaD99b9255ED33C144`](https://sepolia.basescan.org/address/0xE55aCc40822479D01F0044AaD99b9255ED33C144) | [0x340ec131…6cdfba](https://sepolia.basescan.org/tx/0x340ec1310cd7bbcf98005b531398ba0fc78087e774b57369d7dfa92dbd6cdfba) | [exact_match](https://repo.sourcify.dev/84532/0xE55aCc40822479D01F0044AaD99b9255ED33C144) |

Coordinator configuration on Lasna: [0x448554ac…3eff61](https://lasna.reactscan.net/tx/0x448554ac33490d1fc7d36fd7671051d5512a41737222ec989a0faf94ee3eff61). App registration on Base: [0x9aeeb100…c39c11](https://sepolia.basescan.org/tx/0x9aeeb10006d848f833a6d41264a6200417b9cccaed6c51d47a69755510c39c11). The same address appears on two networks because the owner account had equal nonces there; they are distinct contracts.

## One complete loop: Reactive → callback → origin event → Reactive → callback

| # | Network | What happens | Transaction | Block time (UTC) |
|---|---|---|---|---|
| 1 | Reactive Lasna | Cron tick → `react()` → `ProbeRequested` and a callback request | [0xa03072da…308f8c](https://lasna.reactscan.net/tx/0xa03072da2d65144af0748e92040340aa094653554fcea081d4065c76bc308f8c) | 2026-12-04T21:35:23Z |
| 2 | Unichain Sepolia | **Callback** `observe()` through the Reactive callback proxy (`to` = `0x775c9B990ADe401060B78D0e98684eEf8d2466C1`) → `Observation` seq 25 | [0x75e074ae…a165a5](https://sepolia.uniscan.xyz/tx/0x75e074aedfc5191fd5f5d45f44d399cd1d8751670e8e3e983b11903102a165a5) | 2026-12-04T21:35:26Z |
| 3 | Reactive Lasna | `react()` on that `Observation` log → `RenewalRequested` and a callback request | [0x29b5fc33…bf04bf](https://lasna.reactscan.net/tx/0x29b5fc33c573827c9a2614a8c66d426ffb59dcb4909a4de57d92e26bd1bf04bf) | 2026-12-04T21:35:25Z |
| 4 | Base Sepolia | **Callback** `renew()` through the Reactive callback proxy (`to` = `0x476F44b11F5C942c58f4c8E3d0300E5710743585`) → `LeaseRenewed` seq 25 | [0x81f6b7ee…cfa07f](https://sepolia.basescan.org/tx/0x81f6b7ee3f078a901e1375470e0b9961db34fec7ad9952c04ffec01a3bcfa07f) | 2026-12-04T21:35:27Z |

Official callback proxies (dev.reactive.network): Unichain Sepolia `0x775c9B990ADe401060B78D0e98684eEf8d2466C1`, Base Sepolia `0x476F44b11F5C942c58f4c8E3d0300E5710743585`. The destination contracts accept a callback only from that proxy and only when its injected first argument is the BLACKOUT coordinator.

## Renewal campaign

Report: [observe-2026-12-04T21-26-30-112Z.json](reports/public/observe-2026-12-04T21-26-30-112Z.json), 2026-12-04T21:26:30.112Z → 2026-12-04T22:42:43.266Z. **30 renewals confirmed on Base** (`LeaseRenewed` events counted on chain); observations without a Base renewal: 21, 22, 23, 24, 28, 31, 32, 35, 38, 39, 43, 50.

Latency from the Unichain observation block to the Base renewal block (block timestamps of different chains: clocks differ by ±1–2 s, which is why a leg can read negative):

| n | median | p95 | max | median Unichain → Lasna | median Lasna → Base |
|---|---|---|---|---|---|
| 30 | 1 s | 4 s | 4 s | -1 s | 2 s |

Coordinator balance on Lasna: 1.95442 → 0.605884 lREACT (1.3485 lREACT during the campaign, ≈ 0.0450 lREACT per renewal including Cron ticks). Callback deposits: Unichain source 0.000496714421 → 0.0004898147051 ETH; Base registry 0.000484351235 → 0.0004516688864 ETH.

Observations without a renewal, as decided on Base: 1 × recovery step 1/3; 10 × refused: no new source data; 1 × recovery step 2/3. "No new source data" means the probe was alive but the demo feed had not published since the previous observation (some feeder transactions timed out on our network); the registry correctly refuses to renew on unchanged data.

<details><summary>All observations</summary>

| seq | Unichain observation | Lasna react | Base renewal | latency or verdict |
|---|---|---|---|---|
| 21 | [0xb3eb1199…35e764](https://sepolia.uniscan.xyz/tx/0xb3eb11999e48d7b65336b93f18ffec4ed323f42ebd08432a34cb263c5935e764) | [0xf0e55087…9b4733](https://lasna.reactscan.net/tx/0xf0e55087a699fa0eabb4faf13762f0a985eaa458925d01aaac1287e0df9b4733) | — | recovery step 1/3 |
| 22 | [0xcf9c9ba6…787726](https://sepolia.uniscan.xyz/tx/0xcf9c9ba699830f7f5f89b1cb6041f3459006b36f36763150f715038b5a787726) | [0x8fe94e2a…8b350d](https://lasna.reactscan.net/tx/0x8fe94e2a9fa8401b5ffd2ebe96526093abd3424bc92f54b9963b19aace8b350d) | — | refused: no new source data |
| 23 | [0xb7410ce1…dbb690](https://sepolia.uniscan.xyz/tx/0xb7410ce17f141fb206ce1161426dddad2f640b5e4128cc34919160174ddbb690) | [0x7f47f52e…8222b3](https://lasna.reactscan.net/tx/0x7f47f52e57ee4669702848c0587feedef5c90152f899e2db0b8eee744a8222b3) | — | recovery step 2/3 |
| 24 | [0x7a76caa2…6ca741](https://sepolia.uniscan.xyz/tx/0x7a76caa240cc848154e70231204d1838436ae062549a9ee11524a333236ca741) | [0x4c0b8a06…8fa912](https://lasna.reactscan.net/tx/0x4c0b8a0699e1d6d74e40c1e1a9eeb2e8086b15b0e16e05f8e57ad81f2a8fa912) | — | refused: no new source data |
| 25 | [0x75e074ae…a165a5](https://sepolia.uniscan.xyz/tx/0x75e074aedfc5191fd5f5d45f44d399cd1d8751670e8e3e983b11903102a165a5) | [0x29b5fc33…bf04bf](https://lasna.reactscan.net/tx/0x29b5fc33c573827c9a2614a8c66d426ffb59dcb4909a4de57d92e26bd1bf04bf) | [0x81f6b7ee…cfa07f](https://sepolia.basescan.org/tx/0x81f6b7ee3f078a901e1375470e0b9961db34fec7ad9952c04ffec01a3bcfa07f) | 1 s |
| 26 | [0xe4c4ecc0…da9a27](https://sepolia.uniscan.xyz/tx/0xe4c4ecc00def6eda8e416259e3ee7e8fd4bc69d21748ba5c81aaecfe60da9a27) | [0x7a5f4835…d15de6](https://lasna.reactscan.net/tx/0x7a5f4835dbffc115a8b980a43d5a69449dc2168085eab8bc118160e8e2d15de6) | [0xbc8501da…70ed3f](https://sepolia.basescan.org/tx/0xbc8501dab40ffa090c6cdde761eebb93673cbf39b87fc80e9a48b1881070ed3f) | 1 s |
| 27 | [0x14eeeb9b…bf44dc](https://sepolia.uniscan.xyz/tx/0x14eeeb9b60ccb1e0b3849c86ac397ce20bfb5014c12ffdec687c647f0dbf44dc) | [0xd19f4681…347aa1](https://lasna.reactscan.net/tx/0xd19f46814166e660eece3cdff70ece86d92e6456b9f1a97a91d2b4b5c9347aa1) | [0x007422c4…904a57](https://sepolia.basescan.org/tx/0x007422c4a8d453eca9047daa15a7560bd635e72347522f7063402cc068904a57) | 1 s |
| 28 | [0x49ebab13…25284f](https://sepolia.uniscan.xyz/tx/0x49ebab139845e2c6e3a31f08c43e3e15973a95820b5ae27c235cbe38db25284f) | [0xf64dda86…fdcc5f](https://lasna.reactscan.net/tx/0xf64dda861144507441f02467e00e030f5b92c50f686b38280191e81bfcfdcc5f) | — | refused: no new source data |
| 29 | [0x081d36b5…138327](https://sepolia.uniscan.xyz/tx/0x081d36b53d36a4aa5bfd13b0f67f04d1239949c6bbf8eb855aee025df9138327) | [0xbddd6f70…a52333](https://lasna.reactscan.net/tx/0xbddd6f707e075a0e5f9b6a15d7d4dd286d283832c13932389fe50900d6a52333) | [0x2b207533…bbad36](https://sepolia.basescan.org/tx/0x2b2075331d1de6c0663ae1b69eed8d371a1e4a90eafaf4826b39aaf443bbad36) | 1 s |
| 30 | [0xb547bcc8…d6a7d8](https://sepolia.uniscan.xyz/tx/0xb547bcc8433d87ac1fdc818b0307bdb81489079f1e7398ba979cca0b4fd6a7d8) | [0x5e8ba8eb…95c82d](https://lasna.reactscan.net/tx/0x5e8ba8eb2313fb59533cb1142fc54d32dd1cba01cb8ca606cf2fa68e6995c82d) | [0x19bfce6e…1512e5](https://sepolia.basescan.org/tx/0x19bfce6e655164defae53cf465e34864136530ad76386f784ce3d78bc71512e5) | 4 s |
| 31 | [0x247c2aaa…a1a4b2](https://sepolia.uniscan.xyz/tx/0x247c2aaa8f17a69e5d053b8cd20d2c3166f54d6fbd24b77e3ee7e3a4d9a1a4b2) | [0xd7ac2d51…520d93](https://lasna.reactscan.net/tx/0xd7ac2d51e72abf686079204a2a31b872af9fe7ef5d5da854215442866b520d93) | — | refused: no new source data |
| 32 | [0xc7fb540c…2f8549](https://sepolia.uniscan.xyz/tx/0xc7fb540c7d39f0955f2799927e0aeb8cdc9075b134161a656a47931b682f8549) | [0x545e547a…9f2e2a](https://lasna.reactscan.net/tx/0x545e547a22e9bfe44da88fcb501d7416fab24a1270230e8361a28437769f2e2a) | — | refused: no new source data |
| 33 | [0xda4d83c7…532e46](https://sepolia.uniscan.xyz/tx/0xda4d83c762df40e43b0354ba735cdb2ff0392a3ef00e726033d7304e6c532e46) | [0x9989e3a0…8de7cf](https://lasna.reactscan.net/tx/0x9989e3a063879eb233d1d1b4d1f628474bcb5141974cb78b0ecc87ded58de7cf) | [0xa3516348…9bd941](https://sepolia.basescan.org/tx/0xa35163481bc3a09e410326a962429b7d524e229c5dd30a53289397c6059bd941) | 1 s |
| 34 | [0xe5f1db07…302017](https://sepolia.uniscan.xyz/tx/0xe5f1db0707422a0d3c87638e2e8105a750edbf61532b544f4822dc93dc302017) | [0x69e6c762…fd80ef](https://lasna.reactscan.net/tx/0x69e6c762254d779874fd4796d5287fe8c112704c3508e45902fef1706ffd80ef) | [0x97e902ef…3e04e5](https://sepolia.basescan.org/tx/0x97e902ef957a24849e0f23d0eefeb1ceecd71760db6a8b8146cee3288e3e04e5) | 1 s |
| 35 | [0x923d0fe2…c68ecc](https://sepolia.uniscan.xyz/tx/0x923d0fe205f102509372c3c9e8cdfd22dd2a2a54a3246a8ba373805f6ac68ecc) | [0x4e7b8ddc…b56815](https://lasna.reactscan.net/tx/0x4e7b8ddc42afe6c22f8cfccbd99ce330f536b977be0c09af4574509a1db56815) | — | refused: no new source data |
| 36 | [0x117070df…5f0358](https://sepolia.uniscan.xyz/tx/0x117070dfd612537a69efd54eb00b8727d6302437f0f499d1c63a165e4e5f0358) | [0x9a989020…460fc8](https://lasna.reactscan.net/tx/0x9a989020f21c21f4d5c6e00ea6902e5231feba02732bf8575387f4c372460fc8) | [0xaf95b8fc…8963e0](https://sepolia.basescan.org/tx/0xaf95b8fcc65369b9a2e88e7b62bfed052db96821c1866f590fab5c01eb8963e0) | 1 s |
| 37 | [0x0194496f…427c13](https://sepolia.uniscan.xyz/tx/0x0194496f86536e5a890d130da421db9351768c967fb86d6d1500793aac427c13) | [0x71caf9c7…4ad4a0](https://lasna.reactscan.net/tx/0x71caf9c76a5c51caf395fa5e50d9e4a1d2ba6850dbe7d5f3974e3bcd314ad4a0) | [0xe8c212f8…b9e8b3](https://sepolia.basescan.org/tx/0xe8c212f8ee6a9c6aeebc0fd5a4a2e0e83a6aa9fc8681b3d730ae90e654b9e8b3) | 1 s |
| 38 | [0xaf9d6306…684b0c](https://sepolia.uniscan.xyz/tx/0xaf9d630634a6e12b109f8eff59edce00592a670f1c426cb03e40ff196f684b0c) | [0x46111772…e0bbbe](https://lasna.reactscan.net/tx/0x4611177270e902989b334b5ed557c939d5258df44a011ff9c31d741672e0bbbe) | — | refused: no new source data |
| 39 | [0x9b95be54…9e6dc8](https://sepolia.uniscan.xyz/tx/0x9b95be54b592da822051e8593f9496b6834b23e303a523d60bacf977db9e6dc8) | [0x556015cc…c728e2](https://lasna.reactscan.net/tx/0x556015cc379bc7a06f5cbde90b62be732583eaedc36c3788427f34e7e7c728e2) | — | refused: no new source data |
| 40 | [0x0b282762…e7a165](https://sepolia.uniscan.xyz/tx/0x0b282762684e7fed790c8d6fea41a36bc4db7412dffb41f69125b7e144e7a165) | [0x649a0059…778774](https://lasna.reactscan.net/tx/0x649a00594dc35042aac78e747b13806d5fed7f8d1352c4d8e8e78db421778774) | [0x763be947…3fec47](https://sepolia.basescan.org/tx/0x763be9479ad9bb08b8d23a5565f37b2c7b2c10a71853195be85eabad0d3fec47) | 4 s |
| 41 | [0x1dda3a3b…779efe](https://sepolia.uniscan.xyz/tx/0x1dda3a3b25b640e7f2f76f4c106c4b72872ddac8fa189da9ee6af24f43779efe) | [0xda73f780…74be30](https://lasna.reactscan.net/tx/0xda73f78085c97d398a6a88e2059b4b1c0b848d4ce7d9fe11ec9704c75a74be30) | [0xd95e75a7…e7bf21](https://sepolia.basescan.org/tx/0xd95e75a7523d29ac12825b76f3311d117f33ec89d6ef3ad04a7ea2bfffe7bf21) | 2 s |
| 42 | [0x65299a21…44df11](https://sepolia.uniscan.xyz/tx/0x65299a21eea3c49c9232851b39011d2c512fac9cc90c2f1d23db21f74444df11) | [0x72c3cbbb…fe8916](https://lasna.reactscan.net/tx/0x72c3cbbb9c891c180af62088cacd7bc6f79d92a304b45dc447a1954f02fe8916) | [0x0a9f149c…11d053](https://sepolia.basescan.org/tx/0x0a9f149c5c09c7839edf46b02c84bd5e01f99a9f2e36f61bdaf93f8a5f11d053) | 1 s |
| 43 | [0x06e64558…c07fec](https://sepolia.uniscan.xyz/tx/0x06e64558be394230fe3d9cb86e60cab290dc818afb7bfd4f300568fc86c07fec) | [0x98cfeb2e…8b6b53](https://lasna.reactscan.net/tx/0x98cfeb2e96ef8532254a7f8ec33978c4381d33e00c78004016ad5b0f928b6b53) | — | refused: no new source data |
| 44 | [0x0253c0d8…dd1595](https://sepolia.uniscan.xyz/tx/0x0253c0d8c809231e51e813b9e0a08cce89de0ce0c68d064ad9c9453338dd1595) | [0x45ae4d7c…496755](https://lasna.reactscan.net/tx/0x45ae4d7c30644cdab0e6da9d15adc068a8a80a9769ee92ee9974477cf6496755) | [0xa78d3d2a…0d1409](https://sepolia.basescan.org/tx/0xa78d3d2abac1115014882f31214897119c0dba284e13f96a3ff5437a720d1409) | 1 s |
| 45 | [0x97db3e05…136f04](https://sepolia.uniscan.xyz/tx/0x97db3e0510e6824e58eeced3265253f482fa98aa36d5b5152df0fd2795136f04) | [0xbe290028…0ac67c](https://lasna.reactscan.net/tx/0xbe29002823b91021feabb54a5a98eac57fc9be6bf69204f62061213bb50ac67c) | [0xc8ab8bc4…cc87f1](https://sepolia.basescan.org/tx/0xc8ab8bc44eb5ab46b766cc807fe20f631e7d889ef7efde01a09f260e27cc87f1) | 1 s |
| 46 | [0xe24765ae…5a4bd4](https://sepolia.uniscan.xyz/tx/0xe24765ae81099e361825aa28f1da3a5200d708cd5c35ba916ac25a24b55a4bd4) | [0x59eed2ae…4e5fca](https://lasna.reactscan.net/tx/0x59eed2ae0a2ba583e3150ea8edea06bcb90ea74fb0b4277fd6225c96c84e5fca) | [0xc434f6c9…4248fe](https://sepolia.basescan.org/tx/0xc434f6c909132ebcb2475e1c1ae0d17e40390c1a1fc9951dcf767e28df4248fe) | 1 s |
| 47 | [0xa75aca17…f3d8fe](https://sepolia.uniscan.xyz/tx/0xa75aca17fd7783934b141f82658f015545590c886e5e001cb5ace3efa3f3d8fe) | [0x2e7250ad…a1b16e](https://lasna.reactscan.net/tx/0x2e7250adffaeca065865e2f039766cd8533b739cff00e9c46323142589a1b16e) | [0xbb966ede…3f3103](https://sepolia.basescan.org/tx/0xbb966edea2623934c8cac4d4037ccc6c8ddfa7746da538c2478962f4303f3103) | 1 s |
| 48 | [0x715fb013…29878b](https://sepolia.uniscan.xyz/tx/0x715fb013dec2dea87ce3f9dc76a7738a74f826cd562c66bb898281350329878b) | [0x2c05f92b…f32773](https://lasna.reactscan.net/tx/0x2c05f92b4ec5065267b36e4137697be3a98b13684aa9f44b993c2823d7f32773) | [0x41daac74…6e946b](https://sepolia.basescan.org/tx/0x41daac74ebe76a72aca6b950f7a24196559b8a9d75fc22e99b750b85696e946b) | 2 s |
| 49 | [0xb4bea913…817c9e](https://sepolia.uniscan.xyz/tx/0xb4bea9138595263d043ec0866db694e70c605f23aa17a98fa5fd4edbd2817c9e) | [0x43cdaf13…652231](https://lasna.reactscan.net/tx/0x43cdaf13215a1d98967f75107a19c535fdde629a8d3cad6c7667300d86652231) | [0xcb49c1c4…3a040b](https://sepolia.basescan.org/tx/0xcb49c1c450c23e6ade6d9b2297c8890ae93928a397f3995c33d15d0fd43a040b) | 1 s |
| 50 | [0x740a9f9f…0f6d17](https://sepolia.uniscan.xyz/tx/0x740a9f9f6e4f33757a94989b57e0512f14440efe12adc8bc53c3f3bedd0f6d17) | [0x2fd7294d…23fac8](https://lasna.reactscan.net/tx/0x2fd7294d204f5c9272a654a7334404534c8f8f8ce25d76ba79055f071023fac8) | — | refused: no new source data |
| 51 | [0x72d578a3…ec56b8](https://sepolia.uniscan.xyz/tx/0x72d578a3640cfdeb9a1e7b96b821fbfe7487df0f381df84ab60e213c9aec56b8) | [0x1eb38732…838b06](https://lasna.reactscan.net/tx/0x1eb38732e271948dc311869d10e21644d719cdcfe6a4535be20206c2bd838b06) | [0xb18177fd…b334e7](https://sepolia.basescan.org/tx/0xb18177fdcb2bdf6cee6d9e6c64adf1ee41a14e7a4dec4b7608b07da3a6b334e7) | 1 s |
| 52 | [0xf8d8524e…138de7](https://sepolia.uniscan.xyz/tx/0xf8d8524ed0ec1a56ce1dd628b91d1a9ccc5b8b55fe2d65668f451f4d08138de7) | [0xa8aa1adc…c24ea7](https://lasna.reactscan.net/tx/0xa8aa1adc8f39f0f4c0117540efa502d05f998da762b6a53cff986fbc6bc24ea7) | [0xd39380c2…2d6de0](https://sepolia.basescan.org/tx/0xd39380c2a26b8e429ccd2f472057e84ab904e7c5b5159789447776d8dd2d6de0) | 1 s |
| 53 | [0xa57d684a…22fa0c](https://sepolia.uniscan.xyz/tx/0xa57d684aa122e03202a849c40442e812e2cb4161ea0b6e7b2e80f1515022fa0c) | [0x05052283…ba91c2](https://lasna.reactscan.net/tx/0x0505228369feb79f318a20c22b6283542548ba5b8594b39646b546003fba91c2) | [0x731e5125…446ccc](https://sepolia.basescan.org/tx/0x731e5125d370baa69ab110a1f309316f619d7213a51d7eaaf588b6cc3b446ccc) | 1 s |
| 54 | [0x3c9c1581…4fde1c](https://sepolia.uniscan.xyz/tx/0x3c9c1581ca6ac0745472ed7a97c56f12740b385c5b1d76353cf2008c494fde1c) | [0xb4a64dfd…b8fd00](https://lasna.reactscan.net/tx/0xb4a64dfdbfb576fa103b44544bdc0cf92a1193ade59f13fdfa738d355eb8fd00) | [0x50eed541…a07064](https://sepolia.basescan.org/tx/0x50eed5416a983aaaf7af30a5bbbc4bbdd61840917cacc3c08b325658e1a07064) | 1 s |
| 55 | [0x22da9618…a762b5](https://sepolia.uniscan.xyz/tx/0x22da9618b6bbf3b7c06f2884fd8ef3f605afa25bf883d4d6ae3e09cec6a762b5) | [0x6e1817d1…26e003](https://lasna.reactscan.net/tx/0x6e1817d1776f3dda6c034ff19ff9ebca4598a9f06db147ef9ccb5d8e2026e003) | [0xafdd43f4…60da8a](https://sepolia.basescan.org/tx/0xafdd43f47510b114d5ba8479884924d23b4a8ad0fb22e3801f05ea0b6560da8a) | 0 s |
| 56 | [0x242f8272…afbd5c](https://sepolia.uniscan.xyz/tx/0x242f8272f97d938d50d1376f302dc62c877c7d28b45f9da8235a148533afbd5c) | [0x76dd144b…7261d2](https://lasna.reactscan.net/tx/0x76dd144b680bf11f035bc2eaf1136dd574fbbf34332be3cf0c5b613a207261d2) | [0x9824b262…7c4df0](https://sepolia.basescan.org/tx/0x9824b262b752bb43aaf6e09ae69ba1e681765318c5f1b900358d1e0f4d7c4df0) | 2 s |
| 57 | [0x48a065e9…7d6e35](https://sepolia.uniscan.xyz/tx/0x48a065e902f905e1b9556a4fe15dc681229755c33c200db89c576bb0e67d6e35) | [0x4dc57cab…03438e](https://lasna.reactscan.net/tx/0x4dc57cab58b82ac40938bfbe7ee140c6cba464337f9185f26994143f1a03438e) | [0x4b9b0652…10f256](https://sepolia.basescan.org/tx/0x4b9b0652e604d09a7466b25ee91ddb3dd5f20bc1771bc389c10d450e1d10f256) | 1 s |
| 58 | [0x8624e236…ab558b](https://sepolia.uniscan.xyz/tx/0x8624e2363b851b614b50ef2c2eaca2f867aa4afcee01b16b70d50d7b57ab558b) | [0xea6eee08…2d53d3](https://lasna.reactscan.net/tx/0xea6eee08c6dcf3aff077b739241d960397a309c7d9f6a47331cb7613b52d53d3) | [0x1f960d2a…59facf](https://sepolia.basescan.org/tx/0x1f960d2acd4c9ec52f4285c9833b65ca23a24c0b5a69c73040df25cbef59facf) | 1 s |
| 59 | [0xe060c770…05ed61](https://sepolia.uniscan.xyz/tx/0xe060c770416da2f239860063078f5680941966d660dede7c6d0020f3de05ed61) | [0xf380330a…e9b0b7](https://lasna.reactscan.net/tx/0xf380330a73242dc86d5fd62e2b5850662b7e06fc4a04921917d2417d2ce9b0b7) | [0xef1cc110…6b1839](https://sepolia.basescan.org/tx/0xef1cc110b78c6c6640aae01060b88a3b0faaa67ab77ea3728f10d680d06b1839) | 1 s |
| 60 | [0x29f0c256…4441fd](https://sepolia.uniscan.xyz/tx/0x29f0c256deaefdffe3aac350c637e24a05c83622c05fd4cb1971ba8d804441fd) | [0xe34eb7e3…d3ac71](https://lasna.reactscan.net/tx/0xe34eb7e3566fd3613d042ba4636c6f68db80ba4dd651d554493c79433ed3ac71) | [0xc7b1d1d9…f45c2c](https://sepolia.basescan.org/tx/0xc7b1d1d9c84a52a8f7dc95bae0ce1122f92bcbc5e431347dccf4c3109ef45c2c) | 4 s |
| 61 | [0x447da380…22fe1b](https://sepolia.uniscan.xyz/tx/0x447da380c1114f5daec1f385a8365642c1c47bad067003cb7fb9efbca722fe1b) | [0x1d2c46b2…a67ae7](https://lasna.reactscan.net/tx/0x1d2c46b2577c71cfdf057a008bdb501f03c5a00b495cd6ba048796e596a67ae7) | [0xd2856ed6…c8e186](https://sepolia.basescan.org/tx/0xd2856ed6b8f543049ea0996032f21f12f836767d3af343c115cb9be9b8c8e186) | 1 s |
| 62 | [0xeab7453d…b7850b](https://sepolia.uniscan.xyz/tx/0xeab7453d3433a28c0758c4f78fa46723d976cf0247f5c40fac40bf3343b7850b) | [0x47d8899a…cfb90b](https://lasna.reactscan.net/tx/0x47d8899a43e13cec92f544560eb196944af24f3eedb06f9e2e8f021a80cfb90b) | [0x5e893730…f587f0](https://sepolia.basescan.org/tx/0x5e8937305de7b273a292f6d4e03296b2dba79693f723e7e3971dc7b3a7f587f0) | 1 s |

</details>

Failed or interrupted runs are kept, not hidden:

- [observe-2026-12-04T20-50-47-943Z.json](reports/public/observe-2026-12-04T20-50-47-943Z.json): server response 413 Payload Too Large
- [observe-2026-12-04T20-55-20-289Z.json](reports/public/observe-2026-12-04T20-55-20-289Z.json): interrupted by a network error after 3 renewals (Node AggregateError with an empty message; the script printed no text). Annotation added afterwards; the polling loop now retries transient RPC errors.
- [observe-2026-12-04T21-04-20-275Z.json](reports/public/observe-2026-12-04T21-04-20-275Z.json): process killed by an uncaught ethers "request timeout" (a stalled RPC request, default 300 s) after 6 renewals. Annotation added afterwards; RPC requests now time out after 30 s and stray rejections are logged instead of ending the campaign.

## Incident scenarios

Faults are injected by our own owner key and labelled `injected-fault`; nothing here is a real outage of Reactive or of a data provider. User operations are signed by the borrower test key from the command line.

The scripted **stale-data** scenario was not run publicly: the test lREACT budget ran out after the three scenarios below. The stale-data path did run on chain unscripted; see [Unscripted public episodes](#unscripted-public-episodes).

### invalid: passed

Report: [scenario-invalid-2026-12-05T01-31-18-539Z.json](reports/public/scenario-invalid-2026-12-05T01-31-18-539Z.json).

Lease closed 60 s after the fault was injected, without any stop transaction; the fault lasted 70 s; the lease reopened 317 s after restoration (K = 3).

| Step | Result | Transaction |
|---|---|---|
| wait-open | after 0 s | — |
| borrow-authorized | confirmed | [0x36c3ff22…5a140d](https://sepolia.basescan.org/tx/0x36c3ff22cc39f5e7942261918afd483eba3aed42d417c95dd2fffef5075a140d) |
| fault-injected | invalid | [0x79561e59…eb9918](https://sepolia.uniscan.xyz/tx/0x79561e59d880aa4ec8ead08a4c0772bf0165deb906040ae1d695f3c625eb9918) |
| lease-closed | after 60 s, gate reason RECOVERING | — |
| borrow-refused | refused-on-chain | [0xb54d2e8f…783e66](https://sepolia.basescan.org/tx/0xb54d2e8f085f7a062b3c603ca81dd6dfc7ebbdb84e7df2a9cfada73b6e783e66) |
| repay-during-incident | confirmed | [0xfb9ff1f8…43e792](https://sepolia.basescan.org/tx/0xfb9ff1f85d44f8bc4bb05bae170cc24923d238d10f419a3edc7917285643e792) |
| restored |  | [0xc6e3b528…e5e789](https://sepolia.uniscan.xyz/tx/0xc6e3b528f934491ba7224c0eb297eca6b489fb6dd5e4a2399d94eaf84ae5e789) |
| reopened | after 317 s | — |
| borrow-after-recovery | confirmed | [0x6c36b4d7…c9d498](https://sepolia.basescan.org/tx/0x6c36b4d79c326e098107dd03b2aa3a5ba39be73142634c786d8c0abc18c9d498) |

### renewal-stopped: passed

Report: [scenario-renewal-stopped-2026-12-05T01-38-20-770Z.json](reports/public/scenario-renewal-stopped-2026-12-05T01-38-20-770Z.json).

Lease closed 377 s after the fault was injected, without any stop transaction; the fault lasted 382 s; the lease reopened 341 s after restoration (K = 3).

| Step | Result | Transaction |
|---|---|---|
| wait-open | after 0 s | — |
| borrow-authorized | confirmed | [0x764668c7…df0918](https://sepolia.basescan.org/tx/0x764668c7b7a1ecebda42bea5f8a487eba37a24571fb48eec608c17d51adf0918) |
| fault-injected | renewal-stopped | [0xdc8c7aa4…8097e5](https://lasna.reactscan.net/tx/0xdc8c7aa436bf7d6b9a731addf8b42417076d559344190139e093a422e28097e5) |
| lease-closed | after 377 s, gate reason EXPIRED | — |
| borrow-refused | refused-on-chain | [0xf7eb7f8e…6e4b0a](https://sepolia.basescan.org/tx/0xf7eb7f8e7ff443d288d586c1a3c3371b4d80530d4073b85a770d5c3fae6e4b0a) |
| repay-during-incident | confirmed | [0x416e3448…5693d0](https://sepolia.basescan.org/tx/0x416e344832916ac707e5884063479d1a0a81e6e5a2403ad2b4f033f0315693d0) |
| restored |  | [0xfe1e6c71…972ba3](https://lasna.reactscan.net/tx/0xfe1e6c7172fdc5b6fab4eeee4a96a8132186412030c3067b2e21f0cab1972ba3) |
| reopened | after 341 s | — |
| borrow-after-recovery | confirmed | [0xfaef47c3…52f786](https://sepolia.basescan.org/tx/0xfaef47c3ddabddb9959d36415b330bbd947b55e6246de1e254a88ad39d52f786) |

### stop-observations: passed

Report: [scenario-stop-observations-2026-12-05T01-09-46-568Z.json](reports/public/scenario-stop-observations-2026-12-05T01-09-46-568Z.json).

Lease closed 366 s after the fault was injected, without any stop transaction; the fault lasted 375 s; the lease reopened 370 s after restoration (K = 3).

| Step | Result | Transaction |
|---|---|---|
| wait-open | after 501 s | — |
| borrow-authorized | confirmed | [0xd1dfafc3…006821](https://sepolia.basescan.org/tx/0xd1dfafc371b06f743ec0638851fd37a9a62df939f0755c368ea22ab012006821) |
| fault-injected | stop-observations | [0xa55b3f6d…1d925c](https://sepolia.uniscan.xyz/tx/0xa55b3f6def6f5d8cbf6116f0f1bda161f9c73940f39e30910c5f4d1d761d925c) |
| lease-closed | after 366 s, gate reason EXPIRED | — |
| borrow-refused | refused-on-chain | [0x07e1173e…515f86](https://sepolia.basescan.org/tx/0x07e1173ed724516da7ae192fc4dbd8643cfc087355a30095df4d2043ba515f86) |
| repay-during-incident | confirmed | [0xbf329242…7f8287](https://sepolia.basescan.org/tx/0xbf3292425d48629431df754b50514884f853164c0022a0d5f31582e7ca7f8287) |
| restored |  | [0x6255e5d5…c3b2b2](https://sepolia.uniscan.xyz/tx/0x6255e5d59c6ff4c4f3baa46c85b806162235fdc019a7131df30a177210c3b2b2) |
| reopened | after 370 s | — |
| borrow-after-recovery | confirmed | [0xef2b925a…f1374c](https://sepolia.basescan.org/tx/0xef2b925a39b14f1109bb1470fb5f10e6a679c1f33e229b37fffb695afbf1374c) |

## Unscripted public episodes

Not injected faults and not scripted: what happened on chain after the renewal campaign, when we stopped feeding the demo source.

- **Stale data.** The last source update was at 22:42:31 UTC on 4 December (source timestamp 1796424151). Probes kept observing, so the lease could not be renewed on unchanged data and expired at 22:49:31 (source time + 420 s). The next observation, seq 66, was refused by the registry with reason 5 `STALE_DATA` and started recovery: [0xce22c5a3…258f17](https://sepolia.basescan.org/tx/0xce22c5a30f71c595497c54bf787d026d70237e9a35ba5dae7629052cd1258f17) (22:49:53). Seq 66–83 were all refused as stale (18 refusals, e.g. seq 67 [0xbea4ed9c…1444b4](https://sepolia.basescan.org/tx/0xbea4ed9c0ad2d85967ab4d8419990242dfaa9b5f6aa0d6de63100d80af1444b4)). No borrow was attempted during this episode, so it is evidence for the registry decision, not for a pool refusal.
- **Budget exhaustion.** Observations stopped after seq 81 (23:17:02 UTC): the coordinator had spent its lREACT and Cron callbacks stopped. The lease stayed closed. We refunded the coordinator ([0x56656f70…769bfc](https://lasna.reactscan.net/tx/0x56656f7018dee736567395e0a217c339c06917acfbaae8c40603b8abc1769bfc)) and called `coverDebt()` ([0x2c10b284…a43a5c](https://lasna.reactscan.net/tx/0x2c10b28461a997398f565a3e1624a8d8b29d518d3dc3bb20eecc5f3523a43a5c)) at 01:07 UTC on 5 December; seq 82 followed within seconds.

## Operator log and mistakes

[ops-log.jsonl](reports/public/ops-log.jsonl) lists every owner transaction sent with the operator tool. On 2026-12-04 four lever commands were sent without an argument by mistake; each set the nominal value (status valid, probe on, not paused), so the state did not change. They appear on chain as `FaultInjection(…, false)` / `ProbeEnabled(true)` events and are annotated `operator-error-no-op` in the log. The tool now refuses levers without an explicit value.

## What this evidence does not show

- A browser-wallet extension on public networks: scenario user operations were signed by a test key from the command line.
- Production timing: TTL, K and spacing were chosen for a short demo, not tuned for a real market.
- Economic safety of the lending pool: test tokens, unaudited contracts, a demo dependency fed by our own key.
- Continuous liveness: Cron ticks are billed continuously. When the coordinator balance runs out, renewals stop and the lease expires by design (borrowing stops, repayment stays open) until the coordinator is refunded.
