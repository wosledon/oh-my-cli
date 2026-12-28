import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text, render, useApp, useInput, useStdin, useWindowSize } from 'ink';
import Spinner from 'ink-spinner';
import { applyChangePlansWithRollback, applyChangePlansWithRollbackAsync } from './change.js';
import { restoreBackup } from './backup.js';
import { detectTargets, type TargetStatus } from './detect.js';
import { defaultModelSelector } from './defaults.js';
import { writePreferences } from './preferences.js';
import { OhMyCliError } from './errors.js';
import { currentLocale, t, tr } from './i18n.js';
import { COPILOT_REASONING_EFFORTS, fetchModelsDev, modelEffortLevels, modelHasVision, type ModelsDevCatalog } from './models-dev.js';
import { TARGET_ADAPTERS, type TargetOptions } from './registry.js';
import { targetMetadata } from './targets.js';
import { SearchPicker } from './tui-components.js';
import { SourcePage } from './tui-source.js';
import { ConfigForm } from './tui-config.js';
import { DonePanel } from './tui-done.js';
import { ConfigActions, DeleteActions, DoneActions, ReviewActions, SourceActions } from './tui-actions.js';
import { HelpPanel } from './tui-help.js';
import {
  compactPath,
  credentialFocusIndex,
  defaultForm,
  formFromConfiguredModel,
  optionsForDetectedTarget,
  previewRegisteredEntries,
  validateFormDetailed,
  visibleFieldsFor,
  type Field,
  type FormError,
  type FormValues,
  type RegisteredDeleteTarget,
  type Step,
} from './tui-form.js';
import { useMouseInput } from './tui-mouse.js';
import { buildAddInputs } from './tui-add.js';
import { createTheme, resolveThemeName, type MouseAreaMetrics, type ThemeName } from './tui-theme.js';
import { KeyHint, MouseArea, MouseRegistryContext, Panel, ScrollView, SummaryRow, ThemeContext, WheelContext } from './tui-ui.js';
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
  const [helpOpen, setHelpOpen] = useState(false);
  const [locale, setLocale] = useState(currentLocale);
  const [themeName, setThemeName] = useState<ThemeName>(resolveThemeName);
  const [preferenceError, setPreferenceError] = useState<string>();
  const theme = createTheme(themeName);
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
  const [defaultSelector, setDefaultSelector] = useState<string>();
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
  const [formError, setFormError] = useState<FormError>();
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<string>();
  const [tuiError, setTuiError] = useState<string>();
  const [errorReturnStep, setErrorReturnStep] = useState<'review' | 'manage'>('review');
  const [actionCursor, setActionCursor] = useState(0);
  const [reviewPlans, setReviewPlans] = useState<ChangePlan[]>([]);
  const [backupId, setBackupId] = useState<string>();
  const [editMode, setEditMode] = useState(false);
  const [formBaseline, setFormBaseline] = useState<FormValues>(() => defaultForm('copilot'));
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [changedOnly, setChangedOnly] = useState(false);
  const [reviewDiffActive, setReviewDiffActive] = useState(false);
  const [undoConfirm, setUndoConfirm] = useState(false);
  const [applyProgress, setApplyProgress] = useState<{ completed: number; total: number }>();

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
        setDefaultSelector(defaultModelSelector(value, listOptions));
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
    if (step === 'delete-confirm') setActionCursor(1);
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

  function cycleLocale(): void {
    const next = locale === 'en' ? 'zh' : 'en';
    process.env.OH_MY_CLI_LANG = next;
    setLocale(next);
    try {
      writePreferences({ locale: next });
      setPreferenceError(undefined);
    } catch (error) {
      setPreferenceError(error instanceof Error ? error.message : String(error));
    }
  }

  function cycleTheme(): void {
    const order: ThemeName[] = ['dark', 'light', 'high-contrast', 'none'];
    const next = order[(order.indexOf(themeName) + 1) % order.length]!;
    process.env.OH_MY_CLI_THEME = next;
    setThemeName(next);
    try {
      writePreferences({ theme: next });
      setPreferenceError(undefined);
    } catch (error) {
      setPreferenceError(error instanceof Error ? error.message : String(error));
    }
  }

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      exit();
      return;
    }
    if (helpOpen) {
      if (key.escape || input === '?') setHelpOpen(false);
      else if (input === 'l') cycleLocale();
      else if (input === 't') cycleTheme();
      return;
    }
    if (input === '?') {
      setHelpOpen(true);
      return;
    }
    if (step === 'review' && reviewDiffActive) return;
    if (confirmLeave) {
      if (key.escape || input === 'n') setConfirmLeave(false);
      else if (input === 'y') leaveConfig();
      return;
    }
    if ((step === 'welcome' || step === 'source') && input === 'q') {
      exit();
      return;
    }
    if (undoConfirm) {
      if (key.escape || input === 'n') setUndoConfirm(false);
      else if (input === 'y') void confirmUndo();
      return;
    }
    if (step === 'done') {
      if (input === 'u' && backupId) {
        setUndoConfirm(true);
        return;
      }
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
      if ((key.ctrl && input === 'r') || input === '\u0012') {
        suppressTextChange.current = true;
        resetCurrentField();
        return;
      }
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
      if (input === 'c') {
        setChangedOnly((current) => !current);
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
          isDefault: false,
        },
        ...models.map((model) => {
          const isDefault = model.selector === defaultSelector || model.model === defaultSelector;
          return {
            id: `model:${group.provider}/${model.model}`,
            kind: 'model' as const,
            provider: group.provider,
            model: model.model,
            label: model.displayName ?? model.model,
            hint: `${tr(`${model.model} · ${model.protocol} · enter to delete model`, `${model.model} · ${model.protocol} · enter 删除模型`)}${isDefault ? ` · ${t('default')}` : ''}`,
            isDefault,
          };
        }),
      ];
    });
  }, [registeredGroups, manageSearch, defaultSelector]);

  const manageItems = useMemo(
    () => manageEntries.map(({ id, label, hint, isDefault }) => ({ id, label, hint, isDefault })),
    [manageEntries],
  );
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
    setFormBaseline(nextForm);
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
    setActionCursor(0);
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
      setFormBaseline(nextForm);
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
    if (JSON.stringify(form) !== JSON.stringify(formBaseline)) {
      setConfirmLeave(true);
      return;
    }
    leaveConfig();
  }

  function openReview(): boolean {
    const error = validateFormDetailed(target, form, source);
    if (error) {
      setFormError(error);
      const fields = visibleFieldsFor(target, form, true, source, reasoningEfforts);
      const errorKey = error.field === 'inlineKey' ? 'credentialValue' : error.field;
      const errorIndex = fields.findIndex((field) => field.key === errorKey);
      if (errorIndex >= 0) {
        setAdvancedOpen(fields[errorIndex]!.advanced === true);
        setFieldIndex(errorIndex);
      }
      setStep('config');
      return false;
    }
    try {
      const { inputs, applyOptions } = createAddInputs();
      setReviewPlans(inputs.map((input) => TARGET_ADAPTERS[target].add(input, applyOptions)));
    } catch (caught) {
      setFormError({ message: caught instanceof Error ? caught.message : String(caught) });
      setStep('config');
      return false;
    }
    setFormError(undefined);
    setChangedOnly(false);
    setReviewDiffActive(false);
    setActionCursor(0);
    setStep('review');
    return true;
  }

  function editConfiguration() {
    setFieldIndex(credentialFocusIndex(target, form, source));
    setAdvancedOpen(false);
    setFormError(undefined);
    setStep('config');
  }

  function resetCurrentField(): void {
    const fields = visibleFieldsFor(target, form, advancedOpen, source, reasoningEfforts);
    const field = fields[fieldIndex];
    if (!field) return;
    const inputKey = field.key === 'credentialValue' && form.credentialMode === 'inline' ? 'inlineKey' : field.key;
    setForm((current) => ({ ...current, [inputKey]: formBaseline[inputKey] }));
    setFormError(undefined);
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
    setFormBaseline(nextForm);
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
    setFormBaseline(nextForm);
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

  function setRegisteredDefault(entry: RegisteredDeleteTarget): void {
    if (entry.kind !== 'model') return;
    const model = registeredModels.find((item) => item.provider === entry.provider && item.model === entry.model);
    if (!model) return;
    setWorking(true);
    setTuiError(undefined);
    try {
      const values = { ...formFromConfiguredModel(model), setDefault: 'true' };
      const credentialMode = values.credentialMode;
      const credential: AddModelInput['credential'] =
        credentialMode === 'env'
          ? { kind: 'env', explicit: false, envName: values.credentialValue }
          : credentialMode === 'inline'
            ? { kind: 'inline', explicit: false, value: values.inlineKey }
            : { kind: 'none', explicit: false };
      const [input] = buildAddInputs({
        target,
        source: 'manual',
        values,
        selectedModelIds: [],
        provider: undefined,
        reasoningEfforts: target === 'copilot' ? [...COPILOT_REASONING_EFFORTS] : (model.reasoningEfforts ?? []),
        credential,
      });
      const detected = detectedTargetsRef.current.find((entry) => entry.target === target);
      const plan = TARGET_ADAPTERS[target].add(input!, optionsForDetectedTarget(options, detected));
      applyChangePlansWithRollback([() => plan]);
      loadRegisteredModels(target);
      setManageMessage(tr(`Default model set to ${model.selector}.`, `默认模型已设为 ${model.selector}。`));
    } catch (error) {
      setTuiError(error instanceof Error ? error.message : String(error));
      setErrorReturnStep('manage');
      setStep('error');
    } finally {
      setWorking(false);
    }
  }

  function requestDelete(deleteTarget: RegisteredDeleteTarget) {
    setActionCursor(1);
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

  async function confirmUndo(): Promise<void> {
    if (!backupId || working) return;
    setWorking(true);
    setTuiError(undefined);
    try {
      const restored = restoreBackup(backupId);
      setUndoConfirm(false);
      setBackupId(undefined);
      loadRegisteredModels(target);
      setManageMessage(tr(`Restored backup ${restored.id}.`, `已恢复备份 ${restored.id}。`));
      setStep('manage');
    } catch (error) {
      setUndoConfirm(false);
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
    setBackupId(undefined);
    setReviewDiffActive(false);
    setApplyProgress(undefined);
    try {
      const { inputs, applyOptions } = createAddInputs();
      const batch = await applyChangePlansWithRollbackAsync(
        inputs.map((input) => () => TARGET_ADAPTERS[target].add(input, applyOptions)),
        (completed, total) => setApplyProgress({ completed, total }),
      );
      const results = batch.plans.map((plan) => `${plan.selector}\n${plan.changes.map((change) => change.path).join('\n')}`);
      setResult(results.join('\n\n'));
      setBackupId(batch.backupId);
      loadRegisteredModels(target);
      setActionCursor(0);
      setStep('done');
    } catch (error) {
      setTuiError(error instanceof Error ? error.message : String(error));
      setErrorReturnStep('review');
      setStep('error');
    } finally {
      setWorking(false);
      setApplyProgress(undefined);
    }
  }

  function isFormFieldChanged(key: keyof FormValues): boolean {
    return String(form[key]) !== String(formBaseline[key]);
  }

  let content: React.ReactNode;
  const totalSteps = source === 'manual' ? 3 : 4;
  const configStep = source === 'manual' ? 2 : 3;
  const reviewStep = source === 'manual' ? 3 : 4;

  if (helpOpen) {
    content = (
      <HelpPanel
        locale={locale}
        themeName={themeName}
        error={preferenceError}
        onLocale={cycleLocale}
        onTheme={cycleTheme}
        onClose={() => setHelpOpen(false)}
      />
    );
  } else if (confirmLeave) {
    content = (
      <Panel title={t('discard-unsaved-changes')}>
        <Text color={theme.yellow}>{t('your-form-changes-have-not-been-applied')}</Text>
        <Box marginTop={1} flexDirection="column">
          <MouseArea id="leave-keep" active onSelect={() => setConfirmLeave(false)}>
            <Text color={theme.accent}>{t('keep-editing-n-esc')}</Text>
          </MouseArea>
          <MouseArea id="leave-discard" compact onSelect={leaveConfig}>
            <Text color={theme.red}>{t('discard-changes-y')}</Text>
          </MouseArea>
        </Box>
      </Panel>
    );
  } else if (step === 'welcome') {
    content = (
      <Panel title={t('welcome-to-oh-my-cli')}>
        {detecting ? (
          <Box>
            <Text>
              <Spinner /> {t('detecting-installed-clis')}
            </Text>
          </Box>
        ) : (
          <>
            <Text>{t('select-a-detected-cli-on-the-left-then-add-a-model')}</Text>
            <Text color="gray">{t('the-first-installed-cli-is-selected-automatically')}</Text>
          </>
        )}
      </Panel>
    );
  } else if (step === 'source') {
    content = (
      <SourcePage
        registeredModels={registeredModels}
        registeredError={registeredError}
        hasRegistered={registeredKeyboardEntries.length > 0}
        sourceFocus={sourceFocus}
        registeredCursor={registeredCursor}
        defaultSelector={defaultSelector}
        source={source}
        totalSteps={totalSteps}
        onManage={openRegisteredManage}
        onDelete={requestDelete}
        onSourceChange={setSource}
        onSourceFocus={setSourceFocus}
      />
    );
  } else if (step === 'manage') {
    content = (
      <>
        {manageMessage ? (
          <Box marginBottom={1}>
            <Text color={theme.green}>{manageMessage}</Text>
          </Box>
        ) : null}
        <SearchPicker
          title={`${t('registered-models')} · ${targetMetadata(target).shortLabel}`}
          aside={
            <Text color={theme.faint}>
              {registeredModels.length} {t('models')}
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
          onSetDefault={(item) => {
            const entry = manageEntryById.get(item.id);
            if (entry) setRegisteredDefault(entry);
          }}
          onBack={() => setStep('source')}
          error={registeredError}
        />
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
      <Panel title={t('confirm-delete')} aside={<Text color={theme.red}>{t('destructive')}</Text>}>
        <Text color={theme.red} bold>
          {tr(`Delete ${deleteLabel}?`, `删除${deleteLabel}？`)}
        </Text>
        <Box marginTop={1}>
          <Text color={theme.muted}>
            {pendingDelete.kind === 'provider'
              ? t('all-models-registered-under-this-provider-will-be-removed')
              : t('this-removes-the-selected-model-from-the-cli-configuration')}
          </Text>
        </Box>
        {working ? (
          <Box marginTop={1}>
            <Text color={theme.accent}>
              <Spinner /> {t('deleting')}
            </Text>
          </Box>
        ) : null}
      </Panel>
    );
  } else if (step === 'provider') {
    content = (
      <SearchPicker
        title={t('choose-provider')}
        aside={
          <Text color={theme.faint}>
            {t('step')} 2 / 4{catalog?.stale ? t('cached') : ''}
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
        title={`${t('choose-model')} · ${provider?.name ?? ''}`}
        aside={
          <Text color={selectedModelIds.length > 0 ? theme.accent : theme.faint}>
            {t('step')} 2 / 4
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
    content = fields[fieldIndex] ? (
      <ConfigForm
        target={target}
        source={source}
        totalSteps={totalSteps}
        configStep={configStep}
        editMode={editMode}
        form={form}
        baseline={formBaseline}
        fields={fields}
        fieldIndex={fieldIndex}
        advancedOpen={advancedOpen}
        formError={formError}
        onFieldSelect={(field, index) => {
          setFieldIndex(index);
          if (field.choice) cycleChoice(field, 1);
        }}
        onFieldInput={(inputKey, next, isCredentialValue) => {
          if (suppressTextChange.current) {
            suppressTextChange.current = false;
            return;
          }
          setFormError((current) => (current?.field === inputKey ? undefined : current));
          setForm((current) => ({
            ...current,
            [inputKey]: next,
            ...(isCredentialValue && next !== String(current[inputKey]) && current.keepExistingCredential
              ? { keepExistingCredential: false }
              : {}),
          }));
        }}
      />
    ) : null;
  } else if (step === 'review') {
    const models = source === 'models.dev' ? selectedModelIds.map((id) => provider?.models[id]).filter(Boolean) : undefined;
    content = (
      <Panel
        title={models && models.length > 1 ? tr(`Review ${models.length} models`, `检查 ${models.length} 个模型`) : t('review-changes')}
        aside={
          <Text color={theme.faint}>
            {t('step')} {reviewStep} / {totalSteps}
          </Text>
        }
      >
        <Box flexDirection="column">
          {!changedOnly || isFormFieldChanged('provider') ? <SummaryRow label={t('provider')} value={form.provider} /> : null}
          {!changedOnly || isFormFieldChanged('baseUrl') ? <SummaryRow label={t('endpoint')} value={form.baseUrl} /> : null}
          {!changedOnly || isFormFieldChanged('protocol') ? <SummaryRow label={t('protocol')} value={form.protocol} /> : null}
          {!changedOnly ||
          ['credentialMode', 'credentialValue', 'inlineKey', 'keepExistingCredential'].some((key) =>
            isFormFieldChanged(key as keyof FormValues),
          ) ? (
            <SummaryRow
              label={t('credential')}
              value={
                form.keepExistingCredential
                  ? t('existing-unchanged')
                  : form.credentialMode === 'env'
                    ? tr(`environment variable ${form.credentialValue}`, `环境变量 ${form.credentialValue}`)
                    : form.credentialMode === 'inline'
                      ? t('inline-secret-stored-in-config')
                      : t('none')
              }
            />
          ) : null}
          {models ? (
            <SummaryRow
              label={t('models-2')}
              value={`${models
                .slice(0, 3)
                .map((model) => model!.name)
                .join(
                  ' · ',
                )}${models.length > 3 ? tr(` · +${models.length - 3} more`, ` · 另有 ${models.length - 3} 个`) : ''} (${models.length})`}
            />
          ) : !changedOnly || isFormFieldChanged('modelId') ? (
            <SummaryRow label={t('model')} value={form.modelId} />
          ) : null}
          {form.reasoning === 'true' &&
          reasoningEfforts.includes(form.reasoningEffort) &&
          (!changedOnly || isFormFieldChanged('reasoningEffort')) ? (
            <SummaryRow label={t('effort')} value={form.reasoningEffort} />
          ) : null}
          {!changedOnly || isFormFieldChanged('setDefault') ? (
            <SummaryRow label={t('default')} value={form.setDefault === 'true' ? t('yes') : t('no')} />
          ) : null}
          {source === 'manual' || selectedModelIds.length === 1 ? (
            <>
              {!changedOnly || isFormFieldChanged('contextWindow') ? (
                <SummaryRow label={t('context')} value={form.contextWindow || t('default-2')} />
              ) : null}
              {!changedOnly || isFormFieldChanged('outputLimit') ? (
                <SummaryRow label={t('output')} value={form.outputLimit || t('default-2')} />
              ) : null}
              {!changedOnly || isFormFieldChanged('vision') ? <SummaryRow label={t('vision')} value={form.vision} /> : null}
              {!changedOnly || isFormFieldChanged('tools') ? <SummaryRow label={t('tools')} value={form.tools} /> : null}
              {!changedOnly || isFormFieldChanged('reasoning') ? <SummaryRow label={t('reasoning')} value={form.reasoning} /> : null}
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
        <ReviewChanges plans={reviewPlans} active={reviewDiffActive} onActiveChange={setReviewDiffActive} />
        {working ? (
          <Box marginTop={1}>
            <Text color={theme.accent}>
              <Spinner />{' '}
              {applyProgress && applyProgress.total > 1
                ? tr(
                    `Applying ${applyProgress.completed} / ${applyProgress.total} models…`,
                    `正在写入 ${applyProgress.completed} / ${applyProgress.total} 个模型…`,
                  )
                : t('applying')}
            </Text>
          </Box>
        ) : null}
      </Panel>
    );
  } else if (undoConfirm) {
    content = (
      <Panel title={t('undo-confirm')}>
        <Text color={theme.yellow}>{t('undo-warning')}</Text>
        <Box marginTop={1}>
          <Text color={theme.accent}>{backupId}</Text>
        </Box>
        <Box marginTop={1} flexDirection="row" columnGap={2}>
          <MouseArea id="undo-cancel" compact onSelect={() => setUndoConfirm(false)}>
            <Text color={theme.muted}>{t('cancel')} (n / esc)</Text>
          </MouseArea>
          <MouseArea id="undo-confirm" compact onSelect={() => void confirmUndo()}>
            <Text color={theme.red}>{t('undo')} (y)</Text>
          </MouseArea>
        </Box>
      </Panel>
    );
  } else if (step === 'done') {
    content = <DonePanel target={target} editMode={editMode} result={result} backupId={backupId} />;
  } else {
    const returnLabel = errorReturnStep === 'manage' ? t('back-to-registered-models') : t('back-to-review');
    content = (
      <Panel
        title={pendingDelete ? t('could-not-delete-registered-model') : t('could-not-apply-model')}
        aside={<Text color={theme.red}>{t('error')}</Text>}
      >
        <Text color={theme.red}>{tuiError ?? t('unknown-error')}</Text>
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
                {actionCursor === 1 ? '▸' : ' '} {t('quit')}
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
        <KeyHint>↑/↓</KeyHint> {t('source')} ·{' '}
        {wideTerminal ? (
          <>
            <KeyHint>tab</KeyHint> {t('registered')} ·{' '}
          </>
        ) : null}
        <KeyHint>←/→</KeyHint> CLI · <KeyHint>q</KeyHint> {t('quit-2')}
      </>
    );
  } else if (step === 'provider') {
    footerHints = (
      <>
        <KeyHint>type</KeyHint> {t('search')} · <KeyHint>↑/↓</KeyHint> {t('move')} · <KeyHint>enter</KeyHint> {t('select')} ·{' '}
        <KeyHint>esc</KeyHint> {t('back')}
      </>
    );
  } else if (step === 'model') {
    footerHints = (
      <>
        <KeyHint>space</KeyHint> {t('select')} · <KeyHint>enter</KeyHint> {t('confirm')} · <KeyHint>esc</KeyHint> {t('back')}
      </>
    );
  } else if (step === 'manage') {
    footerHints = (
      <>
        <KeyHint>type</KeyHint> {t('search')} · <KeyHint>enter</KeyHint> {t('delete')} · <KeyHint>esc</KeyHint> {t('back')}
      </>
    );
  } else if (step === 'config') {
    footerHints = (
      <>
        <KeyHint>tab</KeyHint> {t('field')} · <KeyHint>←/→</KeyHint> {t('choice')} · <KeyHint>enter</KeyHint> {t('next')} ·{' '}
        <KeyHint>ctrl+s</KeyHint> {t('review')} · <KeyHint>esc</KeyHint> {t('back')}
      </>
    );
  } else if (step === 'review') {
    footerHints = (
      <>
        <KeyHint>enter</KeyHint> {t('apply-2')} · <KeyHint>e</KeyHint> {t('edit')} · <KeyHint>esc</KeyHint> {t('edit')}
      </>
    );
  } else if (step === 'delete-confirm') {
    footerHints = (
      <>
        <KeyHint>y</KeyHint> {t('delete')} · <KeyHint>n</KeyHint>/<KeyHint>esc</KeyHint> {t('cancel-2')}
      </>
    );
  } else if (step === 'done') {
    footerHints = (
      <>
        <KeyHint>↑/↓</KeyHint> {t('action')} · <KeyHint>enter</KeyHint> {t('run')} · <KeyHint>q</KeyHint> {t('quit-2')}
      </>
    );
  } else if (step === 'error') {
    footerHints = (
      <>
        <KeyHint>enter</KeyHint> {t('back')} · <KeyHint>q</KeyHint> {t('quit-2')}
      </>
    );
  } else {
    footerHints = (
      <>
        <KeyHint>ctrl+c</KeyHint> {t('quit-2')}
      </>
    );
  }
  if (compactTerminal)
    footerHints = (
      <>
        <KeyHint>ctrl+c</KeyHint> {t('quit-2')}
      </>
    );
  if (helpOpen)
    footerHints = (
      <>
        <KeyHint>esc</KeyHint> {t('close')} · <KeyHint>l</KeyHint> {t('language')} · <KeyHint>t</KeyHint> {t('theme')}
      </>
    );
  const scrollFooter =
    helpOpen || undoConfirm ? undefined : step === 'source' ? (
      <SourceActions source={source} onContinue={continueFromSource} />
    ) : step === 'config' ? (
      <ConfigActions
        advancedOpen={advancedOpen}
        onToggleAdvanced={advancedOpen ? hideAdvancedFields : showAdvancedFields}
        onReview={openReview}
        onBack={goBackFromConfig}
      />
    ) : step === 'review' ? (
      <ReviewActions
        editMode={editMode}
        changedOnly={changedOnly}
        onToggleChanged={() => setChangedOnly((current) => !current)}
        onApply={() => {
          if (working || !openReview()) return;
          void applyModels();
        }}
        onEdit={editConfiguration}
      />
    ) : step === 'done' ? (
      <DoneActions
        target={target}
        candidate={nextTarget()}
        actionCursor={actionCursor}
        backupId={backupId}
        onContinue={continueAfterSuccess}
        onUndo={() => setUndoConfirm(true)}
        onQuit={exit}
      />
    ) : step === 'delete-confirm' ? (
      <DeleteActions
        working={working}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          setPendingDelete(undefined);
          setStep('manage');
        }}
      />
    ) : undefined;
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
                <MouseArea id="header-help" compact onSelect={() => setHelpOpen(true)}>
                  <Text color={theme.accent} bold>
                    {' '}
                    ?{' '}
                  </Text>
                </MouseArea>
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
                      {t('local-clis')}
                    </Text>
                    <Text color={theme.faint}>
                      {detectedTargets.filter((entry) => entry.installed).length} {t('installed')}
                    </Text>
                  </Box>
                  <Box height={1} />
                  {detecting ? (
                    <Box marginTop={1}>
                      <Text color={theme.muted}>
                        <Spinner /> {t('scanning')}
                      </Text>
                    </Box>
                  ) : null}
                  {detectedTargets.map((entry) => {
                    const active = entry.target === target;
                    const status = !entry.installed
                      ? t('not-installed')
                      : !entry.configExists
                        ? t('not-configured')
                        : !entry.configValid
                          ? t('config-invalid')
                          : `${entry.modelCount} ${t('models')}`;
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
                            <KeyHint>↑/↓</KeyHint> {t('choose-action')} · <KeyHint>enter</KeyHint> {t('run')}
                          </>
                        ) : (
                          <>
                            <KeyHint>←/→</KeyHint> {t('switch-cli')}
                          </>
                        )
                      ) : (
                        <>
                          <KeyHint>esc</KeyHint> {t('back-to-switch-cli')}
                        </>
                      )}
                    </Text>
                  </Box>
                </Box>
              ) : null}
              <Box flexDirection="column" flexGrow={1} minWidth={0} paddingX={1} paddingY={1} overflowX="hidden" overflowY="hidden">
                {compactTerminal ? (
                  <Panel title={t('terminal-too-small')} aside={<Text color={theme.yellow}>80 × 18</Text>}>
                    <Text color={theme.yellow}>{t('resize-to-at-least-80-columns-18-rows')}</Text>
                    <Text color={theme.muted}>
                      {t('current-size')}: {columns} × {rows}
                    </Text>
                  </Panel>
                ) : (
                  <ScrollView key={step} footer={scrollFooter}>
                    {content}
                  </ScrollView>
                )}
              </Box>
            </Box>
            <Box height={1} backgroundColor={theme.surfaceRaised} paddingX={1} justifyContent="space-between" columnGap={1}>
              <Box flexDirection="row" paddingRight={2}>
                <Text color={theme.accent}>●</Text>
                <Text color={theme.muted}> {detecting ? t('detecting') : t('ready')}</Text>
                <Text color={theme.faint}>
                  {' '}
                  {source} / {target}
                </Text>
              </Box>
              <Text color={theme.faint}>
                {footerHints}
                {wideTerminal ? <Text> </Text> : null}
                {wideTerminal ? <Text color={theme.faint}>{t('wheel-to-scroll')}</Text> : null}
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
