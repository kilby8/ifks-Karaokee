import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { deleteTracks, findLibraryTracks, LibraryTrack } from '../db/database';
import { confirmAction, notify } from '../ui/dialogs';
import { darkKJTheme as theme } from '../ui/theme';
import { DuplicatesPanel } from './DuplicatesPanel';
import { HealthPanel } from './HealthPanel';
import { OrganizePanel } from './OrganizePanel';
import { RenamePanel } from './RenamePanel';
import { deleteFilesFromDevice } from './deleteFiles';
import { ScanPanel } from './ScanPanel';
import { buildLibraryFilter } from './librarySearch';
import { allSelected, toggleSelectAll, toggleSelected, visibleSelection } from './selection';

const MODE_LABELS = { all: 'All songs', duplicates: 'Duplicates', rename: 'Fix names', organize: 'Folders', health: 'Health check' };

/**
 * Library cleanup screen: search file names (e.g. "instrumental"), select all
 * matches, and delete them from the library — optionally from the device too.
 */
export function LibraryManager() {
  const [term, setTerm] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [mode, setMode] = useState<'all' | 'duplicates' | 'rename' | 'organize' | 'health'>('all');

  const tracks = useMemo(() => {
    void refresh;
    return findLibraryTracks(buildLibraryFilter(term));
  }, [term, refresh]);
  const visibleIds = useMemo(() => tracks.map((t) => t.id), [tracks]);
  const chosen = visibleSelection(selected, visibleIds);
  const everySelected = allSelected(selected, visibleIds);

  const runDelete = useCallback(async () => {
    const paths = deleteTracks(chosen);
    let message = `Removed ${chosen.length} song${chosen.length === 1 ? '' : 's'} from the library.`;
    if (deleteFiles) {
      const { deleted, failed } = await deleteFilesFromDevice(paths);
      message += ` Deleted ${deleted.length} file${deleted.length === 1 ? '' : 's'}.`;
      if (failed.length) message += ` ${failed.length} could not be deleted.`;
    }
    setSelected(new Set());
    setRefresh((n) => n + 1);
    notify('Done', message);
  }, [chosen, deleteFiles]);

  const confirmDelete = () => {
    if (!chosen.length) return;
    confirmAction(
      `Delete ${chosen.length} song${chosen.length === 1 ? '' : 's'}?`,
      deleteFiles
        ? 'They will be removed from the library AND their files will be permanently deleted from this device.'
        : 'They will be removed from the library. The files stay on the device and come back on the next scan.',
      'Delete',
      runDelete
    );
  };

  const renderItem = ({ item }: { item: LibraryTrack }) => {
    const isSelected = selected.has(item.id);
    return (
      <Pressable
        style={[styles.row, isSelected && styles.rowSelected]}
        onPress={() => setSelected((s) => toggleSelected(s, item.id))}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isSelected }}
      >
        <Text style={styles.check}>{isSelected ? '☑' : '☐'}</Text>
        <View style={styles.rowText}>
          <Text style={styles.title} numberOfLines={1}>
            {item.artist} — {item.title}
          </Text>
          <Text style={styles.path} numberOfLines={1}>
            {item.extension} · {item.source_path}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.container}>
      <ScanPanel onScanned={() => setRefresh((n) => n + 1)} />
      <View style={styles.modes}>
        {(['all', 'duplicates', 'rename', 'organize', 'health'] as const).map((m) => (
          <Pressable
            key={m}
            style={[styles.mode, mode === m && styles.modeActive]}
            onPress={() => setMode(m)}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === m }}
          >
            <Text style={styles.buttonText}>{MODE_LABELS[m]}</Text>
          </Pressable>
        ))}
      </View>
      {mode === 'duplicates' ? (
        <DuplicatesPanel refreshKey={refresh} onChanged={() => setRefresh((n) => n + 1)} />
      ) : mode === 'health' ? (
        <HealthPanel refreshKey={refresh} onChanged={() => setRefresh((n) => n + 1)} />
      ) : mode === 'organize' ? (
        <OrganizePanel refreshKey={refresh} onChanged={() => setRefresh((n) => n + 1)} />
      ) : mode === 'rename' ? (
        <RenamePanel refreshKey={refresh} onChanged={() => setRefresh((n) => n + 1)} />
      ) : (
      <>
      <TextInput
        style={styles.search}
        value={term}
        onChangeText={setTerm}
        placeholder='Search file names, e.g. "instrumental"'
        placeholderTextColor={theme.colors.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      <View style={styles.toolbar}>
        <Pressable
          style={styles.button}
          onPress={() => setSelected((s) => toggleSelectAll(s, visibleIds))}
          disabled={!visibleIds.length}
        >
          <Text style={styles.buttonText}>
            {everySelected ? 'Clear selection' : `Select all (${visibleIds.length})`}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.button, styles.danger, !chosen.length && styles.disabled]}
          onPress={confirmDelete}
          disabled={!chosen.length}
        >
          <Text style={styles.buttonText}>Delete selected ({chosen.length})</Text>
        </Pressable>
      </View>
      <View style={styles.toggleRow}>
        <Switch value={deleteFiles} onValueChange={setDeleteFiles} />
        <Text style={styles.toggleText}>Also delete the files from this device</Text>
      </View>
      <FlatList
        data={tracks}
        keyExtractor={(t) => t.id}
        renderItem={renderItem}
        extraData={selected}
        initialNumToRender={30}
        ListEmptyComponent={<Text style={styles.path}>No matching songs.</Text>}
      />
      </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginBottom: theme.spacing.sm },
  mode: {
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.card,
  },
  modeActive: { backgroundColor: theme.colors.card, borderColor: theme.colors.accent },
  search: {
    backgroundColor: theme.colors.card,
    color: theme.colors.textPrimary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm + 4,
    fontSize: 16,
  },
  toolbar: { flexDirection: 'row', gap: theme.spacing.sm, marginVertical: theme.spacing.sm },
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.radius.sm,
  },
  rowSelected: { backgroundColor: theme.colors.card },
  check: { color: theme.colors.accent, fontSize: 20, marginRight: theme.spacing.sm },
  rowText: { flex: 1 },
  title: { color: theme.colors.textPrimary, fontSize: 15 },
  path: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
});
