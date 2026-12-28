import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text, render, useApp, useInput, useStdin, useWindowSize } from 'ink';
import Spinner from 'ink-spinner';
import TextInput from 'ink-text-input';
import { applyChangePlan } from './change.js';
import { detectTargets, type TargetStatus } from './detect.js';
import { OhMyCliError } from './errors.js';
import { fetchModelsDev, modelEffortLevels, modelHasVision, type ModelsDevCatalog } from './models-dev.js';
import { TARGET_ADAPTERS, type TargetOptions } from './registry.js';
import { targetMetadata } from './targets.js';
import { RegisteredModelsSummary, SearchPicker } from './tui-components.js';
import {
  compactPath,
  credentialFocusIndex,
  defaultForm,
  optionsForDetectedTarget,
  previewRegisteredEntries,
  validateForm,
  visibleFieldsFor,
  type Field,
  type FormValues,
  type RegisteredDeleteTarget,
  type Step,
} from './tui-form.js';
import { useMouseInput } from './tui-mouse.js';
import { theme, type MouseAreaMetrics } from './tui-theme.js';
import {
  HorizontalChoice,
  KeyHint,
  MouseArea,
  MouseRegistryContext,
  Panel,
  ScrollView,
  SummaryRow,
  WheelContext,
} from './tui-ui.js';
import type { AddModelInput, ConfiguredModel, ModelsDevProvider, Protocol, TargetId } from './types.js';
import { credentialLabel, parseBoolean, parsePositiveInt, slugify } from './util.js';

export function TuiApp({
  options,
  detector,
  catalogLoader,
}: {
  options: TargetOptions;
  detector?: typeof detectTargets;
  catalogLoader?: typeof fetchModelsDev;
}) {
  const { exit } = useApp();
  const { stdin } = useStdin();
  const { columns, rows } = useWindowSize();
  const mouseRegistry = useRef(new Map<string, MouseAreaMetrics>());
  const wheelScroll = useRef<((delta: number) => void) | null>(null);
  const suppressTextChange = useRef(false);
  const [step, setStep] = useState<Step>('welcome');
  const [target, setTarget] = useState<TargetId>('copilot');
  const [detectedTargets, setDetectedTargets] = useState<TargetStatus[]>([]);
  const detectedTargetsRef = useRef<TargetStatus[]>([]);
  const [detecting, setDetecting] = useState(true);
  const [registeredModels, setRegisteredModels] = useState<ConfiguredModel[]>([]);
  const [registeredError, setRegisteredError] = useState<string>();
  const [manageSearch, setManageSearch] = useState('');
  const [manageCursor, setManageCursor] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<RegisteredDeleteTarget>();
  const [manageMessage, setManageMessage] = useState<string>();
  const [source, setSource] = useState<'models.dev' | 'manual'>('models.dev');
  const [sourceFocus, setSourceFocus] = useState<'source' | 'registered'>('source');
  const [registeredCursor, setRegisteredCursor] = useState(0);
  const [catalog, setCatalog] = useState<ModelsDevCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [providerSearch, setProviderSearch] = useState('');
  const [providerCursor, setProviderCursor] = useState(0);
  const [provider, setProvider] = useState<ModelsDevProvider>();
  const [modelSearch, setModelSearch] = useState('');
  const [modelCursor, setModelCursor] = useState(0);
  const [selectedModelIds, setSelectedModelIds] = useState<string[]>([]);
  const [modelId, setModelId] = useState<string>();
  const [form, setForm] = useState<FormValues>(() => defaultForm('copilot'));
  const [fieldIndex, setFieldIndex] = useState(0);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [formError, setFormError] = useState<string>();
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<string>();
  const [tuiError, setTuiError] = useState<string>();
  const [errorReturnStep, setErrorReturnStep] = useState<'review' | 'manage'>('review');
  const [actionCursor, setActionCursor] = useState(0);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setLoadError(undefined);
    try {
      setCatalog(await (catalogLoader ?? fetchModelsDev)());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRegisteredModels = useCallback((value: TargetId = target) => {
    const entry = detectedTargetsRef.current.find((item) => item.target === value);
    const listOptions = optionsForDetectedTarget(options, entry);
    try {
      const models = TARGET_ADAPTERS[value].list(listOptions);
      setRegisteredModels(models);
      setRegisteredError(undefined);
      setDetectedTargets((current) => current.map((item) => item.target === value
        ? { ...item, modelCount: models.length, configValid: true, error: undefined }
        : item));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setRegisteredModels([]);
      setRegisteredError(message);
      setDetectedTargets((current) => current.map((item) => item.target === value
        ? { ...item, configValid: false, error: message }
        : item));
    }
  }, [options, target]);

  useEffect(() => {
    if (step === 'provider' && source === 'models.dev' && !catalog) void loadCatalog();
  }, [step, source, catalog, loadCatalog, catalogLoader]);

  useEffect(() => {
    if (!detecting) loadRegisteredModels(target);
  }, [detecting, target, loadRegisteredModels]);

  useEffect(() => {
    setActionCursor(step === 'delete-confirm' ? 1 : 0);
  }, [step]);

  useEffect(() => {
    if (step !== 'config') suppressTextChange.current = false;
  }, [step]);

  useEffect(() => {
    setSourceFocus('source');
    setRegisteredCursor(0);
  }, [target, step]);

  useMouseInput(stdin as NodeJS.ReadStream & { read: () => unknown }, mouseRegistry, wheelScroll);

  useEffect(() => {
    let active = true;
    void (detector ?? detectTargets)(options).then((targets) => {
      if (!active) return;
      detectedTargetsRef.current = targets;
      setDetectedTargets(targets);
      setDetecting(false);
      const initialTarget = targets.find((entry) => entry.installed) ?? targets[0];
      if (initialTarget && step === 'welcome') {
        setTarget(initialTarget.target);
        setForm(defaultForm(initialTarget.target));
        setStep('source');
      }
    });
    return () => { active = false; };
  }, [options, detector]);

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      exit();
      return;
    }
    if ((step === 'welcome' || step === 'source') && input === 'q') {
      exit();
      return;
    }
    if (step === 'done') {
      if (input === 'q') {
        exit();
      } else if (key.escape) {
        continueAfterSuccess(false);
      } else if (key.upArrow || input === 'k') {
        setActionCursor((current) => Math.max(0, current - 1));
      } else if (key.downArrow || input === 'j') {
        const actionCount = nextTarget() !== target ? 3 : 2;
        setActionCursor((current) => Math.min(actionCount - 1, current + 1));
      } else if (input === 'a') {
        continueAfterSuccess(false);
      } else if (key.return) {
        activateDoneAction();
      }
      return;
    }
    if (step === 'error') {
      if (input === 'q') {
        exit();
      } else if (key.escape || input === 'b') {
        returnFromError();
      } else if (key.upArrow || input === 'k') {
        setActionCursor((current) => Math.max(0, current - 1));
      } else if (key.downArrow || input === 'j') {
        setActionCursor((current) => Math.min(1, current + 1));
      } else if (key.return) {
        if (actionCursor === 0) returnFromError();
        else exit();
      }
      return;
    }
    if (step === 'delete-confirm') {
      if (working) return;
      if (key.escape || input === 'n') {
        setPendingDelete(undefined);
        setStep('manage');
        return;
      }
      if (key.upArrow || input === 'k') {
        setActionCursor((current) => Math.max(0, current - 1));
        return;
      }
      if (key.downArrow || input === 'j') {
        setActionCursor((current) => Math.min(1, current + 1));
        return;
      }
      if (input === 'y' || (key.return && actionCursor === 0)) {
        void confirmDelete();
      } else if (key.return) {
        setPendingDelete(undefined);
        setStep('manage');
      }
      return;
    }
    if (step === 'source') {
      const hasRegisteredModels = registeredKeyboardEntries.length > 0;
      if (input === 'm' && hasRegisteredModels) {
        openRegisteredManage();
        return;
      }
      if (key.tab && hasRegisteredModels) {
        setSourceFocus((current) => current === 'source' ? 'registered' : 'source');
        return;
      }
      if (key.leftArrow || key.rightArrow) {
        const direction = key.leftArrow ? -1 : 1;
        const currentIndex = detectedTargets.findIndex((entry) => entry.target === target);
        const next = detectedTargets[(currentIndex + direction + detectedTargets.length) % detectedTargets.length];
        if (next) chooseTarget(next.target);
        return;
      }
      if (sourceFocus === 'registered') {
        if (key.upArrow || input === 'k') {
          setRegisteredCursor((current) => Math.max(0, current - 1));
        } else if (key.downArrow || input === 'j') {
          setRegisteredCursor((current) => Math.min(registeredKeyboardEntries.length, current + 1));
        } else if (key.return) {
          const entry = registeredKeyboardEntries[registeredCursor];
          if (entry) requestDelete(entry);
          else openRegisteredManage();
        } else if (input === '1' || input === '2') {
          setSource(input === '1' ? 'manual' : 'models.dev');
          setSourceFocus('source');
        }
        return;
      }
      if (input === '1') setSource('manual');
      if (input === '2') setSource('models.dev');
      if (key.upArrow || input === 'k') {
        setSource((current) => current === 'models.dev' ? 'manual' : 'models.dev');
      }
      if (key.downArrow || input === 'j') {
        setSource((current) => current === 'manual' ? 'models.dev' : 'manual');
      }
      if (key.return) {
        continueFromSource();
      }
    } else if (step === 'config') {
      const fields = visibleFieldsFor(target, form, advancedOpen, source, reasoningEfforts);
      const field = fields[fieldIndex];
      if (!field) return;
      if (key.escape) {
        goBackFromConfig();
        return;
      }
      if (key.upArrow || (key.tab && key.shift)) {
        const basicFieldCount = visibleFieldsFor(target, form, false, source, reasoningEfforts).length;
        if (advancedOpen && fieldIndex === basicFieldCount) {
          hideAdvancedFields();
        } else {
          setFieldIndex((current) => Math.max(0, current - 1));
        }
        return;
      }
      if (key.downArrow || key.tab) {
        if (fieldIndex === fields.length - 1 && !advancedOpen) {
          showAdvancedFields();
        } else {
          setFieldIndex((current) => Math.min(fields.length - 1, current + 1));
        }
        return;
      }
      if (field.choice && (key.leftArrow || key.rightArrow)) {
        cycleChoice(field, key.leftArrow ? -1 : 1);
        return;
      }
      if (key.ctrl && input === 's') {
        suppressTextChange.current = true;
        openReview();
        return;
      }
      if (key.return) {
        setFormError(undefined);
        if (fieldIndex < fields.length - 1) {
          setFieldIndex((current) => current + 1);
        } else {
          openReview();
        }
      }
    } else if (step === 'review') {
      if (key.upArrow || input === 'k') {
        setActionCursor((current) => Math.max(0, current - 1));
        return;
      }
      if (key.downArrow || input === 'j') {
        setActionCursor((current) => Math.min(1, current + 1));
        return;
      }
      if (key.escape || input === 'e') {
        editConfiguration();
        return;
      }
      if (key.return && !working) {
        if (actionCursor === 0) {
          if (!openReview()) return;
          void applyModels();
        } else {
          editConfiguration();
        }
      }
    }
  });

  const registeredGroups = useMemo(() => {
    const grouped = new Map<string, ConfiguredModel[]>();
    for (const model of registeredModels) {
      const current = grouped.get(model.provider) ?? [];
      current.push(model);
      grouped.set(model.provider, current);
    }
    return Array.from(grouped, ([provider, models]) => ({
      provider,
      displayName: models[0]?.providerDisplayName,
      models,
    }));
  }, [registeredModels]);

  const registeredKeyboardEntries = useMemo(() => previewRegisteredEntries(registeredModels), [registeredModels]);

  const manageEntries = useMemo(() => {
    const search = manageSearch.toLowerCase();
    return registeredGroups.flatMap((group) => {
      const providerMatches = !search ||
        group.provider.toLowerCase().includes(search) ||
        Boolean(group.displayName?.toLowerCase().includes(search));
      const models = group.models.filter((model) =>
        !search ||
        providerMatches ||
        model.model.toLowerCase().includes(search) ||
        Boolean(model.displayName?.toLowerCase().includes(search)),
      );
      if (!providerMatches && models.length === 0) return [];
      return [
        {
          id: `provider:${group.provider}`,
          kind: 'provider' as const,
          provider: group.provider,
          label: group.displayName ?? group.provider,
          hint: `${group.models.length} model${group.models.length === 1 ? '' : 's'} · enter to delete provider`,
        },
        ...models.map((model) => ({
          id: `model:${group.provider}/${model.model}`,
          kind: 'model' as const,
          provider: group.provider,
          model: model.model,
          label: model.displayName ?? model.model,
          hint: `${model.model} · ${model.protocol} · enter to delete model`,
        })),
      ];
    });
  }, [registeredGroups, manageSearch]);

  const manageItems = useMemo(() => manageEntries.map(({ id, label, hint }) => ({ id, label, hint })), [manageEntries]);
  const manageEntryById = useMemo(() => new Map(manageEntries.map((entry) => [entry.id, entry])), [manageEntries]);

  const providerItems = useMemo(() => {
    if (!catalog) return [];
    const search = providerSearch.toLowerCase();
    return catalog.providers
      .filter(
        (entry) =>
          !search ||
          entry.id.toLowerCase().includes(search) ||
          entry.name.toLowerCase().includes(search),
      )
      .slice(0, 500)
      .map((entry) => ({
        id: entry.id,
        label: entry.name,
        hint: `${Object.keys(entry.models).length} models · ${entry.api ?? 'no API URL'}`,
      }));
  }, [catalog, providerSearch]);

  const modelItems = useMemo(() => {
    if (!provider) return [];
    const search = modelSearch.toLowerCase();
    return Object.values(provider.models)
      .filter(
        (entry) =>
          (!search || entry.id.toLowerCase().includes(search) || entry.name.toLowerCase().includes(search)) &&
          entry.tool_call !== false,
      )
      .slice(0, 1000)
      .map((entry) => ({
        id: entry.id,
        label: entry.name,
        hint: `tools ${entry.tool_call ? 'yes' : '?'} · vision ${modelHasVision(entry) ? 'yes' : 'no'} · ctx ${entry.limit?.context ?? '?'}`,
      }));
  }, [provider, modelSearch]);

  const reasoningEfforts = useMemo(() => {
    if (target !== 'copilot') return [];
    if (source === 'manual') return ['low', 'medium', 'high', 'xhigh', 'max'];
    const lists = selectedModelIds
      .map((id) => modelEffortLevels(provider?.models[id] ?? { id, name: id }))
      .filter((levels) => levels.length > 0);
    if (lists.length === 0) return [];
    return lists.reduce((current, levels) => current.filter((level) => levels.includes(level)), lists[0]!);
  }, [target, source, selectedModelIds, provider]);

  function chooseTarget(value: TargetId) {
    setSourceFocus('source');
    setRegisteredCursor(0);
    setTarget(value);
    setForm(defaultForm(value));
    setFieldIndex(0);
    setAdvancedOpen(false);
    setFormError(undefined);
    setProvider(undefined);
    setProviderSearch('');
    setProviderCursor(0);
    setModelSearch('');
    setModelCursor(0);
    setSelectedModelIds([]);
    setModelId(undefined);
    setResult(undefined);
    loadRegisteredModels(value);
    setStep('source');
  }

  function nextTarget(): TargetId | undefined {
    const installed = detectedTargets.filter((entry) => entry.installed);
    const candidates = installed.length > 0 ? installed : detectedTargets;
    if (candidates.length === 0) return undefined;
    const currentIndex = candidates.findIndex((entry) => entry.target === target);
    return candidates[(currentIndex + 1 + candidates.length) % candidates.length]?.target;
  }

  function continueAfterSuccess(switchTarget: boolean) {
    const candidate = switchTarget ? nextTarget() : target;
    chooseTarget(candidate ?? target);
  }

  function activateDoneAction() {
    if (actionCursor === 0) {
      continueAfterSuccess(true);
    } else if (nextTarget() !== target && actionCursor === 1) {
      continueAfterSuccess(false);
    } else {
      exit();
    }
  }

  function returnFromError() {
    setTuiError(undefined);
    if (errorReturnStep === 'manage') setPendingDelete(undefined);
    setStep(errorReturnStep);
  }

  function continueFromSource() {
    setFormError(undefined);
    if (source === 'models.dev') {
      setProviderSearch('');
      setStep('provider');
    } else {
      setForm(defaultForm(target));
      setFieldIndex(0);
      setAdvancedOpen(false);
      setStep('config');
    }
  }

  function goBackFromConfig() {
    setFormError(undefined);
    setStep(source === 'models.dev' ? 'model' : 'source');
  }

  function openReview(): boolean {
    const error = validateForm(target, form, source);
    if (error) {
      setFormError(error);
      setStep('config');
      return false;
    }
    setFormError(undefined);
    setStep('review');
    return true;
  }

  function editConfiguration() {
    setFieldIndex(credentialFocusIndex(target, form, source));
    setAdvancedOpen(false);
    setFormError(undefined);
    setStep('config');
  }

  function cycleChoice(field: Field, direction: -1 | 1) {
    if (!field.choice?.length) return;
    setForm((current) => {
      const choices = field.choice!;
      const currentIndex = choices.indexOf(String(current[field.key]));
      const nextIndex = currentIndex < 0
        ? direction > 0 ? 0 : choices.length - 1
        : (currentIndex + direction + choices.length) % choices.length;
      return {
        ...current,
        [field.key]: choices[nextIndex],
        ...(field.key === 'credentialMode' ? { keepExistingCredential: false } : {}),
      };
    });
  }

  function showAdvancedFields() {
    const basicFields = visibleFieldsFor(target, form, false, source, reasoningEfforts);
    setAdvancedOpen(true);
    setFieldIndex(basicFields.length);
  }

  function hideAdvancedFields() {
    const basicFields = visibleFieldsFor(target, form, false, source, reasoningEfforts);
    setAdvancedOpen(false);
    setFieldIndex(Math.max(0, basicFields.length - 1));
  }

  function chooseProvider(item: { id: string }) {
    const selected = catalog?.providers.find((entry) => entry.id === item.id);
    if (!selected) return;
    setProvider(selected);
    setModelSearch('');
    setModelCursor(0);
    setSelectedModelIds([]);
    setStep('model');
  }

  function toggleModel(id: string) {
    setSelectedModelIds((current) => (
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    ));
  }

  function confirmModels(ids: string[]) {
    if (!provider) return;
    const ordered = Object.values(provider.models)
      .filter((model) => model.tool_call !== false)
      .map((model) => model.id)
      .filter((id) => ids.includes(id));
    const selected = ordered.length > 0 ? ordered : ids;
    setSelectedModelIds(selected);
    setModelId(selected[0] ?? '');
    const existing = registeredModels.find(
      (model) => model.provider === slugify(provider.id) || model.provider === provider.name,
    );
    const nextForm = defaultForm(target, provider, selected[0], existing);
    setForm(nextForm);
    setFieldIndex(credentialFocusIndex(target, nextForm, source));
    setAdvancedOpen(false);
    setFormError(undefined);
    setStep('config');
  }

  function openRegisteredManage() {
    setManageSearch('');
    setManageCursor(0);
    setManageMessage(undefined);
    setStep('manage');
  }

  function requestDelete(deleteTarget: RegisteredDeleteTarget) {
    setPendingDelete(deleteTarget);
    setManageMessage(undefined);
    setStep('delete-confirm');
  }

  async function confirmDelete() {
    if (!pendingDelete || working) return;
    setWorking(true);
    setTuiError(undefined);
    const detected = detectedTargetsRef.current.find((entry) => entry.target === target);
    const removeOptions = optionsForDetectedTarget(options, detected);
    try {
      if (pendingDelete.kind === 'model') {
        const providerModels = registeredModels.filter((model) => model.provider === pendingDelete.provider);
        const plan = TARGET_ADAPTERS[target].remove(
          pendingDelete.provider,
          pendingDelete.model!,
          providerModels.length === 1,
          removeOptions,
        );
        applyChangePlan(plan, false);
        setManageMessage(`Deleted model ${pendingDelete.provider}/${pendingDelete.model}.`);
      } else {
        const providerModels = registeredModels.filter((model) => model.provider === pendingDelete.provider);
        for (const [index, model] of providerModels.entries()) {
          const plan = TARGET_ADAPTERS[target].remove(
            pendingDelete.provider,
            model.model,
            index === providerModels.length - 1,
            removeOptions,
          );
          applyChangePlan(plan, false);
        }
        setManageMessage(`Deleted provider ${pendingDelete.provider} and ${providerModels.length} model${providerModels.length === 1 ? '' : 's'}.`);
      }
      loadRegisteredModels(target);
      setPendingDelete(undefined);
      setManageSearch('');
      setManageCursor(0);
      setStep('manage');
    } catch (error) {
      setTuiError(error instanceof Error ? error.message : String(error));
      setErrorReturnStep('manage');
      setStep('error');
    } finally {
      setWorking(false);
    }
  }

  async function applyModels() {
    setWorking(true);
    setTuiError(undefined);
    const results: string[] = [];
    try {
      const values = form;
      const credentialMode = values.credentialMode as 'env' | 'inline' | 'none';
      const explicit = !values.keepExistingCredential;
      const credential: AddModelInput['credential'] = credentialMode === 'env'
        ? { kind: 'env', explicit, envName: values.credentialValue.trim() }
        : credentialMode === 'inline'
          ? { kind: 'inline', explicit, value: values.inlineKey }
          : { kind: 'none', explicit };
      if (target === 'qwen' && !values.keepExistingCredential && credential.kind === 'env' && credential.envName && !process.env[credential.envName]) {
        throw new OhMyCliError(
          'missing_env',
          `Environment variable ${credential.envName} is not set. Set it before applying this model.`,
        );
      }
      const modelIds = source === 'models.dev' ? selectedModelIds : [values.modelId.trim()];
      const selectedEffort = reasoningEfforts.includes(values.reasoningEffort) ? values.reasoningEffort : undefined;
      const detected = detectedTargetsRef.current.find((entry) => entry.target === target);
      const applyOptions = optionsForDetectedTarget(options, detected);
      for (const [index, model] of modelIds.entries()) {
        const selectedModel = provider?.models[model];
        const input: AddModelInput = {
          target,
          provider: values.provider.trim(),
          providerDisplayName: values.providerDisplayName.trim() || undefined,
          model,
          displayName: source === 'models.dev' ? selectedModel?.name : values.modelDisplayName.trim() || undefined,
          baseUrl: values.baseUrl.trim(),
          protocol: values.protocol as Protocol,
          credential,
          contextWindow: source === 'models.dev'
            ? selectedModel?.limit?.context
            : values.contextWindow.trim() ? parsePositiveInt(values.contextWindow, 'Context window') : undefined,
          outputLimit: source === 'models.dev'
            ? selectedModel?.limit?.output
            : values.outputLimit.trim() ? parsePositiveInt(values.outputLimit, 'Output limit') : undefined,
          vision: source === 'models.dev' ? selectedModel ? modelHasVision(selectedModel) : undefined : parseBoolean(values.vision, 'Vision support'),
          tools: source === 'models.dev' ? selectedModel?.tool_call ?? true : parseBoolean(values.tools, 'Tool calling'),
          reasoning: source === 'models.dev' ? selectedModel?.reasoning : Boolean(selectedEffort),
          reasoningEffort: source === 'manual' || selectedModelIds.length === 1 ? selectedEffort : undefined,
          reasoningEfforts: source === 'models.dev'
            ? selectedModel ? modelEffortLevels(selectedModel) : undefined
            : selectedEffort ? [selectedEffort] : undefined,
          setDefault: index === 0 ? parseBoolean(values.setDefault, 'Set as default model') : false,
        };
        const plan = TARGET_ADAPTERS[target].add(input, applyOptions);
        applyChangePlan(plan, false);
        results.push(`${plan.selector}\n${plan.changes.map((change) => change.path).join('\n')}`);
      }
      setResult(results.join('\n\n'));
      loadRegisteredModels(target);
      setStep('done');
    } catch (error) {
      setTuiError(error instanceof Error ? error.message : String(error));
      setErrorReturnStep('review');
      setStep('error');
    } finally {
      setWorking(false);
    }
  }

  let content: React.ReactNode;
  const totalSteps = source === 'manual' ? 3 : 4;
  const configStep = source === 'manual' ? 2 : 3;
  const reviewStep = source === 'manual' ? 3 : 4;

  if (step === 'welcome') {
    content = (
      <Panel title="Welcome to oh-my-cli">
        {detecting ? (
          <Box><Text><Spinner /> Detecting installed CLIs…</Text></Box>
        ) : (
          <>
            <Text>Select a detected CLI on the left, then add a model.</Text>
            <Text color="gray">The first installed CLI is selected automatically.</Text>
          </>
        )}
      </Panel>
    );
  } else if (step === 'source') {
    const hasRegistered = registeredKeyboardEntries.length > 0;
    content = (
      <>
        <RegisteredModelsSummary
          models={registeredModels}
          error={registeredError}
          keyboardActive={sourceFocus === 'registered'}
          cursor={registeredCursor}
          onManage={openRegisteredManage}
          onDelete={requestDelete}
        />
        <Panel title="Configuration source" aside={<Text color={theme.faint}>step 1 / {totalSteps}</Text>}>
        <MouseArea id="source-manual" active={sourceFocus === 'source' && source === 'manual'} onSelect={() => { setSource('manual'); setSourceFocus('source'); }}>
          <Box flexDirection="row">
            <Text color={source === 'manual' ? theme.accent : theme.faint} bold>{source === 'manual' ? '▸' : ' '}</Text>
            <Text> </Text>
            <Text color={source === 'manual' ? theme.text : theme.muted} bold={source === 'manual'}>Manual configuration</Text>
          </Box>
          <Text color={theme.faint}>Bring your own endpoint, protocol and credentials.</Text>
        </MouseArea>
        <MouseArea id="source-models-dev" active={sourceFocus === 'source' && source === 'models.dev'} onSelect={() => { setSource('models.dev'); setSourceFocus('source'); }}>
          <Box flexDirection="row">
            <Text color={source === 'models.dev' ? theme.accent : theme.faint} bold>{source === 'models.dev' ? '▸' : ' '}</Text>
            <Text> </Text>
            <Text color={source === 'models.dev' ? theme.text : theme.muted} bold={source === 'models.dev'}>models.dev catalog</Text>
          </Box>
          <Text color={theme.faint}>Pick providers and coding models from the public catalog.</Text>
        </MouseArea>
        <Box marginTop={1}>
          <MouseArea id="source-continue" active={sourceFocus === 'source'} onSelect={continueFromSource}>
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between">
              <Text color={theme.accent} bold>{sourceFocus === 'source' ? '▸' : ' '} {source === 'models.dev' ? 'Browse models.dev' : 'Configure manually'}</Text>
              <Text color={theme.faint}>enter</Text>
            </Box>
          </MouseArea>
        </Box>
        <Box marginTop={1}>
          <Text color={theme.faint}>
            {sourceFocus === 'source'
              ? <><KeyHint>↑/↓</KeyHint> source · <KeyHint>←/→</KeyHint> CLI{hasRegistered ? <> · <KeyHint>tab</KeyHint> registered</> : null} · <KeyHint>enter</KeyHint> continue</>
              : <><KeyHint>↑/↓</KeyHint> registered · <KeyHint>enter</KeyHint> delete · <KeyHint>←/→</KeyHint> CLI · <KeyHint>tab</KeyHint> back</>}
          </Text>
        </Box>
        </Panel>
      </>
    );
  } else if (step === 'manage') {
    content = (
      <>
        <SearchPicker
          title={`Registered models · ${targetMetadata(target).shortLabel}`}
          aside={<Text color={theme.faint}>{registeredModels.length} model{registeredModels.length === 1 ? '' : 's'}</Text>}
          items={manageItems}
          search={manageSearch}
          setSearch={setManageSearch}
          cursor={manageCursor}
          setCursor={setManageCursor}
          renderItem={(item) => {
            const entry = manageEntryById.get(item.id);
            return (
              <Box flexDirection="column">
                <Text color={entry?.kind === 'provider' ? theme.accent : theme.muted} bold={entry?.kind === 'provider'}>
                  {entry?.kind === 'provider' ? '▍ ' : '  └─ '}{item.label}
                </Text>
                {item.hint ? <Text color={theme.faint}>{item.hint}</Text> : null}
              </Box>
            );
          }}
          onSelect={(item) => {
            const entry = manageEntryById.get(item.id);
            if (entry) requestDelete(entry);
          }}
          onBack={() => setStep('source')}
          error={registeredError}
        />
        {manageMessage ? <Box marginTop={1}><Text color={theme.green}>{manageMessage}</Text></Box> : null}
      </>
    );
  } else if (step === 'delete-confirm' && pendingDelete) {
    const providerModels = registeredModels.filter((model) => model.provider === pendingDelete.provider);
    const deleteLabel = pendingDelete.kind === 'provider'
      ? `provider ${pendingDelete.provider} and ${providerModels.length} model${providerModels.length === 1 ? '' : 's'}`
      : `model ${pendingDelete.provider}/${pendingDelete.model}`;
    content = (
      <Panel title="Confirm delete" aside={<Text color={theme.red}>destructive</Text>}>
        <Text color={theme.red} bold>Delete {deleteLabel}?</Text>
        <Box marginTop={1}>
          <Text color={theme.muted}>
            {pendingDelete.kind === 'provider'
              ? 'All models registered under this provider will be removed.'
              : 'This removes the selected model from the CLI configuration.'}
          </Text>
        </Box>
        {working ? <Box marginTop={1}><Text color={theme.accent}><Spinner /> Deleting…</Text></Box> : null}
        <Box marginTop={2} flexDirection="column">
          <MouseArea
            id="delete-confirm"
            active={!working && actionCursor === 0}
            onSelect={() => { if (!working) void confirmDelete(); }}
          >
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between">
              <Text color={theme.red} bold>{actionCursor === 0 ? '▸' : ' '} Delete permanently</Text>
              <Text color={theme.faint}>y / enter</Text>
            </Box>
          </MouseArea>
          <MouseArea id="delete-cancel" compact active={actionCursor === 1} onSelect={() => { if (!working) { setPendingDelete(undefined); setStep('manage'); } }}>
            <Box paddingX={1} justifyContent="space-between">
              <Text color={theme.muted}>{actionCursor === 1 ? '▸' : ' '} Cancel</Text>
              <Text color={theme.faint}>n / esc</Text>
            </Box>
          </MouseArea>
        </Box>
      </Panel>
    );
  } else if (step === 'provider') {
    content = (
      <SearchPicker
        title="Choose provider"
        aside={<Text color={theme.faint}>step 2 / 4</Text>}
        items={providerItems}
        search={providerSearch}
        setSearch={setProviderSearch}
        cursor={providerCursor}
        setCursor={setProviderCursor}
        renderItem={(item) => (
          <Box flexDirection="column">
            <Text color={theme.text}>{item.label}</Text>
            {item.hint ? <Text color={theme.faint}>{item.hint}</Text> : null}
          </Box>
        )}
        onSelect={chooseProvider}
        onBack={() => setStep('source')}
        loading={loading}
        error={loadError}
      />
    );
  } else if (step === 'model') {
    content = (
      <SearchPicker
        title={`Choose model · ${provider?.name ?? ''}`}
        aside={<Text color={selectedModelIds.length > 0 ? theme.accent : theme.faint}>step 2 / 4 · {selectedModelIds.length} selected</Text>}
        items={modelItems}
        search={modelSearch}
        setSearch={setModelSearch}
        cursor={modelCursor}
        setCursor={setModelCursor}
        renderItem={(item) => (
          <Box flexDirection="column">
            <Text color={theme.text}>{item.label}</Text>
            {item.hint ? <Text color={theme.faint}>{item.hint}</Text> : null}
          </Box>
        )}
        onBack={() => setStep('provider')}
        selectedIds={selectedModelIds}
        onToggle={toggleModel}
        onConfirm={confirmModels}
      />
    );
  } else if (step === 'config') {
    const fields = visibleFieldsFor(target, form, advancedOpen, source, reasoningEfforts);
    const field = fields[fieldIndex];
    content = field ? (
      <Panel
        title={`Configure ${targetMetadata(target).label} model`}
        aside={<Text color={theme.faint}>step {configStep} / {totalSteps} · {source === 'models.dev' ? 'shared settings' : 'manual settings'}</Text>}
      >
        {fields.map((item, index) => {
          const active = index === fieldIndex;
          const isCredentialValue = item.key === 'credentialValue';
          const inputKey = isCredentialValue && form.credentialMode === 'inline' ? 'inlineKey' : item.key;
          const value = form[inputKey];
          const label = isCredentialValue
            ? form.credentialMode === 'inline' ? 'API key' : 'API key env var'
            : item.label;
          const placeholder = isCredentialValue
            ? form.credentialMode === 'inline'
              ? form.keepExistingCredential ? 'existing key (unchanged)' : 'Paste API key…'
              : 'OPENAI_API_KEY'
            : item.placeholder;
          return (
            <MouseArea
              key={item.key}
              id={`field-${item.key}`}
              active={active}
              onSelect={() => {
                setFieldIndex(index);
                if (item.choice) cycleChoice(item, 1);
              }}
            >
              <Box flexDirection="row">
                <Box width={3}>
                  <Text color={active ? theme.accent : theme.faint} bold={active}>
                    {active ? '▸' : ' '}
                  </Text>
                </Box>
                <Box width={24}>
                  <Text color={active ? theme.text : theme.muted}>{label}</Text>
                </Box>
                {item.choice ? (
                  <HorizontalChoice
                    choices={item.choice}
                    labels={item.choiceLabels}
                    value={String(value)}
                    active={active}
                  />
                ) : active ? (
                  <TextInput
                    placeholder={placeholder}
                    value={String(value)}
                    mask={isCredentialValue && form.credentialMode === 'inline' ? '•' : undefined}
                    focus
                    onChange={(next: string) => {
                      if (suppressTextChange.current) {
                        suppressTextChange.current = false;
                        return;
                      }
                      setForm((current) => ({
                        ...current,
                        [inputKey]: next,
                        ...(isCredentialValue && next !== String(current[inputKey]) && current.keepExistingCredential
                          ? { keepExistingCredential: false }
                          : {}),
                      }));
                    }}
                  />
                ) : (
                  <Text color={value ? theme.text : theme.faint}>{value || placeholder}</Text>
                )}
              </Box>
              {isCredentialValue && form.credentialMode === 'env' ? (
                <>
                  <Text color={theme.faint}>   {form.keepExistingCredential ? 'Existing credential will be kept unchanged. Edit the value to replace it.' : 'The key itself is not written to config.'}</Text>
                  {form.credentialValue.trim() ? (
                    <Text color={process.env[form.credentialValue.trim()] ? theme.green : theme.yellow}>
                      {'   '}{process.env[form.credentialValue.trim()] ? '✓ Environment variable is set' : `⚠ Environment variable ${form.credentialValue.trim()} is not set in this shell`}
                    </Text>
                  ) : null}
                </>
              ) : null}
              {isCredentialValue && form.credentialMode === 'inline' ? (
                <Text color={form.keepExistingCredential ? theme.faint : theme.yellow}>
                  {'   '}{form.keepExistingCredential ? 'Existing credential will be kept unchanged. Type a key to replace it.' : 'The pasted key is stored in plain text in config.'}
                </Text>
              ) : null}
              {isCredentialValue && form.credentialMode === 'none' ? (
                <Text color={theme.faint}>   Use this for local or unauthenticated endpoints.</Text>
              ) : null}
            </MouseArea>
          );
        })}
        {!advancedOpen ? (
          <Text color={theme.faint}>Advanced options are collapsed. Tab past the last field or use the button below to expand.</Text>
        ) : null}
        {formError ? <Box marginTop={1}><Text color={theme.red}>{formError}</Text></Box> : null}
        <Box marginTop={1} flexDirection="column">
          <MouseArea
            id="config-advanced"
            compact
            onSelect={advancedOpen ? hideAdvancedFields : showAdvancedFields}
          >
            <Box paddingX={1} justifyContent="space-between">
              <Text color={theme.muted}>{advancedOpen ? 'Hide advanced options' : 'Show advanced options'}</Text>
              <Text color={theme.faint}>{advancedOpen ? 'shift+tab' : 'tab at end'}</Text>
            </Box>
          </MouseArea>
          <MouseArea id="config-review" active onSelect={openReview}>
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between">
              <Text color={theme.accent} bold>▸ Review configuration</Text>
              <Text color={theme.faint}>ctrl+s</Text>
            </Box>
          </MouseArea>
          <MouseArea id="config-back" compact onSelect={goBackFromConfig}>
            <Box paddingX={1} justifyContent="space-between">
              <Text color={theme.muted}>← Back</Text>
              <Text color={theme.faint}>esc</Text>
            </Box>
          </MouseArea>
        </Box>
        <Box marginTop={1}>
          <Text color={theme.faint}>
            <KeyHint>↑/↓</KeyHint> or <KeyHint>tab</KeyHint> field · <KeyHint>←/→</KeyHint> choice ·
            <Text> </Text>
            <KeyHint>enter</KeyHint> next · <KeyHint>ctrl+s</KeyHint> review · <KeyHint>esc</KeyHint> back
          </Text>
        </Box>
      </Panel>
    ) : null;
  } else if (step === 'review') {
    const models = source === 'models.dev'
      ? selectedModelIds.map((id) => provider?.models[id]).filter(Boolean)
      : undefined;
    content = (
      <Panel
        title={models && models.length > 1 ? `Review ${models.length} models` : 'Review changes'}
        aside={<Text color={theme.faint}>step {reviewStep} / {totalSteps}</Text>}
      >
        <Box flexDirection="column">
          <SummaryRow label="Provider" value={form.provider} />
          <SummaryRow label="Endpoint" value={form.baseUrl} />
          <SummaryRow label="Protocol" value={form.protocol} />
          <SummaryRow label="Credential" value={form.keepExistingCredential ? 'existing (unchanged)' : credentialLabel({ kind: form.credentialMode as 'env' | 'inline' | 'none', envName: form.credentialMode === 'env' ? form.credentialValue : undefined })} />
          {models ? (
            <SummaryRow label="Models" value={`${models.slice(0, 3).map((model) => model!.name).join(' · ')}${models.length > 3 ? ` · +${models.length - 3} more` : ''} (${models.length})`} />
          ) : (
            <SummaryRow label="Model" value={form.modelId} />
          )}
          {reasoningEfforts.includes(form.reasoningEffort) ? (
            <SummaryRow label="Effort" value={form.reasoningEffort} />
          ) : null}
          <SummaryRow label="Default" value={form.setDefault === 'true' ? 'yes' : 'no'} />
        </Box>
        {working ? <Box marginTop={1}><Text color={theme.accent}><Spinner /> Applying…</Text></Box> : null}
        <Box marginTop={2}>
          <MouseArea
            id="review-apply"
            active={actionCursor === 0}
            onSelect={() => {
              if (working) return;
              if (!openReview()) return;
              void applyModels();
            }}
          >
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between">
              <Text color={theme.accent} bold>{actionCursor === 0 ? '▸' : ' '} Apply {models && models.length > 1 ? `${models.length} models` : 'model'}</Text>
              <Text color={theme.faint}>enter</Text>
            </Box>
          </MouseArea>
        </Box>
        <Box marginTop={1}>
          <MouseArea id="review-edit" compact active={actionCursor === 1} onSelect={editConfiguration}>
            <Box paddingX={1} justifyContent="space-between">
              <Text color={theme.muted}>{actionCursor === 1 ? '▸' : ' '} ← Edit settings</Text>
              <Text color={theme.faint}>e / esc</Text>
            </Box>
          </MouseArea>
        </Box>
      </Panel>
    );
  } else if (step === 'done') {
    const candidate = nextTarget();
    const canSwitchTarget = Boolean(candidate && candidate !== target);
    const quitCursor = canSwitchTarget ? 2 : 1;
    const primaryLabel = canSwitchTarget
      ? `Configure another CLI · ${targetMetadata(candidate!).shortLabel}`
      : 'Add another model';
    content = (
      <Panel title={`${targetMetadata(target).shortLabel} configured`} aside={<Text color={theme.green}>success</Text>}>
        <Text color={theme.green} bold>✓ Models written</Text>
        <Box marginTop={1}><Text color={theme.muted}>{result}</Text></Box>
        <Box marginTop={2} flexDirection="column">
          <MouseArea id="done-continue" active={actionCursor === 0} onSelect={() => continueAfterSuccess(true)}>
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between">
              <Text color={theme.accent} bold>{actionCursor === 0 ? '▸' : ' '} {primaryLabel}</Text>
              <Text color={theme.faint}>enter</Text>
            </Box>
          </MouseArea>
          {canSwitchTarget ? (
            <MouseArea id="done-current-cli" compact active={actionCursor === 1} onSelect={() => continueAfterSuccess(false)}>
              <Box paddingX={1} justifyContent="space-between">
                <Text color={theme.muted}>{actionCursor === 1 ? '▸' : ' '} Add another model to {targetMetadata(target).shortLabel}</Text>
                <Text color={theme.faint}>a / esc</Text>
              </Box>
            </MouseArea>
          ) : null}
          <MouseArea id="done-quit" compact active={actionCursor === quitCursor} onSelect={() => exit()}>
            <Box paddingX={1} justifyContent="space-between">
              <Text color={theme.muted}>{actionCursor === quitCursor ? '▸' : ' '} Quit</Text>
              <Text color={theme.faint}>q</Text>
            </Box>
          </MouseArea>
        </Box>
      </Panel>
    );
  } else {
    const returnLabel = errorReturnStep === 'manage' ? 'Back to registered models' : 'Back to review';
    content = (
      <Panel title={pendingDelete ? 'Could not delete registered model' : 'Could not apply model'} aside={<Text color={theme.red}>error</Text>}>
        <Text color={theme.red}>{tuiError ?? 'Unknown error'}</Text>
        <Box marginTop={2} flexDirection="column">
          <MouseArea
            id="error-back"
            active={actionCursor === 0}
            onSelect={returnFromError}
          >
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between">
              <Text color={theme.accent} bold>{actionCursor === 0 ? '▸' : ' '} {returnLabel}</Text>
              <Text color={theme.faint}>enter / esc</Text>
            </Box>
          </MouseArea>
          <MouseArea id="error-quit" compact active={actionCursor === 1} onSelect={() => exit()}>
            <Box paddingX={1} justifyContent="space-between">
              <Text color={theme.muted}>{actionCursor === 1 ? '▸' : ' '} Quit</Text>
              <Text color={theme.faint}>q</Text>
            </Box>
          </MouseArea>
        </Box>
      </Panel>
    );
  }

  const sidebarWidth = Math.min(46, Math.max(30, Math.floor(columns * 0.30)));
  const wideTerminal = columns >= 100;
  const sidebarActive = step === 'source' || step === 'welcome' || step === 'done';
  let footerHints: React.ReactNode;
  if (step === 'source') {
    footerHints = <><KeyHint>↑/↓</KeyHint> source · <KeyHint>tab</KeyHint> registered · <KeyHint>←/→</KeyHint> CLI · <KeyHint>q</KeyHint> quit</>;
  } else if (step === 'provider') {
    footerHints = <><KeyHint>type</KeyHint> search · <KeyHint>↑/↓</KeyHint> move · <KeyHint>enter</KeyHint> select · <KeyHint>esc</KeyHint> back</>;
  } else if (step === 'model') {
    footerHints = <><KeyHint>space</KeyHint> select · <KeyHint>enter</KeyHint> confirm · <KeyHint>esc</KeyHint> back</>;
  } else if (step === 'manage') {
    footerHints = <><KeyHint>type</KeyHint> search · <KeyHint>enter</KeyHint> delete · <KeyHint>esc</KeyHint> back</>;
  } else if (step === 'config') {
    footerHints = <><KeyHint>tab</KeyHint> field · <KeyHint>←/→</KeyHint> choice · <KeyHint>enter</KeyHint> next · <KeyHint>ctrl+s</KeyHint> review · <KeyHint>esc</KeyHint> back</>;
  } else if (step === 'review') {
    footerHints = <><KeyHint>enter</KeyHint> apply · <KeyHint>e</KeyHint> edit · <KeyHint>esc</KeyHint> edit</>;
  } else if (step === 'delete-confirm') {
    footerHints = <><KeyHint>y</KeyHint> delete · <KeyHint>n</KeyHint>/<KeyHint>esc</KeyHint> cancel</>;
  } else if (step === 'done') {
    footerHints = <><KeyHint>↑/↓</KeyHint> action · <KeyHint>enter</KeyHint> run · <KeyHint>q</KeyHint> quit</>;
  } else if (step === 'error') {
    footerHints = <><KeyHint>enter</KeyHint> back · <KeyHint>q</KeyHint> quit</>;
  } else {
    footerHints = <><KeyHint>ctrl+c</KeyHint> quit</>;
  }
  return (
    <MouseRegistryContext.Provider value={mouseRegistry}>
      <WheelContext.Provider value={wheelScroll}>
        <Box flexDirection="column" width={columns} height={Math.max(1, rows - 1)} backgroundColor={theme.bg}>
          <Box height={1} backgroundColor={theme.surfaceRaised} paddingX={1} justifyContent="space-between">
            <Box flexDirection="row">
              <Text color={theme.accent} bold>◆</Text>
              <Text color={theme.text} bold> oh-my-cli</Text>
              <Text color={theme.faint}>  /  models</Text>
            </Box>
            <Box flexDirection="row">
              {detectedTargets.map((entry) => (
                <MouseArea
                  key={entry.target}
                  id={`header-${entry.target}`}
                  compact
                  active={entry.target === target}
                  onSelect={() => { if (sidebarActive) chooseTarget(entry.target); }}
                >
                  <Text color={entry.target === target ? theme.accent : theme.faint} bold={entry.target === target}>
                    {entry.target === target ? '▸' : ' '} {targetMetadata(entry.target).shortLabel}
                  </Text>
                </MouseArea>
              ))}
            </Box>
          </Box>
          <Box flexDirection="row" flexGrow={1} borderStyle="single" borderColor={theme.border} overflowY="hidden">
            <Box flexDirection="column" width={sidebarWidth} flexShrink={0} borderRight backgroundColor={theme.surface} paddingX={1} paddingY={1}>
              <Box justifyContent="space-between">
                <Text color={theme.faint} bold>LOCAL CLIS</Text>
                <Text color={theme.faint}>{detectedTargets.filter((entry) => entry.installed).length} installed</Text>
              </Box>
              <Box height={1} />
              {detecting ? <Box marginTop={1}><Text color={theme.muted}><Spinner /> Scanning…</Text></Box> : null}
              {detectedTargets.map((entry) => {
                const active = entry.target === target;
                const status = !entry.installed
                  ? 'not installed'
                  : !entry.configExists
                    ? 'not configured'
                    : !entry.configValid
                      ? 'config invalid'
                      : `${entry.modelCount} model${entry.modelCount === 1 ? '' : 's'}`;
                const statusColor = !entry.installed
                  ? theme.yellow
                  : !entry.configExists
                    ? theme.faint
                    : !entry.configValid
                      ? theme.yellow
                      : theme.green;
                return (
                  <MouseArea
                    key={entry.target}
                    id={`target-${entry.target}`}
                    active={active}
                    onSelect={() => { if (sidebarActive) chooseTarget(entry.target); }}
                  >
                    <Box justifyContent="space-between">
                      <Text color={active ? theme.text : theme.muted} bold={active}>
                        {active ? '▸' : ' '} {targetMetadata(entry.target).label}
                      </Text>
                      <Text color={statusColor}>{status}</Text>
                    </Box>
                    <Text color={active ? theme.accent : theme.faint}>{compactPath(entry.configPath)}</Text>
                    {entry.version ? <Text color={theme.faint}>{entry.version}</Text> : null}
                    {entry.installed && entry.error ? <Text color={theme.red}>{entry.error}</Text> : null}
                  </MouseArea>
                );
              })}
              <Box marginTop={1}>
                <Text color={theme.faint}>
                  {sidebarActive
                    ? step === 'done'
                      ? <><KeyHint>↑/↓</KeyHint> choose action · <KeyHint>enter</KeyHint> run</>
                      : <><KeyHint>←/→</KeyHint> switch CLI</>
                    : <><KeyHint>esc</KeyHint> back to switch CLI</>}
                </Text>
              </Box>
            </Box>
            <Box flexDirection="column" flexGrow={1} minWidth={0} paddingX={1} paddingY={1} overflowX="hidden" overflowY="hidden">
              <ScrollView key={step}>{content}</ScrollView>
            </Box>
          </Box>
          <Box height={1} backgroundColor={theme.surfaceRaised} paddingX={1} justifyContent="space-between">
            <Box flexDirection="row" paddingRight={2}>
              <Text color={theme.accent}>●</Text>
              <Text color={theme.muted}> {detecting ? 'detecting' : 'ready'}</Text>
              <Text color={theme.faint}>  {source} / {target}</Text>
            </Box>
            <Text color={theme.faint}>
              {footerHints}
              {wideTerminal ? <Text> </Text> : null}
              {wideTerminal ? <Text color={theme.faint}>wheel to scroll</Text> : null}
            </Text>
          </Box>
        </Box>
      </WheelContext.Provider>
    </MouseRegistryContext.Provider>
  );
}

export async function runTui(options: TargetOptions): Promise<void> {
  const stdout = process.stdout;
  const interactive = Boolean(stdout.isTTY);
  if (interactive) {
    stdout.write('\u001B[?1049h\u001B[?1000h\u001B[?1006h');
  }
  try {
    const instance = render(<TuiApp options={options} />);
    await instance.waitUntilExit();
  } finally {
    if (interactive) {
      stdout.write('\u001B[?1000l\u001B[?1006l\u001B[?1049l');
    }
  }
}
