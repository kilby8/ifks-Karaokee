import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Switch, Text, View } from 'react-native';
import { allTracksForHealth, deleteTracks } from '../db/database';
import { files } from '../platform/files';
import { confirmAction, notify } from '../ui/dialogs';
import { darkKJTheme as theme } from '../ui/theme';
import { deleteFilesFromDevice } from './deleteFiles';
import { fileIssues, groupIssues, HealthIssue, ISSUE_INFO, quickIssues, removeByDefault } from './healthCheck';
import { toggleSelected } from './selection';

type Track = ReturnType<typeof allTracksForHealth>[number];

/**
 * Library health check. The quick check runs as soon as the tab opens; "Check
 * every file" opens each file to find missing, empty and broken ones. Songs
 * that cannot play are ticked for removal; the KJ decides on the rest.
 */
export function HealthPanel({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
  const tracks = useMemo(() => {
    void refreshKey;
    return allTracksForHealth();
  }, [refreshKey]);
  const [fileResults, setFileResults] = useState<HealthIssue<Track>[] | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const stop = useRef(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteFiles, setDeleteFiles] = useState(false);

  // A rescan or removal changes the library: earlier file results no longer match it.
  useEffect(() => setFileResults(null), [tracks]);

  const issues = useMemo(() => {
    const all = [...(fileResults ?? []), ...quickIssues(tracks)];
    // A song that cannot play is listed once, under its worst problem.
    const seen = new Set<string>();
    return all.filter((i) => (seen.has(i.track.id) ? false : (seen.add(i.track.id), true)));
  }, [tracks, fileResults]);
  const groups = useMemo(() => groupIssues(issues), [issues]);

  useEffect(() => {
    setSelected(new Set(issues.filter(removeByDefault).map((i) => i.track.id)));
  }, [issues]);

  const checkFiles = async () => {
    stop.current = false;
    setProgress('Checking files…');
    try {
      const found = await fileIssues(
        tracks,
        files,
        (done, total) => setProgress(`Checking files… ${done} of ${total}`),
        () => stop.current
      );
      setFileResults(found);
      const stopped = stop.current;
      notify(
        stopped ? 'Stopped' : 'Check finished',
        `${found.length} song${found.length === 1 ? '' : 's'} with missing, empty or broken files${stopped ? ' so far' : ''}.`
      );
    } finally {
      setProgress(null);
    }
  };

  const chosen = issues.filter((i) => selected.has(i.track.id)).map((i) => i.track.id);

  const runRemove = useCallback(async () => {
    const paths = deleteTracks(chosen);
    let message = `Removed ${chosen.length} song${chosen.length === 1 ? '' : 's'} from the library.`;
    if (deleteFiles) {
      const { deleted, failed } = await deleteFilesFromDevice(paths);
      message += ` Deleted ${deleted.length} file${deleted.length === 1 ? '' : 's'}.`;
      if (failed.length) message += ` ${failed.length} could not be deleted.`;
    }
    onChanged();
    notify('Done', message);
  }, [chosen, deleteFiles, onChanged]);

  const confirmRemove = () =>
    confirmAction(
      `Remove ${chosen.length} song${chosen.length === 1 ? '' : 's'}?`,
      deleteFiles
        ? 'They will be removed from the library AND their files will be permanently deleted from this device.'
        : 'They will be removed from the library. Files still on the device come back on the next scan.',
      'Remove',
      runRemove
    );

  const sections = groups.map((g) => ({ kind: g.kind, data: g.issues }));

  return (
    <View style={styles.container}>
      <Text style={styles.summary}>
        {issues.length
          ? `${issues.length} song${issues.length === 1 ? '' : 's'} need${issues.length === 1 ? 's' : ''} a look.`
          : `All ${tracks.length} songs look healthy.`}
        {fileResults ? '' : ' Files not checked yet: "Check every file" finds missing, empty and broken ones.'}
      </Text>
      <View style={styles.toolbar}>
        {progress ? (
          <Pressable style={styles.button} onPress={() => (stop.current = true)}>
            <Text style={styles.buttonText}>Stop</Text>
          </Pressable>
        ) : (
          <Pressable style={[styles.button, styles.primary]} onPress={checkFiles} disabled={!tracks.length}>
            <Text style={styles.buttonText}>Check every file</Text>
          </Pressable>
        )}
        <Pressable
          style={[styles.button, styles.danger, (!chosen.length || !!progress) && styles.disabled]}
          onPress={confirmRemove}
          disabled={!chosen.length || !!progress}
        >
          <Text style={styles.buttonText}>Remove ticked ({chosen.length})</Text>
        </Pressable>
      </View>
      {progress && <Text style={styles.busy}>{progress}</Text>}
      {issues.length > 0 && (
        <View style={styles.toggleRow}>
          <Switch value={deleteFiles} onValueChange={setDeleteFiles} />
          <Text style={styles.toggleText}>Also delete the files from this device</Text>
        </View>
      )}
      <SectionList
        sections={sections}
        keyExtractor={(i) => `${i.kind}:${i.track.id}`}
        extraData={selected}
        initialNumToRender={40}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <View style={styles.header}>
            <Text style={styles.headerTitle}>
              {ISSUE_INFO[section.kind].title}
              <Text style={styles.count}>  {section.data.length}</Text>
            </Text>
            <Text style={styles.help}>{ISSUE_INFO[section.kind].help}</Text>
          </View>
        )}
        renderItem={({ item }) => {
          const ticked = selected.has(item.track.id);
          return (
            <Pressable
              style={[styles.row, ticked && styles.rowTicked]}
              onPress={() => setSelected((s) => toggleSelected(s, item.track.id))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: ticked }}
            >
              <Text style={styles.check}>{ticked ? '☑' : '☐'}</Text>
              <View style={styles.rowText}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.track.artist} — {item.track.title}
                </Text>
                <Text style={styles.path} numberOfLines={1}>
                  {item.sideFile ? `Only the ${item.detail?.split('.').pop()?.toUpperCase()} file · ` : item.detail ? `${item.detail} · ` : ''}
                  {item.track.source_path}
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
  summary: { color: theme.colors.textSecondary, marginBottom: theme.spacing.sm },
  busy: { color: theme.colors.accent, marginBottom: theme.spacing.sm },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginBottom: theme.spacing.sm },
  button: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.sm + 2,
    paddingHorizontal: theme.spacing.md,
  },
  primary: { backgroundColor: '#0077A3' },
  danger: { backgroundColor: '#B3261E' },
  disabled: { opacity: 0.4 },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginBottom: theme.spacing.sm },
  toggleText: { color: theme.colors.textSecondary },
  header: { marginTop: theme.spacing.md, marginBottom: theme.spacing.xs },
  headerTitle: { color: theme.colors.warning, fontSize: 16, fontWeight: '700' },
  count: { color: theme.colors.textSecondary, fontSize: 13, fontWeight: '400' },
  help: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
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
  title: { color: theme.colors.textPrimary, fontSize: 14 },
  path: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
});
