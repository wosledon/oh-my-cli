import React from 'react';
import { Box, Text } from 'ink';
import { t } from './i18n.js';
import { RegisteredModelsSummary } from './tui-components.js';
import type { RegisteredDeleteTarget } from './tui-form.js';
import { KeyHint, MouseArea, Panel, useTheme } from './tui-ui.js';
import type { ConfiguredModel } from './types.js';

export function SourcePage({
  registeredModels,
  registeredError,
  hasRegistered,
  sourceFocus,
  registeredCursor,
  defaultSelector,
  source,
  totalSteps,
  onManage,
  onDelete,
  onSourceChange,
  onSourceFocus,
}: {
  registeredModels: ConfiguredModel[];
  registeredError?: string;
  hasRegistered: boolean;
  sourceFocus: 'source' | 'registered';
  registeredCursor: number;
  defaultSelector?: string;
  source: 'models.dev' | 'manual';
  totalSteps: number;
  onManage: () => void;
  onDelete: (target: RegisteredDeleteTarget) => void;
  onSourceChange: (source: 'models.dev' | 'manual') => void;
  onSourceFocus: (focus: 'source' | 'registered') => void;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <>
      <RegisteredModelsSummary
        models={registeredModels}
        error={registeredError}
        keyboardActive={sourceFocus === 'registered'}
        cursor={registeredCursor}
        onManage={onManage}
        onDelete={onDelete}
        compact
        defaultSelector={defaultSelector}
      />
      <Panel
        title={t('configuration-source')}
        aside={
          <Text color={theme.faint}>
            {t('step')} 1 / {totalSteps}
          </Text>
        }
      >
        <MouseArea
          id="source-manual"
          active={sourceFocus === 'source' && source === 'manual'}
          onSelect={() => {
            onSourceChange('manual');
            onSourceFocus('source');
          }}
        >
          <Box flexDirection="row">
            <Text color={source === 'manual' ? theme.accent : theme.faint} bold>
              {source === 'manual' ? '▸' : ' '}
            </Text>
            <Text> </Text>
            <Text color={source === 'manual' ? theme.text : theme.muted} bold={source === 'manual'}>
              {t('manual-configuration')}
            </Text>
          </Box>
          <Text color={theme.faint}>{t('bring-your-own-endpoint-protocol-and-credentials')}</Text>
        </MouseArea>
        <MouseArea
          id="source-models-dev"
          active={sourceFocus === 'source' && source === 'models.dev'}
          onSelect={() => {
            onSourceChange('models.dev');
            onSourceFocus('source');
          }}
        >
          <Box flexDirection="row">
            <Text color={source === 'models.dev' ? theme.accent : theme.faint} bold>
              {source === 'models.dev' ? '▸' : ' '}
            </Text>
            <Text> </Text>
            <Text color={source === 'models.dev' ? theme.text : theme.muted} bold={source === 'models.dev'}>
              {t('models-dev-catalog')}
            </Text>
          </Box>
          <Text color={theme.faint}>{t('pick-providers-and-coding-models-from-the-public-catalog')}</Text>
        </MouseArea>
        <Box marginTop={1}>
          <Text color={theme.faint}>
            {sourceFocus === 'source' ? (
              <>
                <KeyHint>↑/↓</KeyHint> {t('source')} · <KeyHint>←/→</KeyHint> CLI
                {hasRegistered ? (
                  <>
                    {' '}
                    · <KeyHint>tab</KeyHint> {t('registered')}
                  </>
                ) : null}{' '}
                · <KeyHint>enter</KeyHint> {t('continue')}
              </>
            ) : (
              <>
                <KeyHint>↑/↓</KeyHint> {t('registered')} · <KeyHint>enter</KeyHint> {t('delete')} · <KeyHint>←/→</KeyHint> CLI ·{' '}
                <KeyHint>tab</KeyHint> {t('back')}
              </>
            )}
          </Text>
        </Box>
      </Panel>
    </>
  );
}
