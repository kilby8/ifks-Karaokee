import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Switch, Text, View } from 'react-native';
import { allTracksForDuplicates, deleteTracks } from '../db/database';
import { confirmAction, notify } from '../ui/dialogs';
import { darkKJTheme as theme } from '../ui/theme';
import { deleteFilesFromDevice } from './deleteFiles';
import { copyLabel, extraCopyIds, findDuplicateGroups } from './duplicates';
import { toggleSelected } from './selection';

type Copy = ReturnType<typeof allTracksForDuplicates>[number];

/**
 * Songs that are in the library more than once. The best copy of each song is
 * kept by default and the extra copies are ticked, ready to remove; the KJ can
 * change any tick before removing.
 */
export function DuplicatesPanel({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
  const groups = useMemo(() => {
    void refreshKey;
    return findDuplicateGroups(allTracksForDuplicates());
  }, [refreshKey]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteFiles, setDeleteFiles] = useState(false);

  // Each time the list is rebuilt, start from the suggestion: keep the best, tick the rest.
  useEffect(() => setSelected(new Set(extraCopyIds(groups))), [groups]);

  const chosen = useMemo(
    () => groups.flatMap((g) => g.copies.filter((c) => selected.has(c.id)).map((c) => c.id)),
    [groups, selected]
  );
  const songsLeftWithNoCopy = groups.filter((g) => g.copies.every((c) => selected.has(c.id))).length;

  const runRemove = useCallback(async () => {
    const paths = deleteTracks(chosen);
    let message = `Removed ${chosen.length} extra cop${chosen.length === 1 ? 'y' : 'ies'} from the library.`;
    if (deleteFiles) {
      const { deleted, failed } = await deleteFilesFromDevice(paths);
      message += ` Deleted ${deleted.length} file${deleted.length === 1 ? '' : 's'}.`;
      if (failed.length) message += ` ${failed.length} could not be deleted.`;
    }
    onChanged();
    notify('Done', message);
  }, [chosen, deleteFiles, onChanged]);

  const confirmRemove = () => {
    if (!chosen.length) return;
    let message = deleteFiles
      ? 'They will be removed from the library AND their files will be permanently deleted from this device.'
      : 'They will be removed from the library. The files stay on the device and come back on the next scan.';
    if (songsLeftWithNoCopy) {
      message += `\n\nWarning: ${songsLeftWithNoCopy} song${songsLeftWithNoCopy === 1 ? '' : 's'} will have no copy left.`;
    }
    confirmAction(`Remove ${chosen.length} cop${chosen.length === 1 ? 'y' : 'ies'}?`, message, 'Remove', runRemove);
  };

  const sections = groups.map((g) => ({ key: g.key, head: g.copies[0], data: g.copies }));
  const extraCount = groups.reduce((n, g) => n + g.copies.length - 1, 0);

  if (!groups.length) {
    return <Text style={styles.empty}>No duplicates found. Every song is in the library once.</Text>;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.summary}>
        {groups.length} song{groups.length === 1 ? '' : 's'} with more than one copy · {extraCount} extra
        {' '}cop{extraCount === 1 ? 'y' : 'ies'}. The best copy of each is kept; ticked copies get removed.
      </Text>
      <View style={styles.toolbar}>
        <Pressable style={styles.button} onPress={() => setSelected(new Set(extraCopyIds(groups)))}>
          <Text style={styles.buttonText}>Tick extra copies</Text>
        </Pressable>
        <Pressable style={styles.button} onPress={() => setSelected(new Set())}>
          <Text style={styles.buttonText}>Clear ticks</Text>
        </Pressable>
        <Pressable
          style={[styles.button, styles.danger, !chosen.length && styles.disabled]}
          onPress={confirmRemove}
          disabled={!chosen.length}
        >
          <Text style={styles.buttonText}>Remove ticked ({chosen.length})</Text>
        </Pressable>
      </View>
      <View style={styles.toggleRow}>
        <Switch value={deleteFiles} onValueChange={setDeleteFiles} />
        <Text style={styles.toggleText}>Also delete the files from this device</Text>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(c) => c.id}
        extraData={selected}
        initialNumToRender={40}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text style={styles.songHeader} numberOfLines={1}>
            {section.head.artist} — {section.head.title}
            <Text style={styles.count}>  {section.data.length} copies</Text>
          </Text>
        )}
        renderItem={({ item, index }: { item: Copy; index: number }) => {
          const ticked = selected.has(item.id);
          return (
            <Pressable
              style={[styles.row, ticked && styles.rowTicked]}
              onPress={() => setSelected((s) => toggleSelected(s, item.id))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: ticked }}
            >
              <Text style={styles.check}>{ticked ? '☑' : '☐'}</Text>
              <View style={styles.rowText}>
                <Text style={styles.label}>
                  {copyLabel(item)}
                  {index === 0 ? <Text style={styles.best}>  BEST COPY</Text> : null}
                  {ticked ? <Text style={styles.remove}>  will be removed</Text> : null}
                </Text>
                <Text style={styles.path} numberOfLines={1}>
                  {item.source_path}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  empty: { color: theme.colors.textSecondary, marginTop: theme.spacing.md },
  summary: { color: theme.colors.textSecondary, marginBottom: theme.spacing.sm },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginBottom: theme.spacing.sm },
  button: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.sm + 2,
    paddingHorizontal: theme.spacing.md,
  },
  danger: { backgroundColor: '#B3261E' },
  disabled: { opacity: 0.4 },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginBottom: theme.spacing.sm },
  toggleText: { color: theme.colors.textSecondary },
  songHeader: {
    color: theme.colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.xs,
  },
  count: { color: theme.colors.textSecondary, fontSize: 13, fontWeight: '400' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.xs + 2,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.radius.sm,
  },
  rowTicked: { backgroundColor: theme.colors.card },
  check: { color: theme.colors.accent, fontSize: 20, marginRight: theme.spacing.sm },
  rowText: { flex: 1 },
  label: { color: theme.colors.textPrimary, fontSize: 14 },
  best: { color: theme.colors.success, fontSize: 11, fontWeight: '700' },
  remove: { color: theme.colors.warning, fontSize: 11 },
  path: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
});
