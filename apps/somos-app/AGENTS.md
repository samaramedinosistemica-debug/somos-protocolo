# Frontend safety
- Accept only the declared official program and verified Devnet for reads and writes; alternate executable programs must not pass validation.
- Scope rendered account data to wallet identity and invalidate asynchronous generations on cleanup; this prevents stale A/B/A and disconnected results.
- Encode money using exact bigint lamports and UTC Unix seconds from confirmed chain time; display computed payouts only as estimates, never receipts.
- Keep pending unlock state across wallet changes; distinguish no-send failures from uncertain transmission and release retry only on finalized failure or finalized blockhash expiration plus matching pass/history checks, because absent signatures alone cannot prove non-execution.
- Relay authorization remains disconnected until a trusted integration exists; timeout, transaction status and history can never open the lock.
- Disable automatic document translation before mounting React, including wallet portals; external text-node replacement can crash wallet connection updates.
