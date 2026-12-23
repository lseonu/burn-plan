Add shareable URLs for the Live Ledger. Create src/web/share.ts with encodeState(state) and decodeState(s) that
serialize { teamA, teamB, bestOf, rule, seed, games } (LedgerGame[] from src/core/ledger.ts) to compact base64url JSON
and back, returning null on invalid input; add src/web/share.test.ts (Vitest) with round-trip and invalid-input
tests. In src/web/pages/Ledger.tsx add a "Copy link" button that writes `${location.origin}${location.pathname}#/ledger?s=<payload>`
to the clipboard. In src/web/state.tsx, on startup, if the hash contains ?s=, decode it and initialise setup +
ledger from it (validate with recordGame replay so invalid games are rejected), otherwise keep localStorage behaviour.
Do not change src/core.
