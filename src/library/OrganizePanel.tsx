import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { allTracksForOrganize, getSetting, setSetting } from '../db/database';
import { confirmAction, notify } from '../ui/dialogs';
import { darkKJTheme as theme } from '../ui/theme';
import { FolderStyle, OrganizePlanItem, planOrganize } from './organizePlan';
import { applyOrganize, lastOrganizeCount, OrganizeResult, undoLastOrganize } from './organizeRunner';
import { fileNameOf } from './renamePlan';
import { getLibraryFolder } from './scanLibrary';
import { toggleSelected } from './selection';

const STYLE_SETTING = 'library.folderStyle';
const STYLES: { id: FolderStyle; label: string; example: string }[] = [
  { id: 'artist', label: 'Artist', example: 'Oasis/' },
  { id: 'letter-artist', label: 'Letter / Artist', example: 'O/Oasis/' },
];

function resultText(verb: string, r: OrganizeResult) {
  let text = `${verb} ${r.moved} song${r.moved === 1 ? '' : 's'}.`;
  if (r.failed.length) {
    text += ` ${r.failed.length} could not be moved:\n` + r.failed.slice(0, 5).map((f) => `• ${f.name}: ${f.error}`).join('\n');
    if (r.failed.length > 5) text += `\n…and ${r.failed.length - 5} more.`;
  }
  return text;
}

/**
 * Sorts the karaoke folder into a folder per artist. Shows every move first,
 * lets the KJ untick songs, and can undo the last organize.
 */
export function OrganizePanel({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
  const root = getLibraryFolder();
  const [style, setStyle] = useState<FolderStyle>(() => (getSetting(STYLE_SETTING) as FolderStyle) || 'artist');
  const [busy, setBusy] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(lastOrganizeCount);

  const plan = useMemo(() => {
    void refreshKey;
    return root ? planOrganize(root, allTracksForOrganize(), style) : [];
  }, [refreshKey, style, root]);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  useEffect(() => setSkipped(new Set()), [plan]);
  const chosen = plan.filter((p) => !skipped.has(p.trackId));

  const pickStyle = (s: FolderStyle) => {
    setStyle(s);
    setSetting(STYLE_SETTING, s);
  };

  const run = async () => {
    if (!root) return;
    setBusy('Moving…');
    try {
      const result = await applyOrganize(root, chosen, (done, total) => setBusy(`Moving… ${done} of ${total}`));
      notify('Done', resultText('Moved', result));
    } finally {
      setBusy(null);
      setUndoCount(lastOrganizeCount());
      onChanged();
    }
  };

  const undo = async () => {
    setBusy('Moving songs back…');
    try {
      const result = await undoLastOrganize((done, total) => setBusy(`Moving songs back… ${done} of ${total}`));
      notify('Done', resultText('Moved back', result));
    } finally {
      setBusy(null);
      setUndoCount(lastOrganizeCount());
      onChanged();
    }
  };

  if (!root) return <Text style={styles.summary}>Choose your karaoke folder first.</Text>;

  const renderItem = ({ item }: { item: OrganizePlanItem }) => {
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
          <Text style={styles.name} numberOfLines={1}>
            {fileNameOf(item.files[0])}
            {item.files.length > 1 ? <Text style={styles.pair}>  (+ {item.files.length - 1} more)</Text> : null}
          </Text>
          <Text style={styles.folder} numberOfLines={1}>
            → {item.folders.join(' / ')} /
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Put each song in a folder by:</Text>
      <View style={styles.toolbar}>
        {STYLES.map((s) => (
          <Pressable key={s.id} style={[styles.chip, style === s.id && styles.chipOn]} onPress={() => pickStyle(s.id)}>
            <Text style={styles.buttonText}>{s.label}</Text>
            <Text style={styles.example}>{s.example}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.summary}>
        {plan.length
          ? `${plan.length} song${plan.length === 1 ? '' : 's'} would move into artist folders inside your karaoke folder. File names stay the same, MP3 and CDG move together, and nothing moves until you press Move.`
          : 'Every song is already in its artist folder.'}
      </Text>
      <View style={styles.toolbar}>
        <Pressable
          style={[styles.button, styles.primary, (!chosen.length || !!busy) && styles.disabled]}
          disabled={!chosen.length || !!busy}
          onPress={() =>
            confirmAction(
              `Move ${chosen.length} song${chosen.length === 1 ? '' : 's'}?`,
              'Their files move into the folders shown. You can undo this afterwards.',
              'Move',
              run
            )
          }
        >
          <Text style={styles.buttonText}>Move {chosen.length}</Text>
        </Pressable>
        {undoCount > 0 && (
          <Pressable style={[styles.button, !!busy && styles.disabled]} disabled={!!busy} onPress={undo}>
            <Text style={styles.buttonText}>Undo last organize ({undoCount})</Text>
          </Pressable>
        )}
      </View>
      {busy && <Text style={styles.busy}>{busy}</Text>}
      <FlatList data={plan} keyExtractor={(p) => p.trackId} renderItem={renderItem} extraData={skipped} initialNumToRender={30} />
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
  example: { color: theme.colors.textSecondary, fontSize: 11, marginTop: 2 },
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
  name: { color: theme.colors.textPrimary, fontSize: 14 },
  pair: { color: theme.colors.textSecondary, fontSize: 12 },
  folder: { color: theme.colors.accent, fontSize: 12, marginTop: 2 },
});
