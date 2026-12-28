import React from 'react';
import { Box, Text } from 'ink';
import { t, tr } from './i18n.js';
import { targetMetadata } from './targets.js';
import { MouseArea, Panel, useTheme } from './tui-ui.js';
import type { TargetId } from './types.js';

export function DonePanel({
  target,
  candidate,
  editMode,
  result,
  backupId,
  actionCursor,
  onContinue,
  onQuit,
}: {
  target: TargetId;
  candidate?: TargetId;
  editMode: boolean;
  result?: string;
  backupId?: string;
  actionCursor: number;
  onContinue: (switchTarget: boolean) => void;
  onQuit: () => void;
}): React.ReactElement {
  const theme = useTheme();
  const canSwitchTarget = Boolean(candidate && candidate !== target);
  const quitCursor = canSwitchTarget ? 2 : 1;
  const primaryLabel = canSwitchTarget
    ? tr(`Configure another CLI · ${targetMetadata(candidate!).shortLabel}`, `配置另一个 CLI · ${targetMetadata(candidate!).shortLabel}`)
    : t('add-another-model');
  return (
    <Panel
      title={
        editMode
          ? tr(`${targetMetadata(target).shortLabel} model updated`, `${targetMetadata(target).shortLabel} 模型已更新`)
          : tr(`${targetMetadata(target).shortLabel} configured`, `${targetMetadata(target).shortLabel} 配置完成`)
      }
      aside={<Text color={theme.green}>{t('success')}</Text>}
    >
      <Text color={theme.green} bold>
        ✓ {editMode ? t('model-updated') : t('models-written')}
      </Text>
      <Box marginTop={1}>
        <Text color={theme.muted}>{result}</Text>
      </Box>
      {backupId ? (
        <Box marginTop={1} flexDirection="column">
          <Text color={theme.accent}>
            {t('backup')}: {backupId}
          </Text>
          <Text color={theme.faint}>omc restore {backupId}</Text>
        </Box>
      ) : null}
      <Box marginTop={2} flexDirection="column">
        <MouseArea id="done-continue" active={actionCursor === 0} onSelect={() => onContinue(true)}>
          <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between" columnGap={1}>
            <Text color={theme.accent} bold>
              {actionCursor === 0 ? '▸' : ' '} {primaryLabel}
            </Text>
            <Text color={theme.faint}>enter</Text>
          </Box>
        </MouseArea>
        {canSwitchTarget ? (
          <MouseArea id="done-current-cli" compact active={actionCursor === 1} onSelect={() => onContinue(false)}>
            <Box paddingX={1} justifyContent="space-between" columnGap={1}>
              <Text color={theme.muted}>
                {actionCursor === 1 ? '▸' : ' '}{' '}
                {tr(`Add another model to ${targetMetadata(target).shortLabel}`, `继续为 ${targetMetadata(target).shortLabel} 添加模型`)}
              </Text>
              <Text color={theme.faint}>a / esc</Text>
            </Box>
          </MouseArea>
        ) : null}
        <MouseArea id="done-quit" compact active={actionCursor === quitCursor} onSelect={onQuit}>
          <Box paddingX={1} justifyContent="space-between" columnGap={1}>
            <Text color={theme.muted}>
              {actionCursor === quitCursor ? '▸' : ' '} {t('quit')}
            </Text>
            <Text color={theme.faint}>q</Text>
          </Box>
        </MouseArea>
      </Box>
    </Panel>
  );
}
