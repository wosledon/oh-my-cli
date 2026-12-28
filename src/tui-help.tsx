import React from 'react';
import { Box, Text } from 'ink';
import packageJson from '../package.json' with { type: 'json' };
import { t, type Locale } from './i18n.js';
import type { ThemeName } from './tui-theme.js';
import { KeyHint, MouseArea, Panel, useTheme } from './tui-ui.js';

export function HelpPanel({
  locale,
  themeName,
  error,
  onLocale,
  onTheme,
  onClose,
}: {
  locale: Locale;
  themeName: ThemeName;
  error?: string;
  onLocale: () => void;
  onTheme: () => void;
  onClose: () => void;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <Panel title={t('help')} aside={<Text color={theme.faint}>v{packageJson.version}</Text>}>
      <Box flexDirection="column">
        <Text color={theme.muted} bold>
          {t('help-shortcuts')}
        </Text>
        <Text>
          <KeyHint>↑/↓</KeyHint> {t('move')} · <KeyHint>enter</KeyHint> {t('confirm')} · <KeyHint>esc</KeyHint> {t('back')}
        </Text>
        <Text>
          <KeyHint>tab</KeyHint> {t('field')} · <KeyHint>←/→</KeyHint> {t('choice')} · <KeyHint>ctrl+s</KeyHint> {t('review')}
        </Text>
        <Text>
          <KeyHint>ctrl+r</KeyHint> {t('reset-field')} · <KeyHint>?</KeyHint> {t('help')} · <KeyHint>ctrl+c</KeyHint> {t('quit')}
        </Text>
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text color={theme.muted} bold>
          {t('help-settings')}
        </Text>
        <MouseArea id="help-locale" compact onSelect={onLocale}>
          <Text color={theme.accent}>
            <KeyHint>l</KeyHint> {t('language')}: {locale}
          </Text>
        </MouseArea>
        <MouseArea id="help-theme" compact onSelect={onTheme}>
          <Text color={theme.accent}>
            <KeyHint>t</KeyHint> {t('theme')}: {themeName}
          </Text>
        </MouseArea>
        <MouseArea id="help-close" compact onSelect={onClose}>
          <Text color={theme.muted}>{t('close')} (esc)</Text>
        </MouseArea>
      </Box>
      {error ? <Text color={theme.red}>{error}</Text> : null}
    </Panel>
  );
}
