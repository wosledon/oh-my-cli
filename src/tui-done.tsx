import React from 'react';
import { Box, Text } from 'ink';
import { t, tr } from './i18n.js';
import { targetMetadata } from './targets.js';
import { Panel, useTheme } from './tui-ui.js';
import type { TargetId } from './types.js';

export function DonePanel({
  target,
  editMode,
  result,
  backupId,
}: {
  target: TargetId;
  editMode: boolean;
  result?: string;
  backupId?: string;
}): React.ReactElement {
  const theme = useTheme();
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
    </Panel>
  );
}
