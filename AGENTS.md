# Development rules

- Read README.md and docs/PROGRESS.md. Follow section 7 of the local Nexa-TZ.md when available. Work on one authorized stage per run, in dependency order. Leave later features for their stages.
- Preserve unrelated work. Use a separate branch for each stage.
- Write documentation, comments and Conventional Commit messages in English. Report results and unverified cases in Russian.
- Use pnpm and strict TypeScript. Keep commands portable across Windows and Linux.
- Keep secrets, machine settings and generated output out of Git. Review staged files for sensitive data.
- Run the stage acceptance checks and pnpm typecheck before committing. Run applicable lint, build and test commands as they become available. Verify dependency changes with pnpm install --frozen-lockfile.
- Update docs/PROGRESS.md with the completion date and verification results for each finished stage. Review the staged diff and run git diff --cached --check.
- Use the actual Git timestamp. Credit Codex in assisted commit bodies with "Prepared with OpenAI Codex."
- Do not push, open a PR or enable scheduling without explicit authorization.
