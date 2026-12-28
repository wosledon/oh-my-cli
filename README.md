# oh-my-cli

[English](README_EN.md)

一个 TypeScript 命令行工具，用 models.dev 或手动填写的信息，为本地 Coding CLI 添加模型配置。支持交互式 TUI 和纯 CLI 两种用法。

支持的本地 Coding CLI：

- GitHub Copilot CLI（`copilot`）
- Qwen Code（`qwen`）
- OpenAI Codex（`codex`）
- Kimi Code（`kimi`）
- Pi Coding Agent（`pi`）
- Step Code（`step`）
- Claude Code（`claude`）

TUI 左侧会自动检测这些 CLI 中已安装的命令，并显示对应配置路径和模型数量。

## 安装

### 二进制安装（推荐，不需要 Node.js）

Windows PowerShell：

```powershell
irm https://raw.githubusercontent.com/wosledon/oh-my-cli/main/install.ps1 | iex
```

Linux / macOS：

```bash
curl -fsSL https://raw.githubusercontent.com/wosledon/oh-my-cli/main/install.sh | sh
```

Release 提供 Windows x64/arm64、Linux x64/arm64、macOS x64/arm64 独立可执行文件。安装脚本会校验 GitHub Release 的 SHA256 校验值。Windows 默认安装到 `%LOCALAPPDATA%\Programs\oh-my-cli\bin` 并更新用户 PATH；Linux / macOS 默认安装到 `~/.local/bin`。

指定版本：

```powershell
irm https://raw.githubusercontent.com/wosledon/oh-my-cli/main/install.ps1 | iex -ArgumentList "0.4.8"
```

```bash
curl -fsSL https://raw.githubusercontent.com/wosledon/oh-my-cli/main/install.sh | sh 0.4.8
```

### npm 安装

需要 Node.js 22 或更高版本。

```powershell
npm install --global @wosledon/oh-my-cli
```

验证安装：

```powershell
omc --help
omc doctor --json
```

## 交互式 TUI

![oh-my-cli TUI](https://raw.githubusercontent.com/wosledon/oh-my-cli/main/docs/assets/tui-source.svg)

直接启动（不带子命令时默认进入 TUI）：

```powershell
omc
```

也可以显式运行 `omc tui`。

TUI 会占满整个终端，并进入 alternate screen，采用左右分栏：

- 左侧自动检测本地已支持的 CLI，并显示安装状态、配置路径和已配置模型数量。
- 来源页可用 `←/→` 切换左侧 CLI；进入供应商、模型或配置页后，侧栏只读，需先 `esc` 返回来源页才能切换。
- 右侧是当前 CLI 的配置工作区。默认自动选中第一个已安装的 CLI。
- 来源页顶部会列出当前 CLI 已注册的供应商和模型；按 `tab` 聚焦后可用 `↑/↓` 选择、`enter` 删除，也可按 `m` 或点击管理按钮搜索、编辑和删除模型或整个供应商。删除确认页默认聚焦 `Cancel`，需按 `y` 或选中 `Delete permanently` 后按 `enter` 才会删除。
- 支持鼠标：每一步都有明确的继续/返回按钮；可点击 CLI、来源、已注册模型、搜索结果和表单字段。模型勾选后可点击 Continue，枚举值点击可循环切换，高级选项可直接展开或收起；滚轮滚动右侧内容。
- 右侧工作区锁定为终端高度，内容超出时可用滚轮或 `PageUp` / `PageDown` 滚动；建议至少使用 80 × 18 的终端尺寸。

常用流程：

1. 在右侧选择配置来源：models.dev 或手动填写
2. models.dev：搜索并选择提供商，再选择一个或多个模型；Codex 和 Claude 使用单选，避免覆盖当前模型
3. 多选：在模型列表中按 `space` 勾选/取消，按 `enter` 确认；也可以直接点击模型
4. 凭据设置：环境变量已设置时自动使用；未设置时默认进入 `paste key`，可直接粘贴 API Key。也可切换为 `env var` 或 `no auth`。已有供应商的凭据默认保留，修改凭据来源或输入新值即可替换
5. 进入 review，按 `enter` 或点击 Apply 批量写入
6. 写入成功后不会退出：按 `enter` 自动切换到下一个已安装 CLI，按 `a` / `esc` 返回当前 CLI 继续添加模型，按 `q` 退出
7. 手动填写：在一屏紧凑表单中修改常用字段，高级选项默认折叠；Copilot 手动模型默认写入 `low`、`medium`、`high`、`xhigh`、`max` 全档位，默认强度为 `low`；其他目标默认关闭，可在高级选项中调整
8. 使用 `--lang zh` 或 `OH_MY_CLI_LANG=zh` 切换中文 TUI；使用 `--theme light|high-contrast|none` 或 `NO_COLOR` 调整主题

操作键：

- `↑/↓`：在列表、表单字段和底部动作间移动焦点；在来源页用于切换配置来源
- `j/k`：在没有文本输入的页面移动选项；搜索框中会作为正常字符输入
- `←/→`：在来源页切换左侧 CLI，或切换枚举值；文本输入框中用于移动光标
- `1/2`：在来源页快速选择手动填写 / models.dev
- `space`：在模型列表中勾选/取消
- `tab`：在来源页切换配置来源 / 已注册模型焦点；在表单字段间移动，到达最后一个字段后继续按可展开高级选项
- `enter`：选择或进入下一步
- `a`：在成功页继续为当前 CLI 添加模型
- `esc`：在成功页返回当前 CLI 继续操作；其他页面返回上一步
- `q`：在来源页、成功页或错误页退出
- `ctrl+s`：表单校验后直接进入 review
- `e`：在 review 页面编辑配置；在已注册模型管理页编辑所选模型
- `PageUp` / `PageDown`：滚动右侧内容
- `ctrl+c`：退出

推荐使用 `--api-key-env` 对应的环境变量模式；TUI 不会显示密钥本身。

底部状态栏会根据当前页面显示可用的快捷键；在文本输入框中按 `ctrl+s` 不会把 `s` 输入到字段里。

## 命令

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

`add` 和 `remove` 都支持 `--dry-run`。建议首次使用时先预览，再正式写入。

## 更新

检查并更新到最新 Release：

```powershell
omc update --check
omc update
```

独立二进制安装会下载对应平台和架构的 Release，校验 SHA256 后替换当前可执行文件；npm 安装会执行 `npm install --global @wosledon/oh-my-cli@latest` 对应的指定版本更新。已经是最新版本时不会重复安装。脚本方式运行 `omc update --json` 可获取 `currentVersion`、`targetVersion`、`updateAvailable` 和 `updated` 等机器可读结果。

自更新会区分独立二进制、全局 npm、项目本地安装和未知环境。本地或未知安装不会误执行全局更新，而会提示使用对应的包管理器或重新安装。独立程序替换前会运行下载文件的 `--version` 健康检查。

如果设置了 `GH_TOKEN` 或 `GITHUB_TOKEN`，检查更新时只会向 `https://api.github.com` 携带它，以避免 GitHub API 限流；自定义 Release API 地址不会收到 Token。

Release 工作流会生成 GitHub Artifact Attestation。安装 GitHub CLI 后，可设置 `OH_MY_CLI_VERIFY_ATTESTATION=1`，让安装脚本或 `omc update` 在 SHA256 校验后继续验证发布来源。

## 备份与恢复

```powershell
omc backup --target copilot
omc backups
omc restore <backup-id> --dry-run
omc restore <backup-id>
```

备份默认保存在 `~/.oh-my-cli/backups`，可通过 `OH_MY_CLI_BACKUP_DIR` 修改。设置 `OH_MY_CLI_BACKUP=1` 后，所有实际写入前都会自动创建快照；失败回滚不会删除这些备份。

备份目录和文件使用私有权限。默认保留最近 20 份，可通过 `OH_MY_CLI_BACKUP_KEEP` 调整，或运行 `omc backups prune --keep 10` 手动清理。

卸载可运行仓库中的 `uninstall.sh` 或 `uninstall.ps1`。Unix 安装可设置 `OMC_NO_MODIFY_PATH=1` 跳过 PATH 修改；PowerShell 可使用 `-NoUpdatePath`。

## 从 models.dev 添加

先查看提供商和模型：

```powershell
omc providers --search deepseek
omc models deepseek --tool-call-only
```

添加模型：

```powershell
$env:DEEPSEEK_API_KEY = "你的密钥"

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

然后启动 Copilot CLI：

```powershell
copilot --model deepseek/deepseek-v4-flash
```

Qwen Code 使用相同信息：

```powershell
omc add `
  --target qwen `
  --source models.dev `
  --provider deepseek `
  --model deepseek-v4-flash `
  --api-key-env DEEPSEEK_API_KEY
```

如果没有显式传入 `--api-key-env`，models.dev 提供商的默认环境变量（如 `DEEPSEEK_API_KEY`）已在当前 shell 中设置时会优先使用它；否则生成统一前缀的环境变量名：`OMC_<PROVIDER>_API_KEY`（例如 `OMC_OPENROUTER_API_KEY`）。已有配置的凭据不会被自动改名。Copilot CLI 会把密钥读取封装成 `apiKeyCommand`，不把密钥本身写入配置文件。Qwen Code 新版配置写入 `modelProviders[].envKey` 引用，旧版配置写入 `$ENV_NAME` 引用；环境变量模式要求该变量当前可用。

models.dev 目录默认缓存 10 分钟到 `~/.cache/oh-my-cli`，可用 `OH_MY_CLI_CACHE_DIR` 覆盖路径、`OH_MY_CLI_CACHE_TTL_MS` 调整 TTL，或设置 `OH_MY_CLI_NO_CACHE=1` 禁用缓存。`omc providers`、`omc models` 和 `omc add` 支持 `--refresh` 强制刷新目录。

## 手动添加模型

适用于 models.dev 中没有的自定义或本地 OpenAI-compatible 服务：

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

Qwen Code：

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

可用协议：

| 目标 | 协议 |
| --- | --- |
| Copilot CLI | `openai`、`anthropic`、`google`、`azure` |
| Qwen Code | `openai`、`openai-responses`、`anthropic`、`gemini` |
| Codex | `openai-responses` |

OpenAI-compatible 提供商还可以用 `--wire-api responses` 指定 Responses API。当前 Codex 只支持 Responses API；仅支持 Chat Completions 的网关需要先做协议转换。

Copilot 模型会写入 `capabilities.supports.reasoning_effort`，这样 Copilot CLI 的模型选择器可以切换该模型支持的思考强度。传入 `--reasoning-effort high` 时，还会在 `~/.copilot/settings.json` 写入 `"effortLevel": "high"` 作为默认值。TUI 的“高级选项”里同样可以设置；其他支持的 CLI 也会按各自适配器写入对应的推理强度或 thinking 配置。

## 管理已配置模型

```powershell
omc list --target copilot
omc list --target qwen --json

omc remove --target copilot --provider local --model qwen3-coder --dry-run
omc remove --target copilot --provider local --model qwen3-coder --remove-provider
```

`--remove-provider` 只在该提供商已经没有其他模型时删除提供商。

## 配置文件位置

| 目标 | 默认路径 |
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

支持的环境变量覆盖：

- `COPILOT_HOME`
- `COPILOT_PROVIDERS_CONFIG`
- `OH_MY_CLI_COPILOT_CONFIG`
- `OH_MY_CLI_COPILOT_SETTINGS`
- `QWEN_CODE_HOME` 或 `QWEN_HOME`
- `OH_MY_CLI_QWEN_SETTINGS`
- `CODEX_HOME` / `OH_MY_CLI_CODEX_CONFIG`
- `KIMI_CODE_HOME` / `OH_MY_CLI_KIMI_CONFIG`
- `PI_CODING_AGENT_DIR` / `OH_MY_CLI_PI_MODELS` / `OH_MY_CLI_PI_SETTINGS`
- `STEP_CODE_HOME` / `OH_MY_CLI_STEP_MODELS` / `OH_MY_CLI_STEP_CONFIG`
- `CLAUDE_CONFIG_DIR` / `OH_MY_CLI_CLAUDE_SETTINGS`
- `OH_MY_CLI_MODELS_DEV_URL`
- `OH_MY_CLI_CACHE_DIR` / `OH_MY_CLI_CACHE_TTL_MS` / `OH_MY_CLI_NO_CACHE`
- `OH_MY_CLI_MODELS_DEV_MAX_BYTES` / `OH_MY_CLI_UPDATE_MAX_BYTES`
- `OH_MY_CLI_BACKUP` / `OH_MY_CLI_BACKUP_DIR` / `OH_MY_CLI_BACKUP_KEEP`
- `OH_MY_CLI_THEME` / `NO_COLOR` / `OMC_INSTALL_DIR` / `OMC_NO_MODIFY_PATH`
- `OH_MY_CLI_LANG` / `OH_MY_CLI_VERIFY_ATTESTATION` / `OH_MY_CLI_DEBUG`
- `OH_MY_CLI_PREFERENCES`（语言和主题偏好，默认 `~/.oh-my-cli/preferences.json`）
- `GH_TOKEN` 或 `GITHUB_TOKEN`（用于 `omc update` 检查）

各目标均支持对应的路径覆盖参数，例如 `--copilot-config <path>`、`--pi-settings <path>` 和 `--step-config <path>`。

Copilot CLI 会在下一次启动时读取 `providers.json`。Qwen Code 当前 preview 的 provider 配置也需要重启后生效。

各 CLI 的配置差异：

- Qwen Code 支持新版 `modelProviders` / `providerProtocol` 和旧版 `providers`；已有配置会保留，新增模型写入文件当前使用的 schema。
- Codex 使用 `model_providers`，API Key 通过 `env_key` 引用环境变量；当前版本仅支持 Responses API（`wire_api = "responses"`），并支持 `model_reasoning_effort`。
- Kimi Code 使用 `providers` / `models` 表，支持 `api_key_env`、`support_efforts` 和 `default_effort`。
- Pi 使用 `models.json` 注册自定义 provider/model，默认模型写入 `settings.json`；支持 `thinkingLevelMap`。
- Step Code 使用 `~/.stepcode/models.json` 注册自定义模型，默认模型写入 `config.toml`。
- Claude Code 使用 `settings.json` 的 `env.ANTHROPIC_BASE_URL`、`apiKeyHelper`、`model` 和 `effortLevel`；仅支持 Anthropic Messages 兼容网关。

## JSON 输出

所有支持 `--json` 的命令都使用稳定信封：

```json
{
  "ok": true,
  "data": {}
}
```

错误示例：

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

`details` 可选。输出不会包含 API 密钥；`--dry-run --json` 中的配置内容会递归脱敏。

## 安全说明

- 优先使用 `--api-key-env`，不要把密钥直接写进配置文件。
- `--api-key` 会把密钥以明文写入目标 CLI 的配置，仅建议用于一次性测试。
- `providers.json` 和 Qwen `settings.json` 都可能包含明文密钥，不要提交到仓库或分享。
- 工具不会调用模型 API，也不会验证密钥是否有效；它只写入目标 CLI 的配置。

## 开发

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

`npm run dist` 会为当前平台生成独立可执行文件到 `dist-bin/`。独立构建使用带完整 ICU 数据的 Node.js SEA 模式，使 Ink TUI 无需安装 Node.js 即可运行。Release 工作流会先运行完整检查，再交叉构建 Windows x64/arm64、Linux x64/arm64、macOS x64/arm64，生成 attestation 并发布到 GitHub Releases。Release 仅发布 GitHub 资产，不自动发布 npm。

贡献指南见 [CONTRIBUTING.md](CONTRIBUTING.md)，安全问题请按 [SECURITY.md](SECURITY.md) 私下报告，版本变更见 [CHANGELOG.md](CHANGELOG.md)。

Qwen Code adapter 支持新版 `modelProviders` 配置以及旧版 `providers` 配置。检测到 `modelProviders` 或 `$version: 4` 时，新增和删除操作使用新版 schema，同时保留已有的旧版 provider。

## 许可证

MIT
