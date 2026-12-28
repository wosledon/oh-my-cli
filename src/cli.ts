#!/usr/bin/env node
import { Command } from 'commander';
import packageJson from '../package.json' with { type: 'json' };
import { createBackup, listBackups, pruneBackups, restoreBackup } from './backup.js';
import { applyChangePlan, applyChangePlansWithRollback } from './change.js';
import { detectTargets } from './detect.js';
import { diagnoseModels } from './doctor.js';
import { OhMyCliError, fail } from './errors.js';
import { COPILOT_REASONING_EFFORTS, fetchModelsDev, findModel, findProvider, modelEffortLevels, modelHasVision } from './models-dev.js';
import { inferProtocol, resolveBaseUrl, validateProtocol } from './mapping.js';
import { copilotSettingsPath, piSettingsPath, qwenSettingsPath, stepConfigPath } from './paths.js';
import { TARGET_ADAPTERS, type TargetOptions } from './registry.js';
import { runTui } from './tui.js';
import { optionsForDetectedTarget } from './tui-form.js';
import { runUpdate } from './update.js';
import type { AddModelInput, ChangePlan, ConfiguredModel, Protocol, TargetId } from './types.js';
import {
  credentialLabel,
  defaultApiKeyEnvName,
  parseBoolean,
  parsePositiveInt,
  readJsonFile,
  redactText,
  redactValue,
  validateEnvName,
  validateHttpUrl,
} from './util.js';

const MODELS_DEV_URL = process.env.OH_MY_CLI_MODELS_DEV_URL ?? 'https://models.dev/api.json';

function targetOptionsFrom(options: Record<string, unknown>): TargetOptions {
  return {
    copilotConfig: options.copilotConfig as string | undefined,
    qwenSettings: options.qwenSettings as string | undefined,
    codexConfig: options.codexConfig as string | undefined,
    kimiConfig: options.kimiConfig as string | undefined,
    piModels: options.piModels as string | undefined,
    piSettings: options.piSettings as string | undefined,
    stepModels: options.stepModels as string | undefined,
    stepConfig: options.stepConfig as string | undefined,
    claudeSettings: options.claudeSettings as string | undefined,
  };
}

function withTargetOptions(command: Command): Command {
  return command
    .option('--copilot-config <path>', 'Override Copilot providers.json path')
    .option('--qwen-settings <path>', 'Override Qwen settings.json path')
    .option('--codex-config <path>', 'Override Codex config.toml path')
    .option('--kimi-config <path>', 'Override Kimi Code config.toml path')
    .option('--pi-models <path>', 'Override Pi models.json path')
    .option('--pi-settings <path>', 'Override Pi settings.json path')
    .option('--step-models <path>', 'Override Step Code models.json path')
    .option('--step-config <path>', 'Override Step Code config.toml path')
    .option('--claude-settings <path>', 'Override Claude Code settings.json path');
}

function applyPlan(plan: ChangePlan, dryRun: boolean): void {
  if (dryRun) applyChangePlan(plan, true);
  else applyChangePlansWithRollback([() => plan]);
}

function emitJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function emitError(error: unknown, json: boolean): void {
  if (json) {
    if (error instanceof OhMyCliError) {
      emitJson({ ok: false, error: { code: error.code, message: error.message, details: error.details } });
    } else {
      emitJson({ ok: false, error: { code: 'internal_error', message: error instanceof Error ? error.message : String(error) } });
    }
  } else if (error instanceof OhMyCliError) {
    process.stderr.write(`Error [${error.code}]: ${error.message}\n`);
  } else {
    process.stderr.write(`Error: ${error instanceof Error ? error.message : String(error)}\n`);
  }
  if (process.env.OH_MY_CLI_DEBUG === '1' || program.opts().debug) {
    const details = error instanceof Error ? (error.stack ?? error.message) : String(error);
    process.stderr.write(`${redactText(details)}\n`);
  }
  process.exitCode = 1;
}

function printWarnings(warnings: string[]): void {
  for (const warning of warnings) process.stdout.write(`Warning: ${warning}\n`);
}

function printPlan(plan: ChangePlan, dryRun: boolean): void {
  process.stdout.write(`${dryRun ? 'Dry run' : 'Applied'}: ${plan.target} ${plan.action}\n`);
  if (plan.selector) process.stdout.write(`Selector: ${plan.selector}\n`);
  for (const change of plan.changes) {
    if (change.kind === 'json' || change.kind === 'text') {
      process.stdout.write(`${dryRun ? 'Would write' : 'Wrote'} ${change.path}\n`);
    } else if (change.kind === 'jsonc-set-many') {
      for (const set of change.sets) {
        const value = redactValue(set.value, String(set.setPath[set.setPath.length - 1] ?? ''));
        process.stdout.write(`${dryRun ? 'Would set' : 'Set'} ${change.path} ${set.setPath.join('.')} = ${JSON.stringify(value)}\n`);
      }
    } else {
      const value = redactValue(change.value, String(change.setPath[change.setPath.length - 1] ?? ''));
      process.stdout.write(`${dryRun ? 'Would set' : 'Set'} ${change.path} ${change.setPath.join('.')} = ${JSON.stringify(value)}\n`);
    }
  }
  printWarnings(plan.warnings);
}

function printPlanJson(plan: ChangePlan, dryRun: boolean): void {
  emitJson({
    ok: true,
    data: {
      target: plan.target,
      action: plan.action,
      selector: plan.selector,
      dryRun,
      warnings: plan.warnings,
      changes: plan.changes.map((change) =>
        change.kind === 'json'
          ? { kind: 'json', path: change.path, after: redactValue(change.after) }
          : change.kind === 'text'
            ? { kind: 'text', path: change.path, after: redactText(change.after) }
            : change.kind === 'jsonc-set-many'
              ? {
                  kind: 'jsonc-set-many',
                  path: change.path,
                  sets: change.sets.map((set) => ({
                    setPath: set.setPath,
                    value: redactValue(set.value, String(set.setPath[set.setPath.length - 1] ?? '')),
                  })),
                }
              : {
                  kind: 'jsonc-set',
                  path: change.path,
                  setPath: change.setPath,
                  value: redactValue(change.value, String(change.setPath[change.setPath.length - 1] ?? '')),
                },
      ),
    },
  });
}

function printModels(models: ConfiguredModel[], json: boolean): void {
  if (json) {
    emitJson({ ok: true, data: models });
    return;
  }
  if (models.length === 0) {
    process.stdout.write('No models configured.\n');
    return;
  }
  process.stdout.write('PROVIDER\tMODEL\tSELECTOR\tPROTOCOL\tVISION\tTOOLS\tCREDENTIAL\n');
  for (const model of models) {
    process.stdout.write(
      [
        model.provider,
        model.model,
        model.selector,
        model.protocol,
        model.vision ? 'yes' : 'no',
        model.tools ? 'yes' : 'no',
        model.credentialEnv ?? model.credential,
      ].join('\t') + '\n',
    );
  }
}

async function runDoctor(json: boolean, options: TargetOptions = {}): Promise<void> {
  const targets = await detectTargets(options);
  const issues = targets.flatMap((entry) => {
    try {
      return diagnoseModels(entry.target, TARGET_ADAPTERS[entry.target].list(optionsForDetectedTarget(options, entry)));
    } catch (error) {
      return [{ target: entry.target, severity: 'error' as const, message: error instanceof Error ? error.message : String(error) }];
    }
  });
  const ok = targets.every((target) => target.installed && target.configValid) && !issues.some((issue) => issue.severity === 'error');
  if (json) {
    emitJson({ ok, data: { targets, issues } });
    return;
  }
  for (const target of targets) {
    process.stdout.write(
      `${String(target.target).toUpperCase()}: ${target.installed ? `installed (${target.version})` : 'not found'}; config ${target.configValid ? 'valid' : 'invalid or missing'} (${target.configPath}); models ${target.modelCount}\n`,
    );
    if (target.error) process.stdout.write(`  Error: ${target.error}\n`);
  }
  for (const issue of issues) process.stdout.write(`${issue.severity.toUpperCase()} ${issue.target}: ${issue.message}\n`);
  if (!ok) process.exitCode = 1;
}

function addCommand(): void {
  const command = program
    .command('add')
    .description('Add a model to a local coding CLI')
    .requiredOption('--target <target>', 'Target CLI', Object.keys(TARGET_ADAPTERS).join('|'))
    .option('--source <source>', 'Configuration source', 'models.dev')
    .requiredOption('--provider <id>', 'models.dev provider ID or manual provider ID')
    .option('--provider-name <name>', 'Override the local provider name/key')
    .option('--provider-display-name <name>', 'Display name for the provider')
    .requiredOption('--model <id>', 'Model ID')
    .option('--alias <id>', 'Local model alias (Copilot only)')
    .option('--display-name <name>', 'Display name for the model')
    .option('--base-url <url>', 'Override or provide the API base URL')
    .option('--protocol <protocol>', 'Override or provide the wire protocol')
    .option('--wire-api <api>', 'OpenAI API format: completions or responses')
    .option('--api-key <key>', 'Inline API key (stored in config; prefer --api-key-env)')
    .option('--api-key-env <name>', 'Environment variable containing the API key')
    .option('--no-auth', 'Configure an unauthenticated provider')
    .option('--context-window <tokens>', 'Override context window size')
    .option('--output-limit <tokens>', 'Override output token limit')
    .option('--vision <true|false>', 'Override vision support')
    .option('--tools <true|false>', 'Override tool-calling support')
    .option('--reasoning <true|false>', 'Override reasoning support')
    .option('--reasoning-effort <level>', 'Set the default reasoning effort for supported targets')
    .option('--allow-unsupported-model', 'Allow models not marked as supporting tool calls')
    .option('--set-default', 'Also select the model as the target CLI default')
    .option('--dry-run', 'Show planned changes without writing files')
    .option('--json', 'Print machine-readable JSON')
    .option('--refresh', 'Bypass the cached models.dev catalog');
  withTargetOptions(command);

  command.action(async (options) => {
    const json = Boolean(options.json);
    const dryRun = Boolean(options.dryRun);
    const target = options.target as TargetId;
    if (!(target in TARGET_ADAPTERS)) {
      fail('invalid_target', `--target must be one of: ${Object.keys(TARGET_ADAPTERS).join(', ')}.`);
    }
    if (options.source !== 'models.dev' && options.source !== 'manual') {
      fail('invalid_source', '--source must be "models.dev" or "manual".');
    }

    let provider: import('./types.js').ModelsDevProvider | undefined;
    let model: import('./types.js').ModelsDevModel | undefined;
    if (options.source === 'models.dev') {
      try {
        const catalog = await fetchModelsDev(MODELS_DEV_URL, { refresh: Boolean(options.refresh) });
        provider = findProvider(catalog, options.provider);
        model = findModel(provider, options.model);
      } catch (error) {
        fail('models_dev_error', error instanceof Error ? error.message : String(error));
      }
      if (model.tool_call === false && !options.allowUnsupportedModel) {
        fail(
          'model_unsupported',
          `Model "${options.model}" is not marked as supporting tool calls. Choose a coding model or pass --allow-unsupported-model.`,
        );
      }
    }

    const protocol =
      (options.protocol as Protocol | undefined) ??
      (provider ? inferProtocol(provider, target, options.wireApi as 'completions' | 'responses' | undefined) : undefined);
    if (!protocol) {
      fail('missing_protocol', 'Manual configuration requires --protocol openai, anthropic, gemini, google, or azure.');
    }
    validateProtocol(target, protocol);

    let baseUrl = options.baseUrl;
    if (!baseUrl && provider) {
      try {
        baseUrl = resolveBaseUrl(provider, target, protocol);
      } catch (error) {
        fail('missing_base_url', error instanceof Error ? error.message : String(error));
      }
    }
    if (!baseUrl) {
      fail('missing_base_url', 'Manual configuration requires --base-url.');
    }
    baseUrl = validateHttpUrl(baseUrl);

    if (options.wireApi !== undefined && options.wireApi !== 'completions' && options.wireApi !== 'responses') {
      fail('invalid_wire_api', '--wire-api must be "completions" or "responses".');
    }

    let credential: AddModelInput['credential'];
    if (options.apiKey && options.apiKeyEnv) {
      fail('conflicting_credentials', 'Use only one of --api-key and --api-key-env.');
    }
    if (options.apiKeyEnv) {
      credential = {
        kind: 'env',
        explicit: true,
        envName: validateEnvName(options.apiKeyEnv),
      };
    } else if (options.apiKey) {
      credential = { kind: 'inline', explicit: true, value: options.apiKey };
    } else if (options.auth === false) {
      credential = { kind: 'none', explicit: true };
    } else if (provider?.env?.[0]) {
      const providerEnv = provider.env[0];
      const envName =
        /^[A-Z_][A-Z0-9_]*$/.test(providerEnv) && process.env[providerEnv]
          ? providerEnv
          : validateEnvName(defaultApiKeyEnvName(provider.id));
      credential = {
        kind: 'env',
        explicit: false,
        envName,
      };
    } else {
      credential = { kind: 'none', explicit: false };
    }

    if (target === 'qwen' && credential.kind === 'env' && credential.envName) {
      const settings = readJsonFile(qwenSettingsPath(options.qwenSettings), { createMissing: true });
      const envBlock = settings.env;
      const available = Boolean(
        process.env[credential.envName] ||
          (envBlock &&
            typeof envBlock === 'object' &&
            !Array.isArray(envBlock) &&
            (envBlock as Record<string, unknown>)[credential.envName]),
      );
      if (!available) {
        fail('missing_env', `Environment variable ${credential.envName} is not set. Set it before adding this model to Qwen Code.`);
      }
    }

    const reasoningEffort =
      (options.reasoningEffort as string | undefined) ??
      (target === 'copilot' && options.source === 'manual' && options.reasoning === undefined ? 'low' : undefined);
    const catalogEfforts = model ? modelEffortLevels(model) : [];
    if (options.reasoning === 'false' && reasoningEffort) {
      fail('conflicting_reasoning', '--reasoning false cannot be combined with --reasoning-effort.');
    }
    if (reasoningEffort) {
      if (model && catalogEfforts.length === 0) {
        fail('unsupported_reasoning_effort', `Model "${options.model}" does not declare reasoning effort levels in models.dev.`);
      }
      const allowed = model ? catalogEfforts : [...COPILOT_REASONING_EFFORTS];
      if (allowed.length > 0 && !allowed.includes(reasoningEffort)) {
        fail('invalid_reasoning_effort', `Model "${options.model}" supports reasoning effort: ${allowed.join(', ')}.`);
      }
    }
    const reasoning =
      parseBoolean(options.reasoning, '--reasoning') ??
      (model ? (model.reasoning ?? catalogEfforts.length > 0) : target === 'copilot' || Boolean(reasoningEffort));

    const input: AddModelInput = {
      target,
      provider: options.provider,
      providerName: options.providerName,
      providerDisplayName: options.providerDisplayName ?? provider?.name,
      model: options.model,
      alias: options.alias,
      displayName: options.displayName ?? model?.name,
      baseUrl,
      protocol,
      wireApi: options.wireApi as 'completions' | 'responses' | undefined,
      credential,
      contextWindow: parsePositiveInt(options.contextWindow, '--context-window') ?? (model?.limit?.context || undefined),
      outputLimit: parsePositiveInt(options.outputLimit, '--output-limit') ?? (model?.limit?.output || undefined),
      vision: parseBoolean(options.vision, '--vision') ?? (model ? modelHasVision(model) : undefined),
      tools: parseBoolean(options.tools, '--tools') ?? (model ? (model.tool_call ?? true) : undefined),
      reasoning,
      reasoningEffort,
      reasoningEfforts: model
        ? modelEffortLevels(model)
        : target === 'copilot'
          ? [...COPILOT_REASONING_EFFORTS]
          : reasoningEffort
            ? [reasoningEffort]
            : undefined,
      setDefault: Boolean(options.setDefault),
    };

    const plan = TARGET_ADAPTERS[target].add(input, targetOptionsFrom(options));

    if (!json) process.stdout.write(`Credential: ${credentialLabel(credential)}\n`);
    applyPlan(plan, dryRun);
    if (json) printPlanJson(plan, dryRun);
    else printPlan(plan, dryRun);
  });
}

function listCommand(): void {
  const command = program
    .command('list')
    .description('List models configured for a local CLI')
    .requiredOption('--target <target>', 'Target CLI', Object.keys(TARGET_ADAPTERS).join('|'))
    .option('--json', 'Print machine-readable JSON');
  withTargetOptions(command).action((options) => {
    const target = options.target as TargetId;
    if (!(target in TARGET_ADAPTERS)) fail('invalid_target', `Unknown target: ${target}.`);
    const models = TARGET_ADAPTERS[target].list(targetOptionsFrom(options));
    printModels(models, Boolean(options.json));
  });
}

function removeCommand(): void {
  const command = program
    .command('remove')
    .description('Remove a configured model')
    .requiredOption('--target <target>', 'Target CLI', Object.keys(TARGET_ADAPTERS).join('|'))
    .requiredOption('--provider <name>', 'Local provider name/key')
    .requiredOption('--model <id>', 'Model ID')
    .option('--remove-provider', 'Remove the provider when it has no remaining models')
    .option('--dry-run', 'Show planned changes without writing files')
    .option('--json', 'Print machine-readable JSON');
  withTargetOptions(command).action((options) => {
    const json = Boolean(options.json);
    const dryRun = Boolean(options.dryRun);
    const target = options.target as TargetId;
    if (!(target in TARGET_ADAPTERS)) fail('invalid_target', `Unknown target: ${target}.`);
    const plan = TARGET_ADAPTERS[target].remove(
      options.provider,
      options.model,
      Boolean(options.removeProvider),
      targetOptionsFrom(options),
    );
    applyPlan(plan, dryRun);
    if (json) printPlanJson(plan, dryRun);
    else printPlan(plan, dryRun);
  });
}

function targetFiles(target: TargetId, options: TargetOptions): string[] {
  const files = [TARGET_ADAPTERS[target].configPath(options)];
  if (target === 'copilot') files.push(copilotSettingsPath());
  if (target === 'pi') files.push(piSettingsPath(options.piSettings));
  if (target === 'step') files.push(stepConfigPath(options.stepConfig));
  return [...new Set(files)];
}

function backupCommand(): void {
  withTargetOptions(program.command('backup').description('Back up target CLI configuration files'))
    .option('--target <target>', 'Only back up one target CLI')
    .option('--json', 'Print machine-readable JSON')
    .action((options) => {
      const targets = options.target ? [options.target as TargetId] : (Object.keys(TARGET_ADAPTERS) as TargetId[]);
      if (targets.some((target) => !(target in TARGET_ADAPTERS))) fail('invalid_target', `Unknown target: ${options.target}.`);
      const targetOptions = targetOptionsFrom(options);
      const manifest = createBackup(targets.flatMap((target) => targetFiles(target, targetOptions)));
      if (options.json) emitJson({ ok: true, data: manifest });
      else {
        process.stdout.write(`Backup: ${manifest.id}\n`);
        for (const file of manifest.files) process.stdout.write(`${file.existed ? 'Saved' : 'Missing'} ${file.path}\n`);
      }
    });
}

function backupsCommand(): void {
  const command = program
    .command('backups')
    .description('List configuration backups')
    .option('--json', 'Print machine-readable JSON')
    .action((options) => {
      const backups = listBackups();
      if (options.json) emitJson({ ok: true, data: backups });
      else if (backups.length === 0) process.stdout.write('No backups found.\n');
      else for (const backup of backups) process.stdout.write(`${backup.id}\t${backup.createdAt}\t${backup.files.length} files\n`);
    });
  command
    .command('prune')
    .description('Delete old configuration backups')
    .option('--keep <count>', 'Number of backups to retain', '20')
    .option('--json', 'Print machine-readable JSON')
    .action((options) => {
      const keep = Number(options.keep);
      if (!Number.isSafeInteger(keep) || keep < 0) fail('invalid_number', '--keep must be a non-negative integer.');
      const removed = pruneBackups(keep);
      if (options.json) emitJson({ ok: true, data: { removed, remaining: listBackups().length } });
      else process.stdout.write(`Removed ${removed.length} backups; ${listBackups().length} remain.\n`);
    });
}

function restoreCommand(): void {
  program
    .command('restore <id>')
    .description('Restore a configuration backup')
    .option('--dry-run', 'Show the backup without restoring it')
    .option('--json', 'Print machine-readable JSON')
    .action((id, options) => {
      const existing = listBackups().find((backup) => backup.id === id);
      if (!existing) fail('backup_not_found', `Backup not found: ${id}.`);
      const manifest = options.dryRun ? existing : restoreBackup(id);
      if (options.json) emitJson({ ok: true, data: { ...manifest, dryRun: Boolean(options.dryRun), restored: !options.dryRun } });
      else {
        process.stdout.write(`${options.dryRun ? 'Would restore' : 'Restored'} backup ${id}\n`);
        for (const file of manifest.files) process.stdout.write(`${file.existed ? 'Restore' : 'Remove'} ${file.path}\n`);
      }
    });
}

function providersCommand(): void {
  program
    .command('providers')
    .description('List providers from models.dev')
    .option('--search <text>', 'Filter by ID or name')
    .option('--limit <count>', 'Maximum results (default 50, max 500)')
    .option('--refresh', 'Bypass the cached models.dev catalog')
    .option('--json', 'Print machine-readable JSON')
    .action(async (options) => {
      const limit = parsePositiveInt(options.limit, '--limit') ?? 50;
      if (limit > 500) fail('invalid_number', '--limit must not exceed 500.');
      const catalog = await fetchModelsDev(MODELS_DEV_URL, { refresh: Boolean(options.refresh) });
      const search = options.search?.toLowerCase();
      const providers = catalog.providers.filter(
        (provider) => !search || provider.id.toLowerCase().includes(search) || provider.name.toLowerCase().includes(search),
      );
      const data = providers.slice(0, limit).map((provider) => ({
        id: provider.id,
        name: provider.name,
        env: provider.env ?? [],
        api: provider.api,
        modelCount: Object.keys(provider.models).length,
      }));
      if (options.json) {
        emitJson({ ok: true, data });
        return;
      }
      process.stdout.write('ID\tNAME\tMODELS\tAPI\tENV\n');
      for (const provider of data) {
        process.stdout.write(
          `${provider.id}\t${provider.name}\t${provider.modelCount}\t${provider.api ?? '-'}\t${provider.env.join(',') || '-'}\n`,
        );
      }
    });
}

function modelsCommand(): void {
  program
    .command('models <provider>')
    .description('List models for a models.dev provider')
    .option('--search <text>', 'Filter by model ID or name')
    .option('--tool-call-only', 'Only show models marked as supporting tool calls')
    .option('--limit <count>', 'Maximum results (default 100, max 1000)')
    .option('--refresh', 'Bypass the cached models.dev catalog')
    .option('--json', 'Print machine-readable JSON')
    .action(async (providerId, options) => {
      const limit = parsePositiveInt(options.limit, '--limit') ?? 100;
      if (limit > 1000) fail('invalid_number', '--limit must not exceed 1000.');
      const catalog = await fetchModelsDev(MODELS_DEV_URL, { refresh: Boolean(options.refresh) });
      const provider = findProvider(catalog, providerId);
      const search = options.search?.toLowerCase();
      const models = Object.values(provider.models).filter(
        (model) =>
          (!options.toolCallOnly || model.tool_call === true) &&
          (!search || model.id.toLowerCase().includes(search) || model.name.toLowerCase().includes(search)),
      );
      const data = models.slice(0, limit).map((model) => ({
        id: model.id,
        name: model.name,
        toolCall: model.tool_call ?? null,
        vision: modelHasVision(model),
        reasoning: model.reasoning ?? false,
        contextWindow: model.limit?.context,
        outputLimit: model.limit?.output,
      }));
      if (options.json) {
        emitJson({ ok: true, data });
        return;
      }
      process.stdout.write('MODEL\tTOOLS\tVISION\tREASONING\tCONTEXT\tOUTPUT\n');
      for (const model of data) {
        process.stdout.write(
          `${model.id}\t${model.toolCall ?? '?'}\t${model.vision ? 'yes' : 'no'}\t${model.reasoning ? 'yes' : 'no'}\t${model.contextWindow ?? '-'}\t${model.outputLimit ?? '-'}\n`,
        );
      }
    });
}

function updateCommand(): void {
  program
    .command('update')
    .description('Update oh-my-cli to the latest release')
    .option('--check', 'Check for a newer release without installing it')
    .option('--json', 'Print machine-readable JSON')
    .action(async (options) => {
      const result = await runUpdate(packageJson.version, { check: Boolean(options.check) });
      if (options.json) {
        emitJson({ ok: true, data: result });
        return;
      }
      if (!result.updateAvailable) {
        process.stdout.write(`oh-my-cli ${result.currentVersion} is up to date.\n`);
      } else if (options.check) {
        process.stdout.write(`Update available: ${result.currentVersion} -> ${result.targetVersion}\nRun: omc update\n`);
      } else {
        process.stdout.write(`Updated oh-my-cli: ${result.currentVersion} -> ${result.targetVersion}\n`);
      }
    });
}

const program = new Command();
program
  .name('omc')
  .version(packageJson.version)
  .option('--debug', 'Print redacted diagnostic details on errors')
  .option('--lang <en|zh>', 'Set the interactive UI language')
  .option('--theme <name>', 'Set the TUI theme: dark, light, high-contrast, or none')
  .description('Interactive TUI and CLI for adding models to local coding CLIs')
  .showHelpAfterError()
  .hook('preAction', (command) => {
    const locale = command.optsWithGlobals().lang as string | undefined;
    if (locale !== undefined && locale !== 'en' && locale !== 'zh') fail('invalid_locale', '--lang must be "en" or "zh".');
    if (locale) process.env.OH_MY_CLI_LANG = locale;
    const theme = command.optsWithGlobals().theme as string | undefined;
    if (theme !== undefined && !['dark', 'light', 'high-contrast', 'none'].includes(theme)) {
      fail('invalid_theme', '--theme must be dark, light, high-contrast, or none.');
    }
    if (theme) process.env.OH_MY_CLI_THEME = theme;
  });

withTargetOptions(
  program.command('doctor').description('Check target CLIs and configuration files').option('--json', 'Print machine-readable JSON'),
).action(async (options) => {
  await runDoctor(Boolean(options.json), targetOptionsFrom(options));
});
withTargetOptions(program.command('tui').description('Launch the interactive terminal UI (default command)')).action(async (options) => {
  await runTui(targetOptionsFrom(options));
});
addCommand();
listCommand();
removeCommand();
backupCommand();
backupsCommand();
restoreCommand();
providersCommand();
modelsCommand();
updateCommand();

if (process.argv.length <= 2) {
  process.argv.push('tui');
}

program.parseAsync(process.argv).catch((error) => {
  emitError(error, process.argv.includes('--json'));
});
