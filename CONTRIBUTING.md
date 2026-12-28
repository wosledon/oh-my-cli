# Contributing

## Development setup

Use Node.js 22 or newer:

```powershell
npm ci
npm run typecheck
npm run lint
npm run lint:i18n
npm run format:check
npm test
```

## Before opening a pull request

- Add focused regression tests for behavior changes.
- Run `npm run test:coverage` and keep the configured thresholds.
- Run `npm run build` and `npm run dist` for packaging changes.
- Update layout snapshots with `UPDATE_SNAPSHOTS=1 npx tsx --test tests/tui-layout.test.tsx` only after reviewing the visual diff.
- Update `README.md`, `README_EN.md`, and `CHANGELOG.md` when behavior or commands change.
- Complete the relevant checks in `docs/acceptance.md` for terminal, Copilot, installer, or update changes.
- Never include real API keys, tokens, or private configuration files in tests or issues.

Keep changes scoped and explain user-visible behavior, migration concerns, and validation in the pull request.
