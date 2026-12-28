import { validateProtocol } from './mapping.js';
import type { ConfiguredModel, TargetId } from './types.js';
import { validateHttpUrl } from './util.js';

export interface DiagnosticIssue {
  target: TargetId;
  severity: 'warning' | 'error';
  message: string;
}

export function diagnoseModels(target: TargetId, models: ConfiguredModel[]): DiagnosticIssue[] {
  const issues: DiagnosticIssue[] = [];
  const selectors = new Set<string>();
  for (const model of models) {
    if (selectors.has(model.selector)) {
      issues.push({ target, severity: 'error', message: `Duplicate model selector: ${model.selector}.` });
    }
    selectors.add(model.selector);
    try {
      validateHttpUrl(model.baseUrl);
    } catch {
      issues.push({ target, severity: 'error', message: `${model.selector} has an invalid base URL.` });
    }
    try {
      validateProtocol(target, model.protocol);
    } catch {
      issues.push({ target, severity: 'error', message: `${model.selector} uses unsupported protocol ${model.protocol}.` });
    }
    if (model.reasoning === false && model.reasoningEfforts && model.reasoningEfforts.length > 0) {
      issues.push({ target, severity: 'warning', message: `${model.selector} declares reasoning efforts but reasoning is disabled.` });
    }
  }
  return issues;
}
