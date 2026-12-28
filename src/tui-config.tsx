import React from 'react';
import { Box, Text } from 'ink';
import TextInput from 'ink-text-input';
import { t, tr } from './i18n.js';
import type { Field, FormValues } from './tui-form.js';
import { targetMetadata } from './targets.js';
import { HorizontalChoice, KeyHint, MouseArea, Panel, useTheme } from './tui-ui.js';
import type { TargetId } from './types.js';

export function ConfigForm({
  target,
  source,
  totalSteps,
  configStep,
  editMode,
  form,
  fields,
  fieldIndex,
  advancedOpen,
  formError,
  onFieldSelect,
  onFieldInput,
  onToggleAdvanced,
  onReview,
  onBack,
}: {
  target: TargetId;
  source: 'models.dev' | 'manual';
  totalSteps: number;
  configStep: number;
  editMode: boolean;
  form: FormValues;
  fields: Field[];
  fieldIndex: number;
  advancedOpen: boolean;
  formError?: string;
  onFieldSelect: (field: Field, index: number) => void;
  onFieldInput: (key: keyof FormValues, value: string, isCredentialValue: boolean) => void;
  onToggleAdvanced: () => void;
  onReview: () => void;
  onBack: () => void;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <Panel
      title={
        editMode
          ? tr(`Edit ${targetMetadata(target).label} model`, `编辑 ${targetMetadata(target).label} 模型`)
          : tr(`Configure ${targetMetadata(target).label} model`, `配置 ${targetMetadata(target).label} 模型`)
      }
      aside={
        <Text color={theme.faint}>
          {t('step')} {configStep} / {totalSteps} · {source === 'models.dev' ? t('shared-settings') : t('manual-settings')}
        </Text>
      }
    >
      {fields.map((item, index) => {
        const active = index === fieldIndex;
        const isCredentialValue = item.key === 'credentialValue';
        const inputKey = isCredentialValue && form.credentialMode === 'inline' ? 'inlineKey' : item.key;
        const value = form[inputKey];
        const label = isCredentialValue ? (form.credentialMode === 'inline' ? t('api-key') : t('api-key-env-var')) : item.label;
        const placeholder = isCredentialValue
          ? form.credentialMode === 'inline'
            ? form.keepExistingCredential
              ? t('existing-key-unchanged')
              : t('paste-api-key')
            : 'OPENAI_API_KEY'
          : item.placeholder;
        return (
          <MouseArea key={item.key} id={`field-${item.key}`} active={active} onSelect={() => onFieldSelect(item, index)}>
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
                  onChange={(next: string) => onFieldInput(inputKey, next, isCredentialValue)}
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
                    ? t('existing-credential-will-be-kept-unchanged-edit-the-value-to-rep')
                    : t('the-key-itself-is-not-written-to-config')}
                </Text>
                {form.credentialValue.trim() ? (
                  <Text color={process.env[form.credentialValue.trim()] ? theme.green : theme.yellow}>
                    {'   '}
                    {process.env[form.credentialValue.trim()]
                      ? t('environment-variable-is-set')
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
                  ? t('existing-credential-will-be-kept-unchanged-type-a-key-to-replace')
                  : t('the-pasted-key-is-stored-in-plain-text-in-config')}
              </Text>
            ) : null}
            {isCredentialValue && form.credentialMode === 'none' ? (
              <Text color={theme.faint}> {t('use-this-for-local-or-unauthenticated-endpoints')}</Text>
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
        <MouseArea id="config-advanced" compact onSelect={onToggleAdvanced}>
          <Box paddingX={1} justifyContent="space-between" columnGap={1}>
            <Text color={theme.muted}>{advancedOpen ? t('hide-advanced-options') : t('show-advanced-options')}</Text>
            <Text color={theme.faint}>{advancedOpen ? 'shift+tab' : 'tab at end'}</Text>
          </Box>
        </MouseArea>
        <MouseArea id="config-review" active onSelect={onReview}>
          <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between" columnGap={1}>
            <Text color={theme.accent} bold>
              ▸ {t('review-configuration')}
            </Text>
            <Text color={theme.faint}>ctrl+s</Text>
          </Box>
        </MouseArea>
        <MouseArea id="config-back" compact onSelect={onBack}>
          <Box paddingX={1} justifyContent="space-between" columnGap={1}>
            <Text color={theme.muted}>← {t('back-2')}</Text>
            <Text color={theme.faint}>esc</Text>
          </Box>
        </MouseArea>
      </Box>
      <Box marginTop={1}>
        <Text color={theme.faint}>
          <KeyHint>↑/↓</KeyHint> {t('or')} <KeyHint>tab</KeyHint> {t('field')} · <KeyHint>←/→</KeyHint> {t('choice')} ·<Text> </Text>
          <KeyHint>enter</KeyHint> {t('next')} · <KeyHint>ctrl+s</KeyHint> {t('review')} · <KeyHint>esc</KeyHint> {t('back')}
        </Text>
      </Box>
    </Panel>
  );
}
