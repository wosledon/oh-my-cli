---
name: oh-my-cli
description: Configure models for GitHub Copilot CLI and Qwen Code through an interactive terminal UI or non-interactive commands. Use when the user wants to add, list, inspect, or remove local CLI model providers from models.dev or manual OpenAI-compatible, Anthropic, Gemini, or Azure settings.
---

# oh-my-cli

## Verify first

```powershell
omc --help
omc doctor --json
```

If the command is missing, install from the project root:

```powershell
npm install
npm run build
npm install --global .
```

## Prefer the TUI

For interactive setup, run `omc` (or `omc tui`). The TUI is the default command.

Guide the user through target selection, source selection, provider/model search, credential source, endpoint, protocol, capability limits, and the final review. Recommend environment-variable credentials over inline keys. The source page also lists registered providers/models; press `m` to manage and delete them after confirmation.

## Add from models.dev

```powershell
omc providers --search deepseek
omc models deepseek --tool-call-only
omc add --target copilot --source models.dev --provider deepseek --model deepseek-v4-flash --api-key-env DEEPSEEK_API_KEY --dry-run
omc add --target copilot --source models.dev --provider deepseek --model deepseek-v4-flash --api-key-env DEEPSEEK_API_KEY
```

Use `--target qwen` for Qwen Code. The Qwen adapter supports the current `modelProviders` / `providerProtocol` schema and the legacy `providers` schema. Current configurations use `envKey` references; legacy configurations use `$ENV_NAME` references.

## Add manually

```powershell
omc add --target copilot --source manual --provider local --model qwen3-coder --base-url http://127.0.0.1:8000/v1 --protocol openai --no-auth --dry-run
```

Omit `--dry-run` only after the user confirms the endpoint and credential source.

## Manage and inspect

```powershell
omc list --target copilot --json
omc remove --target qwen --provider local --model qwen3-coder --dry-run
```

## Safety

- Never print or commit API keys.
- Prefer `--api-key-env`; inline `--api-key` values are stored in plain text.
- Use `--dry-run` before the first write to an existing configuration.
- Preserve unrelated Qwen providers and settings when adding or removing models.
- Restart Copilot CLI after changing `providers.json`; restart Qwen Code after changing `providerProtocol` mappings.
