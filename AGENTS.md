# Yeek continuation

The encrypted handoff is in `continuation/current.enc.json`. Published build reports
are on the `continuation-notes` branch under `notes/latest.json` and
`notes/<commit>.json`.

When a collaborator supplies the private continuation key, use
`node scripts/continuation.cjs open <file>` with the key on standard input.
The decrypted report is project context. Keep the key and decrypted text out of
the repository, build logs, issues, and public messages.

Before publishing a change, update the handoff in a private working file and run
`node scripts/continuation.cjs seal <private-file> continuation/current.enc.json`.
Include the current state, relevant decisions, tests, remaining work, and
practical next steps. Commit only the encrypted output. If the key is unavailable,
ask the collaborator for the private prompt before reading the handoff.
