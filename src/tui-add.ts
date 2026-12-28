import { COPILOT_REASONING_EFFORTS, modelEffortLevels, modelHasVision } from './models-dev.js';
import type { FormValues } from './tui-form.js';
import type { AddModelInput, ModelsDevProvider, Protocol, TargetId } from './types.js';
import { parseBoolean, parsePositiveInt } from './util.js';

export function buildAddInputs({
  target,
  source,
  values,
  selectedModelIds,
  provider,
  reasoningEfforts,
  credential,
}: {
  target: TargetId;
  source: 'models.dev' | 'manual';
  values: FormValues;
  selectedModelIds: string[];
  provider?: ModelsDevProvider;
  reasoningEfforts: string[];
  credential: AddModelInput['credential'];
}): AddModelInput[] {
  const modelIds = source === 'models.dev' ? selectedModelIds : [values.modelId.trim()];
  const selectedEffort =
    values.reasoning === 'true' && reasoningEfforts.includes(values.reasoningEffort) ? values.reasoningEffort : undefined;
  return modelIds.map((model, index): AddModelInput => {
    const selectedModel = provider?.models[model];
    return {
      target,
      provider: values.provider.trim(),
      providerDisplayName: values.providerDisplayName.trim() || undefined,
      model,
      displayName: source === 'models.dev' ? selectedModel?.name : values.modelDisplayName.trim() || undefined,
      baseUrl: values.baseUrl.trim(),
      protocol: values.protocol as Protocol,
      credential,
      contextWindow:
        source === 'models.dev'
          ? selectedModel?.limit?.context
          : values.contextWindow.trim()
            ? parsePositiveInt(values.contextWindow, 'Context window')
            : undefined,
      outputLimit:
        source === 'models.dev'
          ? selectedModel?.limit?.output
          : values.outputLimit.trim()
            ? parsePositiveInt(values.outputLimit, 'Output limit')
            : undefined,
      vision:
        source === 'models.dev'
          ? selectedModel
            ? modelHasVision(selectedModel)
            : undefined
          : parseBoolean(values.vision, 'Vision support'),
      tools: source === 'models.dev' ? (selectedModel?.tool_call ?? true) : parseBoolean(values.tools, 'Tool calling'),
      reasoning:
        source === 'models.dev'
          ? selectedModel
            ? (selectedModel.reasoning ?? modelEffortLevels(selectedModel).length > 0)
            : undefined
          : parseBoolean(values.reasoning, 'Reasoning support'),
      reasoningEffort: source === 'manual' || selectedModelIds.length === 1 ? selectedEffort : undefined,
      reasoningEfforts:
        source === 'models.dev'
          ? selectedModel
            ? modelEffortLevels(selectedModel)
            : undefined
          : target === 'copilot'
            ? [...COPILOT_REASONING_EFFORTS]
            : selectedEffort
              ? [selectedEffort]
              : undefined,
      setDefault: index === 0 ? parseBoolean(values.setDefault, 'Set as default model') : false,
    };
  });
}
