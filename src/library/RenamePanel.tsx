import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { allTracksForRename, getSetting, setSetting } from '../db/database';
import { confirmAction, notify } from '../ui/dialogs';
import { darkKJTheme as theme } from '../ui/theme';
import { fileNameOf, NameStyle, planRenames, RenamePlanItem } from './renamePlan';
import { applyRenames, lastRenameCount, RenameResult, undoLastRename } from './renameRunner';
import { toggleSelected } from './selection';

const STYLE_SETTING = 'library.nameStyle';
const STYLES: { id: NameStyle; label: string }[] = [
  { id: 'artist-title', label: 'Artist - Title' },
  { id: 'disc-artist-title', label: 'Disc - Artist - Title' },
];

function resultText(verb: string, r: RenameResult) {
  let text = `${verb} ${r.renamed} song${r.renamed === 1 ? '' : 's'}.`;
  if (r.failed.length) {
    text += ` ${r.failed.length} could not be renamed:\n` + r.failed.slice(0, 5).map((f) => `• ${f.name}: ${f.error}`).join('\n');
    if (r.failed.length > 5) text += `\n…and ${r.failed.length - 5} more.`;
  }
  return text;
}

/**
 * Gives every song's files one clean name. Shows each change before anything
 * is renamed, lets the KJ untick songs, and can undo the last rename.
 */
export function RenamePanel({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
  const [style, setStyle] = useState<NameStyle>(() => (getSetting(STYLE_SETTING) as NameStyle) || 'artist-title');
  const [busy, setBusy] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(lastRenameCount);

  const plan = useMemo(() => {
    void refreshKey;
    return planRenames(allTracksForRename(), style);
  }, [refreshKey, style]);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  useEffect(() => setSkipped(new Set()), [plan]);
  const chosen = plan.filter((p) => !skipped.has(p.trackId));

  const pickStyle = (s: NameStyle) => {
    setStyle(s);
    setSetting(STYLE_SETTING, s);
  };

  const run = async () => {
    setBusy('Renaming…');
    try {
      const result = await applyRenames(chosen, (done, total) => setBusy(`Renaming… ${done} of ${total}`));
      notify('Done', resultText('Renamed', result));
    } finally {
      setBusy(null);
      setUndoCount(lastRenameCount());
      onChanged();
    }
  };

  const undo = async () => {
    setBusy('Putting names back…');
    try {
      const result = await undoLastRename((done, total) => setBusy(`Putting names back… ${done} of ${total}`));
      notify('Done', resultText('Put back the old names of', result));
    } finally {
      setBusy(null);
      setUndoCount(lastRenameCount());
      onChanged();
    }
  };

  const renderItem = ({ item }: { item: RenamePlanItem }) => {
    const on = !skipped.has(item.trackId);
    return (
      <Pressable
        style={[styles.row, on && styles.rowOn]}
        onPress={() => setSkipped((s) => toggleSelected(s, item.trackId))}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
      >
        <Text style={styles.check}>{on ? '☑' : '☐'}</Text>
        <View style={styles.rowText}>
          <Text style={styles.oldName} numberOfLines={1}>
            {fileNameOf(item.moves.source.from)}
          </Text>
          <Text style={styles.newName} numberOfLines={1}>
            → {item.moves.source.toName}
            {item.moves.cdg || item.moves.lrc ? <Text style={styles.pair}>  (+ {item.moves.cdg ? 'CDG' : 'LRC'})</Text> : null}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Name every song like:</Text>
      <View style={styles.toolbar}>
        {STYLES.map((s) => (
          <Pressable key={s.id} style={[styles.chip, style === s.id && styles.chipOn]} onPress={() => pickStyle(s.id)}>
            <Text style={styles.buttonText}>{s.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.summary}>
        {plan.length
          ? `${plan.length} song${plan.length === 1 ? '' : 's'} would get a new name. Nothing changes until you press Rename. MP3 and CDG files stay paired.`
          : 'Every song already has a clean name.'}
      </Text>
      <View style={styles.toolbar}>
        <Pressable
          style={[styles.button, styles.primary, (!chosen.length || !!busy) && styles.disabled]}
          disabled={!chosen.length || !!busy}
          onPress={() =>
            confirmAction(
              `Rename ${chosen.length} song${chosen.length === 1 ? '' : 's'}?`,
              'Their files get the new names shown. You can undo this afterwards.',
              'Rename',
              run
            )
          }
        >
          <Text style={styles.buttonText}>Rename {chosen.length}</Text>
        </Pressable>
        {undoCount > 0 && (
          <Pressable style={[styles.button, !!busy && styles.disabled]} disabled={!!busy} onPress={undo}>
            <Text style={styles.buttonText}>Undo last rename ({undoCount})</Text>
          </Pressable>
        )}
      </View>
      {busy && <Text style={styles.busy}>{busy}</Text>}
      <FlatList
        data={plan}
        keyExtractor={(p) => p.trackId}
        renderItem={renderItem}
        extraData={skipped}
        initialNumToRender={30}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  label: { color: theme.colors.textSecondary, marginBottom: theme.spacing.xs },
  summary: { color: theme.colors.textSecondary, marginVertical: theme.spacing.sm },
  busy: { color: theme.colors.accent, marginBottom: theme.spacing.sm },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  chip: {
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.card,
  },
  chipOn: { backgroundColor: theme.colors.card, borderColor: theme.colors.accent },
  button: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.sm + 2,
    paddingHorizontal: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  primary: { backgroundColor: '#0077A3' },
  disabled: { opacity: 0.4 },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.xs + 2,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.radius.sm,
  },
  rowOn: { backgroundColor: theme.colors.card },
  check: { color: theme.colors.accent, fontSize: 20, marginRight: theme.spacing.sm },
  rowText: { flex: 1 },
  oldName: { color: theme.colors.textSecondary, fontSize: 12 },
  newName: { color: theme.colors.textPrimary, fontSize: 14, marginTop: 2 },
  pair: { color: theme.colors.textSecondary, fontSize: 12 },
});
