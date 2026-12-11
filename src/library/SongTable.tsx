import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  GestureResponderEvent,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { allTracksForTags, deleteTracks, TagRow, TagValues } from '../db/database';
import { confirmAction, notify } from '../ui/dialogs';
import { darkKJTheme as theme } from '../ui/theme';
import { deleteFilesFromDevice } from './deleteFiles';
import { EditTagsModal } from './EditTagsModal';
import {
  applyEdit,
  cellValue,
  clickSelect,
  Column,
  COLUMNS,
  matchesSearch,
  Shift,
  shiftTags,
  SHIFTS,
  sortRows,
  tagsOf,
  typeLabel,
} from './tagEditing';
import {
  describeTagSave,
  lastTagEdit,
  saveTagChanges,
  setWriteFilesByDefault,
  TagChange,
  undoLastTagEdit,
  writeFilesByDefault,
} from './tagRunner';

const isWeb = Platform.OS === 'web';
const ROW_HEIGHT = 34;
const NUMBER_WIDTH = 52;
const TABLE_WIDTH = NUMBER_WIDTH + COLUMNS.reduce((sum, c) => sum + c.width, 0);

/** Badge colour for each format, so a KJ can spot zips and videos at a glance. */
const TYPE_COLORS: Record<string, string> = {
  'MP3+G': '#00C2FF',
  ZIP: '#FFB020',
  MP4: '#B48CFF',
  MKV: '#B48CFF',
  AVI: '#B48CFF',
  CDG: '#2DDA7A',
  MP3: '#5AA9FF',
};

type Menu = { x: number; y: number } | null;

type Props = { refreshKey: number; onChanged: () => void };

/**
 * The song table from the original IKFS PC app: sortable columns, click,
 * Ctrl-click and Shift-click selection, the field shifts, and the Edit Tags
 * box. Right-click and F2 work in the PC app; on the phone, tap to select and
 * press and hold to edit.
 */
export function SongTable({ refreshKey, onChanged }: Props) {
  const [reload, setReload] = useState(0);
  const [term, setTerm] = useState('');
  const [sortKey, setSortKey] = useState<Column>('artist');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [editing, setEditing] = useState<TagRow[] | null>(null);
  const [writeFiles, setWriteFiles] = useState(writeFilesByDefault);
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Ready');
  const [menu, setMenu] = useState<Menu>(null);
  const lastClick = useRef<{ id: string; at: number } | null>(null);
  const tableRef = useRef<unknown>(null);

  const rows = useMemo(() => {
    void refreshKey;
    void reload;
    return allTracksForTags();
  }, [refreshKey, reload]);
  const shown = useMemo(
    () => sortRows(rows.filter((r) => matchesSearch(r, term)), sortKey, sortDir),
    [rows, term, sortKey, sortDir]
  );
  const shownIds = useMemo(() => shown.map((r) => r.id), [shown]);
  const chosen = useMemo(() => shown.filter((r) => selected.has(r.id)), [shown, selected]);
  const undo = useMemo(() => {
    void reload;
    return lastTagEdit();
  }, [reload]);

  const changed = useCallback(() => {
    setReload((n) => n + 1);
    onChanged();
  }, [onChanged]);

  const run = useCallback(
    async (label: string, job: () => Promise<string>) => {
      setBusy(true);
      setStatus(label);
      try {
        setStatus(await job());
      } catch (error) {
        setStatus('Something went wrong.');
        notify('Could not finish', error instanceof Error ? error.message : String(error));
      } finally {
        setBusy(false);
        changed();
      }
    },
    [changed]
  );

  const saveChanges = useCallback(
    (changes: TagChange[], verb: string) =>
      run(writeFiles ? 'Writing tags…' : 'Saving…', async () =>
        describeTagSave(await saveTagChanges(rows, changes, writeFiles), verb)
      ),
    [rows, writeFiles, run]
  );

  const shift = (s: Shift) => {
    if (!chosen.length || busy) return;
    void saveChanges(
      chosen.map((r) => ({ id: r.id, tags: shiftTags(tagsOf(r), s) })),
      'Shifted'
    );
  };

  const openEdit = useCallback((list: TagRow[]) => {
    setMenu(null);
    if (list.length) setEditing(list);
  }, []);

  const saveEdit = (edited: TagValues) => {
    const list = editing ?? [];
    setEditing(null);
    void saveChanges(applyEdit(list, edited), 'Saved');
  };

  const undoEdit = () => {
    if (!undo || busy) return;
    confirmAction(
      'Undo the last tag edit?',
      `The tags of ${undo.count} song${undo.count === 1 ? '' : 's'} go back to what they were.`,
      'Undo',
      () =>
        void run('Undoing…', async () => {
          const r = await undoLastTagEdit(allTracksForTags());
          return r ? describeTagSave(r, 'Put back') : 'Nothing to undo.';
        })
    );
  };

  const confirmDelete = () => {
    if (!chosen.length || busy) return;
    const ids = chosen.map((r) => r.id);
    confirmAction(
      `Delete ${ids.length} song${ids.length === 1 ? '' : 's'}?`,
      deleteFiles
        ? 'They will be removed from the library AND their files will be permanently deleted from this device.'
        : 'They will be removed from the library. The files stay on the device and come back on the next scan.',
      'Delete',
      () =>
        void run('Deleting…', async () => {
          const paths = deleteTracks(ids);
          let message = `Removed ${ids.length} song${ids.length === 1 ? '' : 's'} from the library.`;
          if (deleteFiles) {
            const { deleted, failed } = await deleteFilesFromDevice(paths);
            message += ` Deleted ${deleted.length} file${deleted.length === 1 ? '' : 's'}.`;
            if (failed.length) message += ` ${failed.length} could not be deleted.`;
          }
          setSelected(new Set());
          return message;
        })
    );
  };

  const selectAll = () => setSelected(new Set(shownIds));
  const clearSelection = () => setSelected(new Set());

  const pressRow = (row: TagRow, e: GestureResponderEvent) => {
    setMenu(null);
    if (!isWeb) {
      // On a phone a tap adds or removes the song, like ticking a box.
      setSelected((s) => clickSelect(s, shownIds, row.id, anchor, { ctrl: true }).selected);
      setAnchor(row.id);
      return;
    }
    const ne = e.nativeEvent as unknown as { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean };
    const mods = { ctrl: !!(ne.ctrlKey || ne.metaKey), shift: !!ne.shiftKey };
    const now = Date.now();
    const double = !mods.ctrl && !mods.shift && lastClick.current?.id === row.id && now - lastClick.current.at < 400;
    lastClick.current = { id: row.id, at: now };
    const next = clickSelect(selected, shownIds, row.id, anchor, mods);
    setSelected(next.selected);
    setAnchor(next.anchor);
    if (double) openEdit([row]);
  };

  const holdRow = (row: TagRow) => {
    const list = selected.has(row.id) ? chosen : [row];
    if (!selected.has(row.id)) setSelected(new Set([row.id]));
    openEdit(list);
  };

  // PC app: right-click menu, F2 to edit, Ctrl+A to select every song shown.
  useEffect(() => {
    if (!isWeb || typeof window === 'undefined') return;
    const node = tableRef.current as unknown as HTMLElement | null;
    const onContext = (e: MouseEvent) => {
      const rowEl = (e.target as HTMLElement | null)?.closest?.('[data-rowid]') as HTMLElement | null;
      if (!rowEl) return;
      e.preventDefault();
      const id = rowEl.dataset.rowid!;
      if (!selected.has(id)) {
        setSelected(new Set([id]));
        setAnchor(id);
      }
      setMenu({ x: e.clientX, y: e.clientY });
    };
    const onKey = (e: KeyboardEvent) => {
      if (editing) return;
      const typing = (e.target as HTMLElement | null)?.tagName === 'INPUT';
      if (e.key === 'F2') {
        e.preventDefault();
        openEdit(chosen);
      } else if (e.key === 'Escape') {
        setMenu(null);
      } else if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelected(new Set(shownIds));
      }
    };
    node?.addEventListener?.('contextmenu', onContext);
    window.addEventListener('keydown', onKey);
    return () => {
      node?.removeEventListener?.('contextmenu', onContext);
      window.removeEventListener('keydown', onKey);
    };
  }, [selected, chosen, shownIds, editing, openEdit]);

  const sortBy = (key: Column) => {
    if (key === sortKey) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const renderRow = ({ item, index }: { item: TagRow; index: number }) => {
    const on = selected.has(item.id);
    const type = typeLabel(item);
    const webData = isWeb ? ({ dataSet: { rowid: item.id } } as object) : {};
    return (
      <Pressable
        {...webData}
        style={[styles.row, index % 2 === 1 && styles.rowAlt, on && styles.rowSelected]}
        onPress={(e) => pressRow(item, e)}
        onLongPress={() => holdRow(item)}
        delayLongPress={450}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={`${item.artist} — ${item.title}`}
      >
        <Text style={[styles.cell, styles.num, { width: NUMBER_WIDTH }]}>{index + 1}</Text>
        {COLUMNS.map((c) =>
          c.key === 'type' ? (
            <View key={c.key} style={[styles.cellBox, { width: c.width }]}>
              <Text style={[styles.badge, { color: TYPE_COLORS[type] ?? theme.colors.textSecondary, borderColor: TYPE_COLORS[type] ?? theme.colors.textSecondary }]}>
                {type}
              </Text>
            </View>
          ) : (
            <Text
              key={c.key}
              style={[styles.cell, { width: c.width }, c.key === 'file' && styles.fileCell]}
              numberOfLines={1}
            >
              {cellValue(item, c.key)}
            </Text>
          )
        )}
      </Pressable>
    );
  };

  const toolButton = (label: string, onPress: () => void, enabled: boolean, extra?: object, hint?: string) => (
    <Pressable
      key={label}
      style={[styles.button, extra, !enabled && styles.disabled]}
      onPress={onPress}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityHint={hint}
      {...(isWeb && hint ? ({ title: hint } as object) : {})}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );

  const canAct = chosen.length > 0 && !busy;

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        {SHIFTS.map((s) => toolButton(s.label, () => shift(s.id), canAct, undefined, s.help))}
        {toolButton(isWeb ? '✏️ Edit Tags (F2)' : '✏️ Edit Tags', () => openEdit(chosen), canAct)}
        {undo ? toolButton('↩ Undo last edit', undoEdit, !busy) : null}
      </View>
      <TextInput
        style={styles.search}
        value={term}
        onChangeText={setTerm}
        placeholder="Search artist, title, album, disc ID or file…"
        placeholderTextColor={theme.colors.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      <View style={styles.subbar}>
        {toolButton(
          chosen.length === shown.length && shown.length ? 'Clear selection' : 'Select All',
          chosen.length === shown.length && shown.length ? clearSelection : selectAll,
          shown.length > 0 && !busy
        )}
        <Text style={styles.count}>{shown.length} songs shown</Text>
        <Text style={[styles.count, chosen.length > 0 && styles.countOn]}>{chosen.length} selected</Text>
        <View style={styles.spacer} />
        <View style={styles.toggle}>
          <Switch value={deleteFiles} onValueChange={setDeleteFiles} accessibilityLabel="Also delete the files" />
          <Text style={styles.count}>Also delete the files</Text>
        </View>
        {toolButton(`Delete selected (${chosen.length})`, confirmDelete, canAct, styles.danger)}
      </View>

      <View ref={tableRef as never} style={styles.tableWrap}>
        <ScrollView horizontal contentContainerStyle={{ width: TABLE_WIDTH }}>
          <View style={{ width: TABLE_WIDTH, flex: 1 }}>
            <View style={styles.header}>
              <Text style={[styles.headCell, { width: NUMBER_WIDTH }]}>#</Text>
              {COLUMNS.map((c) => (
                <Pressable key={c.key} onPress={() => sortBy(c.key)} style={{ width: c.width }} accessibilityRole="button">
                  <Text style={[styles.headCell, sortKey === c.key && styles.headSorted]} numberOfLines={1}>
                    {c.label.toUpperCase()}
                    {sortKey === c.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
            <FlatList
              data={shown}
              keyExtractor={(r) => r.id}
              renderItem={renderRow}
              extraData={selected}
              initialNumToRender={40}
              getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
              ListEmptyComponent={
                <Text style={styles.empty}>{rows.length ? 'No songs match the search.' : 'No songs yet. Scan a folder above.'}</Text>
              }
            />
          </View>
        </ScrollView>
      </View>

      <View style={styles.statusBar}>
        <Text style={styles.statusText} numberOfLines={2}>
          {busy ? '⏳ ' : ''}
          {status}
        </Text>
        <Text style={styles.statusInfo}>
          📁 {rows.length} songs · ✅ {chosen.length} selected
        </Text>
      </View>

      {menu ? (
        <Modal transparent visible onRequestClose={() => setMenu(null)}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenu(null)}>
            <View style={[styles.menu, { left: menu.x, top: menu.y }]}>
              <Text style={styles.menuHead}>
                {chosen.length} SONG{chosen.length === 1 ? '' : 'S'} SELECTED
              </Text>
              <MenuItem label="✏️ Edit Tags…   F2" onPress={() => openEdit(chosen)} />
              <Text style={styles.menuHead}>MOVE FIELDS</Text>
              {SHIFTS.map((s) => (
                <MenuItem
                  key={s.id}
                  label={s.label}
                  onPress={() => {
                    setMenu(null);
                    shift(s.id);
                  }}
                />
              ))}
              <View style={styles.menuLine} />
              <MenuItem label="Select All   Ctrl+A" onPress={() => (setMenu(null), selectAll())} />
              <MenuItem label="Clear Selection" onPress={() => (setMenu(null), clearSelection())} />
            </View>
          </Pressable>
        </Modal>
      ) : null}

      <EditTagsModal
        rows={editing ?? []}
        visible={!!editing}
        writeFiles={writeFiles}
        onWriteFilesChange={(on) => {
          setWriteFiles(on);
          setWriteFilesByDefault(on);
        }}
        onCancel={() => setEditing(null)}
        onSave={saveEdit}
      />
    </View>
  );
}

function MenuItem({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={(state) => [styles.menuItem, (state as { hovered?: boolean }).hovered && styles.menuItemHover]} accessibilityRole="menuitem">
      <Text style={styles.menuText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginBottom: theme.spacing.sm },
  search: {
    backgroundColor: theme.colors.card,
    color: theme.colors.textPrimary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm + 2,
    fontSize: 15,
  },
  subbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.sm, marginVertical: theme.spacing.sm },
  count: { color: theme.colors.textSecondary },
  countOn: { color: theme.colors.accent, fontWeight: '700' },
  spacer: { flex: 1 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  button: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md - 4,
  },
  danger: { backgroundColor: '#B3261E' },
  disabled: { opacity: 0.4 },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
  tableWrap: { flex: 1, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.card, overflow: 'hidden' },
  header: { flexDirection: 'row', backgroundColor: theme.colors.card, borderBottomWidth: 1, borderBottomColor: theme.colors.accent },
  headCell: { color: theme.colors.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6, paddingVertical: 8, paddingHorizontal: 6 },
  headSorted: { color: theme.colors.accent },
  row: { flexDirection: 'row', alignItems: 'center', height: ROW_HEIGHT, userSelect: 'none' },
  rowAlt: { backgroundColor: 'rgba(255,255,255,0.025)' },
  rowSelected: { backgroundColor: 'rgba(0,194,255,0.18)' },
  cell: { color: theme.colors.textPrimary, fontSize: 13, paddingHorizontal: 6 },
  cellBox: { paddingHorizontal: 6 },
  num: { color: theme.colors.textSecondary, textAlign: 'right' },
  fileCell: { color: theme.colors.textSecondary },
  badge: { fontSize: 10, fontWeight: '800', borderWidth: 1, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, alignSelf: 'flex-start' },
  empty: { color: theme.colors.textSecondary, padding: theme.spacing.md },
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginTop: theme.spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: theme.spacing.sm,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.sm,
  },
  statusText: { color: theme.colors.textPrimary, flex: 1, fontSize: 12 },
  statusInfo: { color: theme.colors.textSecondary, fontSize: 12 },
  menu: {
    position: 'absolute',
    minWidth: 230,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.accent,
    borderRadius: theme.radius.sm,
    paddingVertical: 4,
  },
  menuHead: { color: theme.colors.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.6, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 2 },
  menuItem: { paddingVertical: 7, paddingHorizontal: 12 },
  menuItemHover: { backgroundColor: theme.colors.card },
  menuText: { color: theme.colors.textPrimary, fontSize: 13 },
  menuLine: { height: 1, backgroundColor: theme.colors.card, marginVertical: 4 },
});
