import React from 'react';
import { Box, Text } from 'ink';
import { t, tr } from './i18n.js';
import { targetMetadata } from './targets.js';
import { MouseArea, useTheme } from './tui-ui.js';
import type { TargetId } from './types.js';

function ActionBar({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <Box flexDirection="row" justifyContent="flex-end" columnGap={1} paddingY={1}>
      {children}
    </Box>
  );
}

function PrimaryAction({
  id,
  label,
  onSelect,
  active = true,
}: {
  id: string;
  label: string;
  onSelect: () => void;
  active?: boolean;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <MouseArea id={id} compact active={active} onSelect={onSelect}>
      <Box backgroundColor={active ? theme.accentSoft : undefined} paddingX={1}>
        <Text color={active ? theme.accent : theme.faint} bold>
          {active ? '▸ ' : '  '}
          {label}
        </Text>
      </Box>
    </MouseArea>
  );
}

function SecondaryAction({
  id,
  label,
  onSelect,
  active = false,
}: {
  id: string;
  label: string;
  onSelect: () => void;
  active?: boolean;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <MouseArea id={id} compact active={active} onSelect={onSelect}>
      <Box paddingX={1}>
        <Text color={active ? theme.accent : theme.muted}>{label}</Text>
      </Box>
    </MouseArea>
  );
}

export function SourceActions({ source, onContinue }: { source: 'models.dev' | 'manual'; onContinue: () => void }): React.ReactElement {
  return (
    <ActionBar>
      <PrimaryAction
        id="source-continue"
        label={source === 'models.dev' ? t('browse-models-dev') : t('configure-manually')}
        onSelect={onContinue}
      />
    </ActionBar>
  );
}

export function ConfigActions({
  advancedOpen,
  onToggleAdvanced,
  onReview,
  onBack,
}: {
  advancedOpen: boolean;
  onToggleAdvanced: () => void;
  onReview: () => void;
  onBack: () => void;
}): React.ReactElement {
  return (
    <ActionBar>
      <SecondaryAction
        id="config-advanced"
        label={advancedOpen ? t('hide-advanced-options') : t('show-advanced-options')}
        onSelect={onToggleAdvanced}
      />
      <SecondaryAction id="config-back" label={`← ${t('back')}`} onSelect={onBack} />
      <PrimaryAction id="config-review" label={t('review-configuration')} onSelect={onReview} />
    </ActionBar>
  );
}

export function ReviewActions({
  editMode,
  changedOnly,
  onToggleChanged,
  onApply,
  onEdit,
}: {
  editMode: boolean;
  changedOnly: boolean;
  onToggleChanged: () => void;
  onApply: () => void;
  onEdit: () => void;
}): React.ReactElement {
  return (
    <ActionBar>
      <SecondaryAction
        id="review-changed-only"
        label={changedOnly ? t('all-settings') : t('changed-only')}
        onSelect={onToggleChanged}
        active={changedOnly}
      />
      <SecondaryAction id="review-edit" label={`← ${t('edit-settings')}`} onSelect={onEdit} />
      <PrimaryAction id="review-apply" label={editMode ? t('save-changes') : t('apply')} onSelect={onApply} />
    </ActionBar>
  );
}

export function DoneActions({
  target,
  candidate,
  actionCursor,
  backupId,
  onContinue,
  onUndo,
  onQuit,
}: {
  target: TargetId;
  candidate?: TargetId;
  actionCursor: number;
  backupId?: string;
  onContinue: (switchTarget: boolean) => void;
  onUndo: () => void;
  onQuit: () => void;
}): React.ReactElement {
  const canSwitchTarget = Boolean(candidate && candidate !== target);
  const primaryLabel = canSwitchTarget
    ? tr(`Configure another CLI · ${targetMetadata(candidate!).shortLabel}`, `配置另一个 CLI · ${targetMetadata(candidate!).shortLabel}`)
    : t('add-another-model');
  return (
    <ActionBar>
      {canSwitchTarget ? (
        <SecondaryAction
          id="done-current-cli"
          label={tr(`Add another model to ${targetMetadata(target).shortLabel}`, `继续为 ${targetMetadata(target).shortLabel} 添加模型`)}
          onSelect={() => onContinue(false)}
          active={actionCursor === 1}
        />
      ) : null}
      <PrimaryAction id="done-continue" label={primaryLabel} onSelect={() => onContinue(true)} active={actionCursor === 0} />
      {backupId ? <SecondaryAction id="done-undo" label={`${t('undo')} (u)`} onSelect={onUndo} /> : null}
      <SecondaryAction id="done-quit" label={t('quit')} onSelect={onQuit} active={actionCursor === (canSwitchTarget ? 2 : 1)} />
    </ActionBar>
  );
}

export function DeleteActions({
  working,
  onConfirm,
  onCancel,
}: {
  working: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): React.ReactElement {
  return (
    <ActionBar>
      <SecondaryAction id="delete-cancel" label={t('cancel')} onSelect={onCancel} />
      <PrimaryAction id="delete-confirm" label={t('delete-permanently')} onSelect={onConfirm} active={!working} />
    </ActionBar>
  );
}
