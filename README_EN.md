# oh-my-cli

A TypeScript CLI and full-screen terminal UI for adding model providers to local coding CLIs using models.dev or manual configuration.

## Supported CLIs

- GitHub Copilot CLI (`copilot`)
- Qwen Code (`qwen`)
- OpenAI Codex (`codex`)
- Kimi Code (`kimi`)
- Pi Coding Agent (`pi`)
- Step Code (`step`)
- Claude Code (`claude`)

The TUI detects installed commands automatically and shows their configuration paths and model counts.

## Install

### Binary install (recommended, no Node.js required)

Windows PowerShell:

```powershell
irm https://raw.githubusercontent.com/wosledon/oh-my-cli/main/install.ps1 | iex
```

Linux / macOS:

```bash
curl -fsSL https://raw.githubusercontent.com/wosledon/oh-my-cli/main/install.sh | sh
```

Releases include standalone executables for Windows x64/arm64, Linux x64/arm64, and macOS x64/arm64. The installers verify the GitHub Release SHA256 checksum. Windows installs to `%LOCALAPPDATA%\Programs\oh-my-cli\bin` and updates the user PATH; Linux / macOS install to `~/.local/bin`.

Install a specific version:

```powershell
irm https://raw.githubusercontent.com/wosledon/oh-my-cli/main/install.ps1 | iex -ArgumentList "0.4.8"
```

```bash
curl -fsSL https://raw.githubusercontent.com/wosledon/oh-my-cli/main/install.sh | sh 0.4.8
```

### npm install

Node.js 22 or newer is required.

```powershell
npm install --global @wosledon/oh-my-cli
```

Verify the installation:

```powershell
omc --help
omc doctor --json
```

## Interactive TUI

![oh-my-cli TUI](https://raw.githubusercontent.com/wosledon/oh-my-cli/main/docs/assets/tui-source.svg)

Start the TUI directly (it is also the default command):

```powershell
omc
# or
omc tui
```

The TUI fills the terminal and uses a two-column layout:

- The left sidebar lists detected CLIs, installation status, config paths, and model counts.
- Use `←/→` to switch CLIs on the source page. In deeper pages the sidebar is read-only; press `esc` to return before switching.
- The right pane is the current CLI's workspace. The first installed CLI is selected automatically.
- The source page lists providers and models already registered for the current CLI. Press `tab` to focus the list, use `↑/↓` to choose an entry and `enter` to delete it. Press `m` or click Manage to search and delete a model or an entire provider after confirmation. The delete confirmation focuses `Cancel` by default; press `y` or select `Delete permanently` and press `enter` to confirm.
- Mouse input is supported throughout: every step has explicit Continue and Back actions, and you can click CLIs, sources, registered models, search results, and form fields. A selected model set has a Continue button, enum fields cycle on click, and advanced options can be expanded or collapsed directly.
- The workspace is height-constrained. Use the mouse wheel or `PageUp` / `PageDown` when content overflows. A terminal size of at least 80 × 18 is recommended.

### Workflow

1. Choose a source: models.dev or manual configuration.
2. For models.dev, search for a provider and select one or more models. Codex and Claude use single selection to avoid replacing the active model.
3. Press `space` to toggle model selection and `enter` to confirm.
4. Configure credentials. Existing credentials are reused automatically; change the credential source or type a new value to replace them. New providers can use an environment variable, a pasted API key, or no authentication.
5. Review the changes and press `enter` or click Apply.
6. After a successful write, the TUI stays open: press `enter` to move to the next installed CLI, `a` / `esc` to return to the current CLI and keep adding models, or `q` to quit.
7. For manual configuration, edit the compact form. Advanced options are collapsed by default.
8. Manual Copilot models write all `low`, `medium`, `high`, `xhigh`, and `max` effort levels, with `low` selected by default. Other targets keep reasoning disabled by default. Use `--lang zh` for Chinese and `--theme light|high-contrast|none` or `NO_COLOR` for themes.

### Keyboard

| Key | Action |
| --- | --- |
| `↑/↓` | Move through lists, form fields, and action buttons; change the configuration source on the source page |
| `j/k` | Move on pages without text input; type normally in search fields |
| `←/→` | Switch CLIs on the source page or change an enum value; move the caret in text fields |
| `1/2` | Choose manual configuration or models.dev on the source page |
| `space` | Toggle a model in multi-select mode |
| `tab` | Toggle source / registered-model focus on the source page; move between form fields and expand advanced options |
| `enter` | Select or continue |
| `a` | Add another model to the current CLI from the success page |
| `esc` | Return to the current CLI from the success page; otherwise go back |
| `q` | Quit from the source, success, or error page |
| `ctrl+s` | Validate the form and open review |
| `e` | Edit settings from review, or edit the selected registered model |
| `PageUp` / `PageDown` | Scroll the workspace |
| `ctrl+c` | Exit |

Environment-variable credentials are preferred. The TUI never prints a pasted key; inline keys are masked.

The footer shows only the shortcuts available on the current page. Pressing `ctrl+s` in a text field no longer inserts an `s` into the value.

## Commands

```text
omc update [--check] [--json]
omc doctor [--json]
omc providers [--search <text>] [--limit <count>] [--refresh] [--json]
omc models <provider> [--search <text>] [--tool-call-only] [--limit <count>] [--refresh] [--json]
omc add --target <copilot|qwen|codex|kimi|pi|step|claude> --source <models.dev|manual> ... [--reasoning <true|false>] [--reasoning-effort <level>] [--refresh]
omc list --target <copilot|qwen|codex|kimi|pi|step|claude> [--json]
omc remove --target <copilot|qwen|codex|kimi|pi|step|claude> --provider <name> --model <id> [--remove-provider] [--dry-run] [--json]
omc backup [--target <target>] [--json]
omc backups [--json]
omc backups prune [--keep <count>] [--json]
omc restore <backup-id> [--dry-run] [--json]
```

Both `add` and `remove` support `--dry-run`.

## Update

Check for and install the latest release:

```powershell
omc update --check
omc update
```

Standalone binary installations download the matching platform and architecture release, verify its SHA256 checksum, and replace the current executable. npm installations update the global `@wosledon/oh-my-cli` package to the release version. If the latest version is already installed, nothing is changed. Use `omc update --json` for machine-readable `currentVersion`, `targetVersion`, `updateAvailable`, and `updated` fields.

Self-update distinguishes standalone, global npm, project-local, and unknown installations. Local or unknown installs are not modified through a global npm command. Downloaded standalone executables must pass a `--version` health check before replacement.

If `GH_TOKEN` or `GITHUB_TOKEN` is set, it is sent only to `https://api.github.com`. Custom release API endpoints never receive the token.

Release artifacts include GitHub Artifact Attestations. With GitHub CLI installed, set `OH_MY_CLI_VERIFY_ATTESTATION=1` to verify provenance after SHA256 validation in the installer or self-updater.

## Backup and restore

```powershell
omc backup --target copilot
omc backups
omc restore <backup-id> --dry-run
omc restore <backup-id>
```

Backups are stored in `~/.oh-my-cli/backups` by default; override this with `OH_MY_CLI_BACKUP_DIR`. Set `OH_MY_CLI_BACKUP=1` to create a snapshot before every real write. Rollback does not remove these backups.

Backup directories and files use private permissions. The latest 20 are retained by default; configure `OH_MY_CLI_BACKUP_KEEP` or run `omc backups prune --keep 10`. Use `uninstall.sh` or `uninstall.ps1` to remove a binary installation. Set `OMC_NO_MODIFY_PATH=1` on Unix or pass `-NoUpdatePath` on PowerShell to skip PATH changes.

## Add from models.dev

Browse providers and models first:

```powershell
omc providers --search deepseek
omc models deepseek --tool-call-only
```

Add a model:

```powershell
$env:DEEPSEEK_API_KEY = "your-key"

omc add `
  --target copilot `
  --source models.dev `
  --provider deepseek `
  --model deepseek-v4-flash `
  --api-key-env DEEPSEEK_API_KEY `
  --dry-run

omc add `
  --target copilot `
  --source models.dev `
  --provider deepseek `
  --model deepseek-v4-flash `
  --api-key-env DEEPSEEK_API_KEY
```

Start the target CLI:

```powershell
copilot --model deepseek/deepseek-v4-flash
```

The same provider/model can be added to Qwen Code:

```powershell
omc add `
  --target qwen `
  --source models.dev `
  --provider deepseek `
  --model deepseek-v4-flash `
  --api-key-env DEEPSEEK_API_KEY
```

If `--api-key-env` is omitted, oh-my-cli uses the models.dev provider's default environment variable (such as `DEEPSEEK_API_KEY`) when it is already set in the current shell; otherwise it generates a consistent name: `OMC_<PROVIDER>_API_KEY`, for example `OMC_OPENROUTER_API_KEY`. Existing credentials are never renamed automatically. Copilot stores an `apiKeyCommand` instead of the key itself; current Qwen configurations store a `modelProviders[].envKey` reference, while legacy configurations store a `$ENV_NAME` reference. Environment-variable credentials require that variable to be available.

The models.dev catalog is cached for 10 minutes under `~/.cache/oh-my-cli`. Override the location with `OH_MY_CLI_CACHE_DIR`, change the TTL with `OH_MY_CLI_CACHE_TTL_MS`, or disable caching with `OH_MY_CLI_NO_CACHE=1`. `omc providers`, `omc models`, and `omc add` accept `--refresh` to bypass the cache.

## Manual configuration

Use this for custom or local OpenAI-compatible services that are not in models.dev:

```powershell
omc add `
  --target copilot `
  --source manual `
  --provider local `
  --model qwen3-coder `
  --base-url http://127.0.0.1:8000/v1 `
  --protocol openai `
  --context-window 262144 `
  --output-limit 65536 `
  --vision true `
  --tools true `
  --no-auth `
  --set-default
```

Qwen Code:

```powershell
omc add `
  --target qwen `
  --source manual `
  --provider local `
  --model qwen3-coder `
  --base-url http://127.0.0.1:8000/v1 `
  --protocol openai `
  --context-window 262144 `
  --output-limit 65536 `
  --no-auth
```

### Protocols

| Target | Protocols |
| --- | --- |
| Copilot CLI | `openai`, `anthropic`, `google`, `azure` |
| Qwen Code | `openai`, `openai-responses`, `anthropic`, `gemini` |
| Codex | `openai-responses` |
| Kimi Code | `openai`, `openai-responses`, `anthropic`, `gemini` |
| Pi / Step Code | `openai`, `openai-responses`, `anthropic`, `gemini` |
| Claude Code | `anthropic` |

OpenAI-compatible providers can use `--wire-api responses` for the Responses API. Current Codex versions support only the Responses API; gateways that expose only Chat Completions require a protocol converter.

Copilot models receive `capabilities.supports.reasoning_effort`, which enables effort switching in Copilot's model picker. `--reasoning-effort high` also writes `"effortLevel": "high"` to `~/.copilot/settings.json`. The TUI exposes the same setting under advanced options; other supported CLIs write the corresponding reasoning or thinking fields through their adapters.

## Manage models

```powershell
omc list --target copilot
omc list --target qwen --json

omc remove --target copilot --provider local --model qwen3-coder --dry-run
omc remove --target copilot --provider local --model qwen3-coder --remove-provider
```

`--remove-provider` deletes the provider only when no other models reference it.

## Configuration files

| Target | Default path |
| --- | --- |
| Copilot providers | `%USERPROFILE%\.copilot\providers.json` |
| Copilot settings | `%USERPROFILE%\.copilot\settings.json` |
| Qwen settings | `%USERPROFILE%\.qwen\settings.json` |
| Codex config | `%USERPROFILE%\.codex\config.toml` |
| Kimi Code config | `%USERPROFILE%\.kimi-code\config.toml` |
| Pi models | `%USERPROFILE%\.pi\agent\models.json` |
| Pi settings | `%USERPROFILE%\.pi\agent\settings.json` |
| Step Code models | `%USERPROFILE%\.stepcode\models.json` |
| Step Code config | `%USERPROFILE%\.stepcode\config.toml` |
| Claude Code settings | `%USERPROFILE%\.claude\settings.json` |

### Environment overrides

- `COPILOT_HOME`, `COPILOT_PROVIDERS_CONFIG`, `OH_MY_CLI_COPILOT_CONFIG`, `OH_MY_CLI_COPILOT_SETTINGS`
- `QWEN_CODE_HOME` or `QWEN_HOME`, `OH_MY_CLI_QWEN_SETTINGS`
- `CODEX_HOME`, `OH_MY_CLI_CODEX_CONFIG`
- `KIMI_CODE_HOME`, `OH_MY_CLI_KIMI_CONFIG`
- `PI_CODING_AGENT_DIR`, `OH_MY_CLI_PI_MODELS`, `OH_MY_CLI_PI_SETTINGS`
- `STEP_CODE_HOME`, `OH_MY_CLI_STEP_MODELS`, `OH_MY_CLI_STEP_CONFIG`
- `CLAUDE_CONFIG_DIR`, `OH_MY_CLI_CLAUDE_SETTINGS`
- `OH_MY_CLI_MODELS_DEV_URL`
- `OH_MY_CLI_CACHE_DIR`, `OH_MY_CLI_CACHE_TTL_MS`, `OH_MY_CLI_NO_CACHE`
- `OH_MY_CLI_MODELS_DEV_MAX_BYTES`, `OH_MY_CLI_UPDATE_MAX_BYTES`
- `OH_MY_CLI_BACKUP`, `OH_MY_CLI_BACKUP_DIR`, `OH_MY_CLI_BACKUP_KEEP`
- `OH_MY_CLI_THEME`, `NO_COLOR`, `OMC_INSTALL_DIR`, `OMC_NO_MODIFY_PATH`
- `OH_MY_CLI_LANG`, `OH_MY_CLI_VERIFY_ATTESTATION`, `OH_MY_CLI_DEBUG`
- `OH_MY_CLI_PREFERENCES` (language/theme preferences, default `~/.oh-my-cli/preferences.json`)
- `GH_TOKEN` or `GITHUB_TOKEN` (for `omc update` checks)

Per-target path overrides such as `--copilot-config <path>`, `--pi-settings <path>`, and `--step-config <path>` are available for every command.

### Target-specific details

- **Qwen Code** supports both the current `modelProviders` / `providerProtocol` schema and the legacy `providers` schema. Existing entries are preserved, and new models use the schema already selected by the file.
- **Codex** uses `model_providers`, `env_key`, and `model_reasoning_effort`. Current versions support only the Responses API (`wire_api = "responses"`).
- **Kimi Code** uses `providers` / `models` tables with `api_key_env`, `support_efforts`, and `default_effort`.
- **Pi** registers custom providers in `models.json`, writes defaults to `settings.json`, and supports `thinkingLevelMap`.
- **Step Code** registers custom models in `~/.stepcode/models.json` and writes the default model to `config.toml`.
- **Claude Code** uses `env.ANTHROPIC_BASE_URL`, `apiKeyHelper`, `model`, and `effortLevel`. Only Anthropic Messages-compatible gateways are supported.

Changes to Copilot, Qwen, Codex, Kimi, Pi, Step, and Claude configuration generally take effect after restarting the target CLI.

## JSON output

Commands that support `--json` use a stable envelope:

```json
{
  "ok": true,
  "data": {}
}
```

Errors:

```json
{
  "ok": false,
  "error": {
    "code": "missing_env",
    "message": "Environment variable MY_KEY is not set.",
    "details": {}
  }
}
```

`details` is optional. Output never contains API keys, and configuration content in `--dry-run --json` is recursively redacted.

## Security

- Prefer `--api-key-env`; do not paste keys into configuration files.
- `--api-key` stores the key in plain text in the target CLI's configuration and should only be used for temporary testing.
- Never commit `providers.json`, Qwen `settings.json`, or any other generated model configuration.
- oh-my-cli does not call model APIs or verify keys; it only writes configuration.

## Development

```powershell
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:coverage
npm run docs:screenshot
npm run benchmark:catalog
npm run build
npm run dist
```

`npm run dist` creates a standalone executable for the current platform in `dist-bin/`. The release workflow runs all checks first, cross-builds Windows x64/arm64, Linux x64/arm64, and macOS x64/arm64, generates attestations, and publishes GitHub Releases. Releases publish GitHub assets only; npm publishing is not enabled.

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and [CHANGELOG.md](CHANGELOG.md).

The Qwen adapter supports the current `modelProviders` schema and the legacy `providers` schema. When `modelProviders` or `$version: 4` is present, additions and removals use the current schema while preserving existing legacy providers.

## License

MIT
