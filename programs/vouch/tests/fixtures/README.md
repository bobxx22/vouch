# Test fixtures

Snapshots taken from Solana devnet on 2026-11-26 so the randomness request can be tested offline:

- `vrf_program.so`: the MagicBlock Solana VRF program (`Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz`),
  dumped with `solana program dump`. Source: https://github.com/magicblock-labs/ephemeral-vrf,
  licensed under the Business Source License 1.1 (redistribution and non-production use permitted).
  It is not part of this project and is used here for tests only.
- `vrf_queue.bin`: raw data of the default oracle queue account (`Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh`).
