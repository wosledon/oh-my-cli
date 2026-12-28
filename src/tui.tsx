import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text, render, useApp, useInput, useStdin, useWindowSize } from 'ink';
import Spinner from 'ink-spinner';
import TextInput from 'ink-text-input';
import { applyChangePlansWithRollback } from './change.js';
import { detectTargets, type TargetStatus } from './detect.js';
import { OhMyCliError } from './errors.js';
import { tr } from './i18n.js';
import { COPILOT_REASONING_EFFORTS, fetchModelsDev, modelEffortLevels, modelHasVision, type ModelsDevCatalog } from './models-dev.js';
import { TARGET_ADAPTERS, type TargetOptions } from './registry.js';
import { targetMetadata } from './targets.js';
import { RegisteredModelsSummary, SearchPicker } from './tui-components.js';
import {
  compactPath,
  credentialFocusIndex,
  defaultForm,
  formFromConfiguredModel,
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
import { buildAddInputs } from './tui-add.js';
import { createTheme, type MouseAreaMetrics } from './tui-theme.js';
import {
  HorizontalChoice,
  KeyHint,
  MouseArea,
  MouseRegistryContext,
  Panel,
  ScrollView,
  SummaryRow,
  ThemeContext,
  WheelContext,
} from './tui-ui.js';
import { ReviewChanges } from './tui-review.js';
import type { AddModelInput, ChangePlan, ConfiguredModel, ModelsDevProvider, TargetId } from './types.js';
import { slugify } from './util.js';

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
  const theme = createTheme();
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
  const [reviewPlans, setReviewPlans] = useState<ChangePlan[]>([]);
  const [backupId, setBackupId] = useState<string>();
  const [editMode, setEditMode] = useState(false);
  const [formBaseline, setFormBaseline] = useState(() => JSON.stringify(defaultForm('copilot')));
  const [confirmLeave, setConfirmLeave] = useState(false);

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
  }, [catalogLoader]);

  const loadRegisteredModels = useCallback(
    (value: TargetId = target) => {
      const entry = detectedTargetsRef.current.find((item) => item.target === value);
      const listOptions = optionsForDetectedTarget(options, entry);
      try {
        const models = TARGET_ADAPTERS[value].list(listOptions);
        setRegisteredModels(models);
        setRegisteredError(undefined);
        setDetectedTargets((current) =>
          current.map((item) =>
            item.target === value ? { ...item, modelCount: models.length, configValid: true, error: undefined } : item,
          ),
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setRegisteredModels([]);
        setRegisteredError(message);
        setDetectedTargets((current) =>
          current.map((item) => (item.target === value ? { ...item, configValid: false, error: message } : item)),
        );
      }
    },
    [options, target],
  );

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
    void (detector ?? detectTargets)(options)
      .then((targets) => {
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
      })
      .catch((error: unknown) => {
        if (!active) return;
        setDetecting(false);
        setRegisteredError(error instanceof Error ? error.message : String(error));
        setStep('source');
      });
    return () => {
      active = false;
    };
  }, [options, detector]);

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      exit();
      return;
    }
    if (confirmLeave) {
      if (key.escape || input === 'n') setConfirmLeave(false);
      else if (input === 'y') leaveConfig();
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
        setSourceFocus((current) => (current === 'source' ? 'registered' : 'source'));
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
        setSource((current) => (current === 'models.dev' ? 'manual' : 'models.dev'));
      }
      if (key.downArrow || input === 'j') {
        setSource((current) => (current === 'manual' ? 'models.dev' : 'manual'));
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
      const providerMatches =
        !search || group.provider.toLowerCase().includes(search) || Boolean(group.displayName?.toLowerCase().includes(search));
      const models = group.models.filter(
        (model) =>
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
          hint: tr(`${group.models.length} models · enter to delete provider`, `${group.models.length} 个模型 · enter 删除供应商`),
        },
        ...models.map((model) => ({
          id: `model:${group.provider}/${model.model}`,
          kind: 'model' as const,
          provider: group.provider,
          model: model.model,
          label: model.displayName ?? model.model,
          hint: tr(`${model.model} · ${model.protocol} · enter to delete model`, `${model.model} · ${model.protocol} · enter 删除模型`),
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
      .filter((entry) => !search || entry.id.toLowerCase().includes(search) || entry.name.toLowerCase().includes(search))
      .slice(0, 500)
      .map((entry) => ({
        id: entry.id,
        label: entry.name,
        hint: tr(
          `${Object.keys(entry.models).length} models · ${entry.api ?? 'no API URL'}`,
          `${Object.keys(entry.models).length} 个模型 · ${entry.api ?? '无 API 地址'}`,
        ),
      }));
  }, [catalog, providerSearch]);

  const modelItems = useMemo(() => {
    if (!provider) return [];
    const search = modelSearch.toLowerCase();
    return Object.values(provider.models)
      .filter(
        (entry) =>
          (!search || entry.id.toLowerCase().includes(search) || entry.name.toLowerCase().includes(search)) && entry.tool_call !== false,
      )
      .slice(0, 1000)
      .map((entry) => ({
        id: entry.id,
        label: entry.name,
        hint: tr(
          `tools ${entry.tool_call ? 'yes' : '?'} · vision ${modelHasVision(entry) ? 'yes' : 'no'} · ctx ${entry.limit?.context ?? '?'}`,
          `工具 ${entry.tool_call ? '是' : '?'} · 视觉 ${modelHasVision(entry) ? '是' : '否'} · 上下文 ${entry.limit?.context ?? '?'}`,
        ),
      }));
  }, [provider, modelSearch]);

  const reasoningEfforts = useMemo(() => {
    if (source === 'manual') return [...COPILOT_REASONING_EFFORTS];
    const lists = selectedModelIds
      .map((id) => modelEffortLevels(provider?.models[id] ?? { id, name: id }))
      .filter((levels) => levels.length > 0);
    if (lists.length === 0) return [];
    return lists.reduce((current, levels) => current.filter((level) => levels.includes(level)), lists[0]!);
  }, [source, selectedModelIds, provider]);

  function chooseTarget(value: TargetId) {
    const nextForm = defaultForm(value);
    setSourceFocus('source');
    setRegisteredCursor(0);
    setTarget(value);
    setForm(nextForm);
    setFormBaseline(JSON.stringify(nextForm));
    setEditMode(false);
    setConfirmLeave(false);
    setBackupId(undefined);
    setReviewPlans([]);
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
    setEditMode(false);
    setBackupId(undefined);
    if (source === 'models.dev') {
      setProviderSearch('');
      setStep('provider');
    } else {
      const nextForm = defaultForm(target);
      setForm(nextForm);
      setFormBaseline(JSON.stringify(nextForm));
      setFieldIndex(0);
      setAdvancedOpen(false);
      setStep('config');
    }
  }

  function leaveConfig(): void {
    setFormError(undefined);
    setConfirmLeave(false);
    setStep(source === 'models.dev' ? 'model' : 'source');
  }

  function goBackFromConfig(): void {
    if (JSON.stringify(form) !== formBaseline) {
      setConfirmLeave(true);
      return;
    }
    leaveConfig();
  }

  function openReview(): boolean {
    const error = validateForm(target, form, source);
    if (error) {
      setFormError(error);
      setStep('config');
      return false;
    }
    try {
      const { inputs, applyOptions } = createAddInputs();
      setReviewPlans(inputs.map((input) => TARGET_ADAPTERS[target].add(input, applyOptions)));
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : String(caught));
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
      const nextIndex =
        currentIndex < 0 ? (direction > 0 ? 0 : choices.length - 1) : (currentIndex + direction + choices.length) % choices.length;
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
    setSelectedModelIds((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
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
    const existing = registeredModels.find((model) => model.provider === slugify(provider.id) || model.provider === provider.name);
    const nextForm = defaultForm(target, provider, selected[0], existing);
    setForm(nextForm);
    setFormBaseline(JSON.stringify(nextForm));
    setEditMode(false);
    setBackupId(undefined);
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

  function editRegisteredModel(entry: RegisteredDeleteTarget): void {
    if (entry.kind !== 'model') return;
    const model = registeredModels.find((item) => item.provider === entry.provider && item.model === entry.model);
    if (!model) return;
    const nextForm = formFromConfiguredModel(model);
    setFormBaseline(JSON.stringify(nextForm));
    setEditMode(true);
    setBackupId(undefined);
    setSource('manual');
    setProvider(undefined);
    setSelectedModelIds([]);
    setModelId(model.model);
    setForm(nextForm);
    setFieldIndex(credentialFocusIndex(target, nextForm, 'manual'));
    setAdvancedOpen(false);
    setFormError(undefined);
    setStep('config');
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
        applyChangePlansWithRollback([() => plan]);
        setManageMessage(
          tr(
            `Deleted model ${pendingDelete.provider}/${pendingDelete.model}.`,
            `已删除模型 ${pendingDelete.provider}/${pendingDelete.model}。`,
          ),
        );
      } else {
        const providerModels = registeredModels.filter((model) => model.provider === pendingDelete.provider);
        const plans = providerModels.map(
          (model, index) => () =>
            TARGET_ADAPTERS[target].remove(pendingDelete.provider, model.model, index === providerModels.length - 1, removeOptions),
        );
        applyChangePlansWithRollback(plans);
        setManageMessage(
          tr(
            `Deleted provider ${pendingDelete.provider} and ${providerModels.length} models.`,
            `已删除供应商 ${pendingDelete.provider} 及其 ${providerModels.length} 个模型。`,
          ),
        );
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

  function createAddInputs(): { inputs: AddModelInput[]; applyOptions: TargetOptions } {
    const values = form;
    const credentialMode = values.credentialMode as 'env' | 'inline' | 'none';
    const explicit = !values.keepExistingCredential;
    const credential: AddModelInput['credential'] =
      credentialMode === 'env'
        ? { kind: 'env', explicit, envName: values.credentialValue.trim() }
        : credentialMode === 'inline'
          ? { kind: 'inline', explicit, value: values.inlineKey }
          : { kind: 'none', explicit };
    if (
      target === 'qwen' &&
      !values.keepExistingCredential &&
      credential.kind === 'env' &&
      credential.envName &&
      !process.env[credential.envName]
    ) {
      throw new OhMyCliError('missing_env', `Environment variable ${credential.envName} is not set. Set it before applying this model.`);
    }
    const detected = detectedTargetsRef.current.find((entry) => entry.target === target);
    const applyOptions = optionsForDetectedTarget(options, detected);
    const inputs = buildAddInputs({ target, source, values, selectedModelIds, provider, reasoningEfforts, credential });
    return { inputs, applyOptions };
  }

  async function applyModels() {
    setWorking(true);
    setTuiError(undefined);
    setBackupId(undefined);
    try {
      const { inputs, applyOptions } = createAddInputs();
      const batch = applyChangePlansWithRollback(inputs.map((input) => () => TARGET_ADAPTERS[target].add(input, applyOptions)));
      const results = batch.plans.map((plan) => `${plan.selector}\n${plan.changes.map((change) => change.path).join('\n')}`);
      setResult(results.join('\n\n'));
      setBackupId(batch.backupId);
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

  if (confirmLeave) {
    content = (
      <Panel title={tr('Discard unsaved changes?', '放弃未保存的修改？')}>
        <Text color={theme.yellow}>{tr('Your form changes have not been applied.', '表单修改尚未应用。')}</Text>
        <Box marginTop={1} flexDirection="column">
          <MouseArea id="leave-keep" active onSelect={() => setConfirmLeave(false)}>
            <Text color={theme.accent}>{tr('Keep editing (n / esc)', '继续编辑 (n / esc)')}</Text>
          </MouseArea>
          <MouseArea id="leave-discard" compact onSelect={leaveConfig}>
            <Text color={theme.red}>{tr('Discard changes (y)', '放弃修改 (y)')}</Text>
          </MouseArea>
        </Box>
      </Panel>
    );
  } else if (step === 'welcome') {
    content = (
      <Panel title={tr('Welcome to oh-my-cli', '欢迎使用 oh-my-cli')}>
        {detecting ? (
          <Box>
            <Text>
              <Spinner /> {tr('Detecting installed CLIs…', '正在检测已安装的 CLI…')}
            </Text>
          </Box>
        ) : (
          <>
            <Text>{tr('Select a detected CLI on the left, then add a model.', '在左侧选择已检测的 CLI，然后添加模型。')}</Text>
            <Text color="gray">{tr('The first installed CLI is selected automatically.', '已自动选择第一个已安装的 CLI。')}</Text>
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
        <Panel
          title={tr('Configuration source', '配置来源')}
          aside={
            <Text color={theme.faint}>
              {tr('step', '步骤')} 1 / {totalSteps}
            </Text>
          }
        >
          <MouseArea
            id="source-manual"
            active={sourceFocus === 'source' && source === 'manual'}
            onSelect={() => {
              setSource('manual');
              setSourceFocus('source');
            }}
          >
            <Box flexDirection="row">
              <Text color={source === 'manual' ? theme.accent : theme.faint} bold>
                {source === 'manual' ? '▸' : ' '}
              </Text>
              <Text> </Text>
              <Text color={source === 'manual' ? theme.text : theme.muted} bold={source === 'manual'}>
                {tr('Manual configuration', '手动配置')}
              </Text>
            </Box>
            <Text color={theme.faint}>{tr('Bring your own endpoint, protocol and credentials.', '填写自己的接口地址、协议和凭据。')}</Text>
          </MouseArea>
          <MouseArea
            id="source-models-dev"
            active={sourceFocus === 'source' && source === 'models.dev'}
            onSelect={() => {
              setSource('models.dev');
              setSourceFocus('source');
            }}
          >
            <Box flexDirection="row">
              <Text color={source === 'models.dev' ? theme.accent : theme.faint} bold>
                {source === 'models.dev' ? '▸' : ' '}
              </Text>
              <Text> </Text>
              <Text color={source === 'models.dev' ? theme.text : theme.muted} bold={source === 'models.dev'}>
                {tr('models.dev catalog', 'models.dev 目录')}
              </Text>
            </Box>
            <Text color={theme.faint}>
              {tr('Pick providers and coding models from the public catalog.', '从公共目录选择供应商和编程模型。')}
            </Text>
          </MouseArea>
          <Box marginTop={1}>
            <MouseArea id="source-continue" active={sourceFocus === 'source'} onSelect={continueFromSource}>
              <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between" columnGap={1}>
                <Text color={theme.accent} bold>
                  {sourceFocus === 'source' ? '▸' : ' '}{' '}
                  {source === 'models.dev' ? tr('Browse models.dev', '浏览 models.dev') : tr('Configure manually', '手动配置')}
                </Text>
                <Text color={theme.faint}>enter</Text>
              </Box>
            </MouseArea>
          </Box>
          <Box marginTop={1}>
            <Text color={theme.faint}>
              {sourceFocus === 'source' ? (
                <>
                  <KeyHint>↑/↓</KeyHint> {tr('source', '来源')} · <KeyHint>←/→</KeyHint> CLI
                  {hasRegistered ? (
                    <>
                      {' '}
                      · <KeyHint>tab</KeyHint> {tr('registered', '已注册')}
                    </>
                  ) : null}{' '}
                  · <KeyHint>enter</KeyHint> {tr('continue', '继续')}
                </>
              ) : (
                <>
                  <KeyHint>↑/↓</KeyHint> {tr('registered', '已注册')} · <KeyHint>enter</KeyHint> {tr('delete', '删除')} ·{' '}
                  <KeyHint>←/→</KeyHint> CLI · <KeyHint>tab</KeyHint> {tr('back', '返回')}
                </>
              )}
            </Text>
          </Box>
        </Panel>
      </>
    );
  } else if (step === 'manage') {
    content = (
      <>
        <SearchPicker
          title={`${tr('Registered models', '已注册模型')} · ${targetMetadata(target).shortLabel}`}
          aside={
            <Text color={theme.faint}>
              {registeredModels.length} {tr('models', '个模型')}
            </Text>
          }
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
                  {entry?.kind === 'provider' ? '▍ ' : '  └─ '}
                  {item.label}
                </Text>
                {item.hint ? <Text color={theme.faint}>{item.hint}</Text> : null}
              </Box>
            );
          }}
          onSelect={(item) => {
            const entry = manageEntryById.get(item.id);
            if (entry) requestDelete(entry);
          }}
          onEdit={(item) => {
            const entry = manageEntryById.get(item.id);
            if (entry) editRegisteredModel(entry);
          }}
          onBack={() => setStep('source')}
          error={registeredError}
        />
        {manageMessage ? (
          <Box marginTop={1}>
            <Text color={theme.green}>{manageMessage}</Text>
          </Box>
        ) : null}
      </>
    );
  } else if (step === 'delete-confirm' && pendingDelete) {
    const providerModels = registeredModels.filter((model) => model.provider === pendingDelete.provider);
    const deleteLabel =
      pendingDelete.kind === 'provider'
        ? tr(
            `provider ${pendingDelete.provider} and ${providerModels.length} models`,
            `供应商 ${pendingDelete.provider} 及其 ${providerModels.length} 个模型`,
          )
        : tr(`model ${pendingDelete.provider}/${pendingDelete.model}`, `模型 ${pendingDelete.provider}/${pendingDelete.model}`);
    content = (
      <Panel title={tr('Confirm delete', '确认删除')} aside={<Text color={theme.red}>{tr('destructive', '危险操作')}</Text>}>
        <Text color={theme.red} bold>
          {tr(`Delete ${deleteLabel}?`, `删除${deleteLabel}？`)}
        </Text>
        <Box marginTop={1}>
          <Text color={theme.muted}>
            {pendingDelete.kind === 'provider'
              ? tr('All models registered under this provider will be removed.', '该供应商下已注册的所有模型都将被删除。')
              : tr('This removes the selected model from the CLI configuration.', '所选模型将从 CLI 配置中删除。')}
          </Text>
        </Box>
        {working ? (
          <Box marginTop={1}>
            <Text color={theme.accent}>
              <Spinner /> {tr('Deleting…', '正在删除…')}
            </Text>
          </Box>
        ) : null}
        <Box marginTop={2} flexDirection="column">
          <MouseArea
            id="delete-confirm"
            active={!working && actionCursor === 0}
            onSelect={() => {
              if (!working) void confirmDelete();
            }}
          >
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.red} bold>
                {actionCursor === 0 ? '▸' : ' '} {tr('Delete permanently', '永久删除')}
              </Text>
              <Text color={theme.faint}>y / enter</Text>
            </Box>
          </MouseArea>
          <MouseArea
            id="delete-cancel"
            compact
            active={actionCursor === 1}
            onSelect={() => {
              if (!working) {
                setPendingDelete(undefined);
                setStep('manage');
              }
            }}
          >
            <Box paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.muted}>
                {actionCursor === 1 ? '▸' : ' '} {tr('Cancel', '取消')}
              </Text>
              <Text color={theme.faint}>n / esc</Text>
            </Box>
          </MouseArea>
        </Box>
      </Panel>
    );
  } else if (step === 'provider') {
    content = (
      <SearchPicker
        title={tr('Choose provider', '选择供应商')}
        aside={
          <Text color={theme.faint}>
            {tr('step', '步骤')} 2 / 4{catalog?.stale ? tr(' · cached', ' · 缓存') : ''}
          </Text>
        }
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
        onRetry={() => void loadCatalog()}
      />
    );
  } else if (step === 'model') {
    content = (
      <SearchPicker
        title={`${tr('Choose model', '选择模型')} · ${provider?.name ?? ''}`}
        aside={
          <Text color={selectedModelIds.length > 0 ? theme.accent : theme.faint}>
            {tr('step', '步骤')} 2 / 4
            {targetMetadata(target).multiModel ? tr(` · ${selectedModelIds.length} selected`, ` · 已选 ${selectedModelIds.length} 个`) : ''}
          </Text>
        }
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
        selectedIds={targetMetadata(target).multiModel ? selectedModelIds : undefined}
        onToggle={targetMetadata(target).multiModel ? toggleModel : undefined}
        onConfirm={confirmModels}
      />
    );
  } else if (step === 'config') {
    const fields = visibleFieldsFor(target, form, advancedOpen, source, reasoningEfforts);
    const field = fields[fieldIndex];
    content = field ? (
      <Panel
        title={
          editMode
            ? tr(`Edit ${targetMetadata(target).label} model`, `编辑 ${targetMetadata(target).label} 模型`)
            : tr(`Configure ${targetMetadata(target).label} model`, `配置 ${targetMetadata(target).label} 模型`)
        }
        aside={
          <Text color={theme.faint}>
            {tr('step', '步骤')} {configStep} / {totalSteps} ·{' '}
            {source === 'models.dev' ? tr('shared settings', '共享设置') : tr('manual settings', '手动设置')}
          </Text>
        }
      >
        {fields.map((item, index) => {
          const active = index === fieldIndex;
          const isCredentialValue = item.key === 'credentialValue';
          const inputKey = isCredentialValue && form.credentialMode === 'inline' ? 'inlineKey' : item.key;
          const value = form[inputKey];
          const label = isCredentialValue
            ? form.credentialMode === 'inline'
              ? tr('API key', 'API 密钥')
              : tr('API key env var', '密钥环境变量')
            : item.label;
          const placeholder = isCredentialValue
            ? form.credentialMode === 'inline'
              ? form.keepExistingCredential
                ? tr('existing key (unchanged)', '现有密钥（不变）')
                : tr('Paste API key…', '粘贴 API 密钥…')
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
                  <HorizontalChoice choices={item.choice} labels={item.choiceLabels} value={String(value)} active={active} />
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
                  <Text color={theme.faint}>
                    {' '}
                    {form.keepExistingCredential
                      ? tr('Existing credential will be kept unchanged. Edit the value to replace it.', '现有凭据保持不变；修改值可替换。')
                      : tr('The key itself is not written to config.', '密钥本身不会写入配置。')}
                  </Text>
                  {form.credentialValue.trim() ? (
                    <Text color={process.env[form.credentialValue.trim()] ? theme.green : theme.yellow}>
                      {'   '}
                      {process.env[form.credentialValue.trim()]
                        ? tr('✓ Environment variable is set', '✓ 环境变量已设置')
                        : tr(
                            `⚠ Environment variable ${form.credentialValue.trim()} is not set in this shell`,
                            `⚠ 当前 shell 未设置环境变量 ${form.credentialValue.trim()}`,
                          )}
                    </Text>
                  ) : null}
                </>
              ) : null}
              {isCredentialValue && form.credentialMode === 'inline' ? (
                <Text color={form.keepExistingCredential ? theme.faint : theme.yellow}>
                  {'   '}
                  {form.keepExistingCredential
                    ? tr('Existing credential will be kept unchanged. Type a key to replace it.', '现有凭据保持不变；输入密钥可替换。')
                    : tr('The pasted key is stored in plain text in config.', '粘贴的密钥将以明文写入配置。')}
                </Text>
              ) : null}
              {isCredentialValue && form.credentialMode === 'none' ? (
                <Text color={theme.faint}> {tr('Use this for local or unauthenticated endpoints.', '适用于本地或无需认证的接口。')}</Text>
              ) : null}
            </MouseArea>
          );
        })}
        {!advancedOpen ? (
          <Text color={theme.faint}>
            {tr(
              'Advanced options are collapsed. Tab past the last field or use the button below to expand.',
              '高级选项已折叠；在最后一个字段继续按 Tab 或点击下方按钮展开。',
            )}
          </Text>
        ) : null}
        {formError ? (
          <Box marginTop={1}>
            <Text color={theme.red}>{formError}</Text>
          </Box>
        ) : null}
        <Box marginTop={1} flexDirection="column">
          <MouseArea id="config-advanced" compact onSelect={advancedOpen ? hideAdvancedFields : showAdvancedFields}>
            <Box paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.muted}>
                {advancedOpen ? tr('Hide advanced options', '隐藏高级选项') : tr('Show advanced options', '显示高级选项')}
              </Text>
              <Text color={theme.faint}>{advancedOpen ? 'shift+tab' : 'tab at end'}</Text>
            </Box>
          </MouseArea>
          <MouseArea id="config-review" active onSelect={openReview}>
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.accent} bold>
                ▸ {tr('Review configuration', '检查配置')}
              </Text>
              <Text color={theme.faint}>ctrl+s</Text>
            </Box>
          </MouseArea>
          <MouseArea id="config-back" compact onSelect={goBackFromConfig}>
            <Box paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.muted}>← {tr('Back', '返回')}</Text>
              <Text color={theme.faint}>esc</Text>
            </Box>
          </MouseArea>
        </Box>
        <Box marginTop={1}>
          <Text color={theme.faint}>
            <KeyHint>↑/↓</KeyHint> {tr('or', '或')} <KeyHint>tab</KeyHint> {tr('field', '字段')} · <KeyHint>←/→</KeyHint>{' '}
            {tr('choice', '选项')} ·<Text> </Text>
            <KeyHint>enter</KeyHint> {tr('next', '下一步')} · <KeyHint>ctrl+s</KeyHint> {tr('review', '检查')} · <KeyHint>esc</KeyHint>{' '}
            {tr('back', '返回')}
          </Text>
        </Box>
      </Panel>
    ) : null;
  } else if (step === 'review') {
    const models = source === 'models.dev' ? selectedModelIds.map((id) => provider?.models[id]).filter(Boolean) : undefined;
    content = (
      <Panel
        title={
          models && models.length > 1
            ? tr(`Review ${models.length} models`, `检查 ${models.length} 个模型`)
            : tr('Review changes', '检查变更')
        }
        aside={
          <Text color={theme.faint}>
            {tr('step', '步骤')} {reviewStep} / {totalSteps}
          </Text>
        }
      >
        <Box flexDirection="column">
          <SummaryRow label={tr('Provider', '供应商')} value={form.provider} />
          <SummaryRow label={tr('Endpoint', '接口')} value={form.baseUrl} />
          <SummaryRow label={tr('Protocol', '协议')} value={form.protocol} />
          <SummaryRow
            label={tr('Credential', '凭据')}
            value={
              form.keepExistingCredential
                ? tr('existing (unchanged)', '现有（不变）')
                : form.credentialMode === 'env'
                  ? tr(`environment variable ${form.credentialValue}`, `环境变量 ${form.credentialValue}`)
                  : form.credentialMode === 'inline'
                    ? tr('inline secret (stored in config)', '明文密钥（写入配置）')
                    : tr('none', '无')
            }
          />
          {models ? (
            <SummaryRow
              label={tr('Models', '模型')}
              value={`${models
                .slice(0, 3)
                .map((model) => model!.name)
                .join(
                  ' · ',
                )}${models.length > 3 ? tr(` · +${models.length - 3} more`, ` · 另有 ${models.length - 3} 个`) : ''} (${models.length})`}
            />
          ) : (
            <SummaryRow label={tr('Model', '模型')} value={form.modelId} />
          )}
          {form.reasoning === 'true' && reasoningEfforts.includes(form.reasoningEffort) ? (
            <SummaryRow label={tr('Effort', '推理强度')} value={form.reasoningEffort} />
          ) : null}
          <SummaryRow label={tr('Default', '默认模型')} value={form.setDefault === 'true' ? tr('yes', '是') : tr('no', '否')} />
          {source === 'manual' || selectedModelIds.length === 1 ? (
            <>
              <SummaryRow label={tr('Context', '上下文')} value={form.contextWindow || tr('default', '默认')} />
              <SummaryRow label={tr('Output', '输出限制')} value={form.outputLimit || tr('default', '默认')} />
              <SummaryRow label={tr('Vision', '视觉')} value={form.vision} />
              <SummaryRow label={tr('Tools', '工具调用')} value={form.tools} />
              <SummaryRow label={tr('Reasoning', '推理支持')} value={form.reasoning} />
            </>
          ) : null}
        </Box>
        {reviewPlans.flatMap((plan) => plan.warnings).length > 0 ? (
          <Box marginTop={1} flexDirection="column">
            {reviewPlans
              .flatMap((plan) => plan.warnings)
              .map((warning, index) => (
                <Text key={index} color={theme.yellow}>
                  ⚠ {warning}
                </Text>
              ))}
          </Box>
        ) : null}
        <ReviewChanges plans={reviewPlans} />
        {working ? (
          <Box marginTop={1}>
            <Text color={theme.accent}>
              <Spinner /> {tr('Applying…', '正在写入…')}
            </Text>
          </Box>
        ) : null}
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
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.accent} bold>
                {actionCursor === 0 ? '▸' : ' '} {editMode ? tr('Save changes', '保存修改') : tr('Apply', '应用')}{' '}
                {models && models.length > 1 ? tr(`${models.length} models`, `${models.length} 个模型`) : tr('model', '模型')}
              </Text>
              <Text color={theme.faint}>enter</Text>
            </Box>
          </MouseArea>
        </Box>
        <Box marginTop={1}>
          <MouseArea id="review-edit" compact active={actionCursor === 1} onSelect={editConfiguration}>
            <Box paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.muted}>
                {actionCursor === 1 ? '▸' : ' '} ← {tr('Edit settings', '编辑设置')}
              </Text>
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
      ? tr(`Configure another CLI · ${targetMetadata(candidate!).shortLabel}`, `配置另一个 CLI · ${targetMetadata(candidate!).shortLabel}`)
      : tr('Add another model', '继续添加模型');
    content = (
      <Panel
        title={
          editMode
            ? tr(`${targetMetadata(target).shortLabel} model updated`, `${targetMetadata(target).shortLabel} 模型已更新`)
            : tr(`${targetMetadata(target).shortLabel} configured`, `${targetMetadata(target).shortLabel} 配置完成`)
        }
        aside={<Text color={theme.green}>{tr('success', '成功')}</Text>}
      >
        <Text color={theme.green} bold>
          ✓ {editMode ? tr('Model updated', '模型已更新') : tr('Models written', '模型已写入')}
        </Text>
        <Box marginTop={1}>
          <Text color={theme.muted}>{result}</Text>
        </Box>
        {backupId ? (
          <Box marginTop={1} flexDirection="column">
            <Text color={theme.accent}>
              {tr('Backup', '备份')}: {backupId}
            </Text>
            <Text color={theme.faint}>omc restore {backupId}</Text>
          </Box>
        ) : null}
        <Box marginTop={2} flexDirection="column">
          <MouseArea id="done-continue" active={actionCursor === 0} onSelect={() => continueAfterSuccess(true)}>
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.accent} bold>
                {actionCursor === 0 ? '▸' : ' '} {primaryLabel}
              </Text>
              <Text color={theme.faint}>enter</Text>
            </Box>
          </MouseArea>
          {canSwitchTarget ? (
            <MouseArea id="done-current-cli" compact active={actionCursor === 1} onSelect={() => continueAfterSuccess(false)}>
              <Box paddingX={1} justifyContent="space-between" columnGap={1}>
                <Text color={theme.muted}>
                  {actionCursor === 1 ? '▸' : ' '}{' '}
                  {tr(`Add another model to ${targetMetadata(target).shortLabel}`, `继续为 ${targetMetadata(target).shortLabel} 添加模型`)}
                </Text>
                <Text color={theme.faint}>a / esc</Text>
              </Box>
            </MouseArea>
          ) : null}
          <MouseArea id="done-quit" compact active={actionCursor === quitCursor} onSelect={() => exit()}>
            <Box paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.muted}>
                {actionCursor === quitCursor ? '▸' : ' '} {tr('Quit', '退出')}
              </Text>
              <Text color={theme.faint}>q</Text>
            </Box>
          </MouseArea>
        </Box>
      </Panel>
    );
  } else {
    const returnLabel =
      errorReturnStep === 'manage' ? tr('Back to registered models', '返回已注册模型') : tr('Back to review', '返回检查页');
    content = (
      <Panel
        title={pendingDelete ? tr('Could not delete registered model', '无法删除已注册模型') : tr('Could not apply model', '无法应用模型')}
        aside={<Text color={theme.red}>{tr('error', '错误')}</Text>}
      >
        <Text color={theme.red}>{tuiError ?? tr('Unknown error', '未知错误')}</Text>
        <Box marginTop={2} flexDirection="column">
          <MouseArea id="error-back" active={actionCursor === 0} onSelect={returnFromError}>
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.accent} bold>
                {actionCursor === 0 ? '▸' : ' '} {returnLabel}
              </Text>
              <Text color={theme.faint}>enter / esc</Text>
            </Box>
          </MouseArea>
          <MouseArea id="error-quit" compact active={actionCursor === 1} onSelect={() => exit()}>
            <Box paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.muted}>
                {actionCursor === 1 ? '▸' : ' '} {tr('Quit', '退出')}
              </Text>
              <Text color={theme.faint}>q</Text>
            </Box>
          </MouseArea>
        </Box>
      </Panel>
    );
  }

  const compactTerminal = columns < 80 || rows < 18;
  const sidebarWidth = Math.min(46, Math.max(30, Math.floor(columns * 0.3)));
  const wideTerminal = columns >= 100;
  const sidebarActive = step === 'source' || step === 'welcome' || step === 'done';
  let footerHints: React.ReactNode;
  if (step === 'source') {
    footerHints = (
      <>
        <KeyHint>↑/↓</KeyHint> {tr('source', '来源')} ·{' '}
        {wideTerminal ? (
          <>
            <KeyHint>tab</KeyHint> {tr('registered', '已注册')} ·{' '}
          </>
        ) : null}
        <KeyHint>←/→</KeyHint> CLI · <KeyHint>q</KeyHint> {tr('quit', '退出')}
      </>
    );
  } else if (step === 'provider') {
    footerHints = (
      <>
        <KeyHint>type</KeyHint> {tr('search', '搜索')} · <KeyHint>↑/↓</KeyHint> {tr('move', '移动')} · <KeyHint>enter</KeyHint>{' '}
        {tr('select', '选择')} · <KeyHint>esc</KeyHint> {tr('back', '返回')}
      </>
    );
  } else if (step === 'model') {
    footerHints = (
      <>
        <KeyHint>space</KeyHint> {tr('select', '选择')} · <KeyHint>enter</KeyHint> {tr('confirm', '确认')} · <KeyHint>esc</KeyHint>{' '}
        {tr('back', '返回')}
      </>
    );
  } else if (step === 'manage') {
    footerHints = (
      <>
        <KeyHint>type</KeyHint> {tr('search', '搜索')} · <KeyHint>enter</KeyHint> {tr('delete', '删除')} · <KeyHint>esc</KeyHint>{' '}
        {tr('back', '返回')}
      </>
    );
  } else if (step === 'config') {
    footerHints = (
      <>
        <KeyHint>tab</KeyHint> {tr('field', '字段')} · <KeyHint>←/→</KeyHint> {tr('choice', '选项')} · <KeyHint>enter</KeyHint>{' '}
        {tr('next', '下一步')} · <KeyHint>ctrl+s</KeyHint> {tr('review', '检查')} · <KeyHint>esc</KeyHint> {tr('back', '返回')}
      </>
    );
  } else if (step === 'review') {
    footerHints = (
      <>
        <KeyHint>enter</KeyHint> {tr('apply', '应用')} · <KeyHint>e</KeyHint> {tr('edit', '编辑')} · <KeyHint>esc</KeyHint>{' '}
        {tr('edit', '编辑')}
      </>
    );
  } else if (step === 'delete-confirm') {
    footerHints = (
      <>
        <KeyHint>y</KeyHint> {tr('delete', '删除')} · <KeyHint>n</KeyHint>/<KeyHint>esc</KeyHint> {tr('cancel', '取消')}
      </>
    );
  } else if (step === 'done') {
    footerHints = (
      <>
        <KeyHint>↑/↓</KeyHint> {tr('action', '操作')} · <KeyHint>enter</KeyHint> {tr('run', '执行')} · <KeyHint>q</KeyHint>{' '}
        {tr('quit', '退出')}
      </>
    );
  } else if (step === 'error') {
    footerHints = (
      <>
        <KeyHint>enter</KeyHint> {tr('back', '返回')} · <KeyHint>q</KeyHint> {tr('quit', '退出')}
      </>
    );
  } else {
    footerHints = (
      <>
        <KeyHint>ctrl+c</KeyHint> {tr('quit', '退出')}
      </>
    );
  }
  if (compactTerminal)
    footerHints = (
      <>
        <KeyHint>ctrl+c</KeyHint> {tr('quit', '退出')}
      </>
    );
  return (
    <ThemeContext.Provider value={theme}>
      <MouseRegistryContext.Provider value={mouseRegistry}>
        <WheelContext.Provider value={wheelScroll}>
          <Box flexDirection="column" width={columns} height={Math.max(1, rows - 1)} backgroundColor={theme.bg}>
            <Box height={1} backgroundColor={theme.surfaceRaised} paddingX={1} justifyContent="space-between" columnGap={1}>
              <Box flexDirection="row">
                <Text color={theme.accent} bold>
                  ◆
                </Text>
                <Text color={theme.text} bold>
                  {' '}
                  oh-my-cli
                </Text>
                <Text color={theme.faint}> / models</Text>
              </Box>
              <Box flexDirection="row">
                {!compactTerminal &&
                  detectedTargets.map((entry) => (
                    <MouseArea
                      key={entry.target}
                      id={`header-${entry.target}`}
                      compact
                      active={entry.target === target}
                      onSelect={() => {
                        if (sidebarActive) chooseTarget(entry.target);
                      }}
                    >
                      <Text color={entry.target === target ? theme.accent : theme.faint} bold={entry.target === target}>
                        {entry.target === target ? '▸' : ' '} {targetMetadata(entry.target).shortLabel}
                      </Text>
                    </MouseArea>
                  ))}
              </Box>
            </Box>
            <Box flexDirection="row" flexGrow={1} borderStyle="single" borderColor={theme.border} overflowY="hidden">
              {!compactTerminal ? (
                <Box
                  flexDirection="column"
                  width={sidebarWidth}
                  flexShrink={0}
                  borderRight
                  backgroundColor={theme.surface}
                  paddingX={1}
                  paddingY={1}
                >
                  <Box justifyContent="space-between" columnGap={1}>
                    <Text color={theme.faint} bold>
                      {tr('LOCAL CLIS', '本地 CLI')}
                    </Text>
                    <Text color={theme.faint}>
                      {detectedTargets.filter((entry) => entry.installed).length} {tr('installed', '已安装')}
                    </Text>
                  </Box>
                  <Box height={1} />
                  {detecting ? (
                    <Box marginTop={1}>
                      <Text color={theme.muted}>
                        <Spinner /> {tr('Scanning…', '正在扫描…')}
                      </Text>
                    </Box>
                  ) : null}
                  {detectedTargets.map((entry) => {
                    const active = entry.target === target;
                    const status = !entry.installed
                      ? tr('not installed', '未安装')
                      : !entry.configExists
                        ? tr('not configured', '未配置')
                        : !entry.configValid
                          ? tr('config invalid', '配置无效')
                          : `${entry.modelCount} ${tr('models', '个模型')}`;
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
                        onSelect={() => {
                          if (sidebarActive) chooseTarget(entry.target);
                        }}
                      >
                        <Box justifyContent="space-between" columnGap={1}>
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
                      {sidebarActive ? (
                        step === 'done' ? (
                          <>
                            <KeyHint>↑/↓</KeyHint> {tr('choose action', '选择操作')} · <KeyHint>enter</KeyHint> {tr('run', '执行')}
                          </>
                        ) : (
                          <>
                            <KeyHint>←/→</KeyHint> {tr('switch CLI', '切换 CLI')}
                          </>
                        )
                      ) : (
                        <>
                          <KeyHint>esc</KeyHint> {tr('back to switch CLI', '返回后可切换 CLI')}
                        </>
                      )}
                    </Text>
                  </Box>
                </Box>
              ) : null}
              <Box flexDirection="column" flexGrow={1} minWidth={0} paddingX={1} paddingY={1} overflowX="hidden" overflowY="hidden">
                {compactTerminal ? (
                  <Panel title={tr('Terminal too small', '终端窗口过小')} aside={<Text color={theme.yellow}>80 × 18</Text>}>
                    <Text color={theme.yellow}>{tr('Resize to at least 80 columns × 18 rows.', '请调整到至少 80 列 × 18 行。')}</Text>
                    <Text color={theme.muted}>
                      {tr('Current size', '当前大小')}: {columns} × {rows}
                    </Text>
                  </Panel>
                ) : (
                  <ScrollView key={step}>{content}</ScrollView>
                )}
              </Box>
            </Box>
            <Box height={1} backgroundColor={theme.surfaceRaised} paddingX={1} justifyContent="space-between" columnGap={1}>
              <Box flexDirection="row" paddingRight={2}>
                <Text color={theme.accent}>●</Text>
                <Text color={theme.muted}> {detecting ? tr('detecting', '检测中') : tr('ready', '就绪')}</Text>
                <Text color={theme.faint}>
                  {' '}
                  {source} / {target}
                </Text>
              </Box>
              <Text color={theme.faint}>
                {footerHints}
                {wideTerminal ? <Text> </Text> : null}
                {wideTerminal ? <Text color={theme.faint}>{tr('wheel to scroll', '滚轮滚动')}</Text> : null}
              </Text>
            </Box>
          </Box>
        </WheelContext.Provider>
      </MouseRegistryContext.Provider>
    </ThemeContext.Provider>
  );
}

export async function runTui(options: TargetOptions): Promise<void> {
  const stdout = process.stdout;
  const interactive = Boolean(stdout.isTTY);
  if (interactive) {
    stdout.write('\u001B[?1000h\u001B[?1006h');
  }
  try {
    const instance = render(<TuiApp options={options} />, { alternateScreen: interactive });
    await instance.waitUntilExit();
  } finally {
    if (interactive) {
      stdout.write('\u001B[?1000l\u001B[?1006l');
    }
  }
}
