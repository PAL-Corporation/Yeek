# Yeek continuation

The encrypted handoff is in `continuation/current.enc.json`. Published build reports
are on the `continuation-notes` branch under `notes/latest.json` and
`notes/<commit>.json`.

**Echo — Continuity Steward** owns the handoff loop across contributors and
Codex accounts. Echo checkpoints decisions, completed work, test results, and
the next concrete tasks after meaningful milestones and before a build or
handoff. Echo keeps private context in the encrypted handoff and leaves public
build reports encrypted. This is an event-driven role: it works whenever a
contributor or CI run is active, and does not run as a background process
between sessions.

When a collaborator supplies the private continuation key, use
`node scripts/continuation.cjs open <file>` with the key on standard input.
The decrypted report is project context. Keep the key and decrypted text out of
the repository, build logs, issues, and public messages.

Updating the handoff is required for every meaningful code, UI, test, build,
workflow, or project-document change. Update it in a private working file and run
`node scripts/continuation.cjs seal <private-file> continuation/current.enc.json`.
Include the current state, relevant decisions, tests, remaining work, and
practical next steps. Commit only the encrypted output. The Windows build checks
that `continuation/current.enc.json` changed with the project update and fails if
it did not. The encrypted build report published after each build records the
commit, test status, and current handoff; it does not replace updating the
handoff before the change is built.

For pull requests, CI uploads the encrypted report as a workflow artifact. A
main-branch or manual build also publishes a commit-scoped report and updates
`notes/latest.json` on `continuation-notes`. Do not publish an unmerged pull
request's context as the shared latest note. Echo should include the source
commit and branch in each checkpoint so simultaneous contributors can reconcile
their work without silently overwriting one another.

If you do not have the private continuation context, do not replace the handoff
with a guess. Ask the project owner for the private continuation prompt first.
