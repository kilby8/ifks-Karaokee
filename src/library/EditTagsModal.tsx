import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { TagRow, TagValues } from '../db/database';
import { darkKJTheme as theme } from '../ui/theme';
import { commonTags, fileNameOfRow, TAG_FIELDS } from './tagEditing';
import { tagTarget } from './tagWriter';

type Props = {
  rows: TagRow[];
  visible: boolean;
  writeFiles: boolean;
  onWriteFilesChange: (on: boolean) => void;
  onCancel: () => void;
  onSave: (edited: TagValues) => void;
};

/** The Edit Tags box: one song, or many at once where a blank field keeps each song's own value. */
export function EditTagsModal({ rows, visible, writeFiles, onWriteFilesChange, onCancel, onSave }: Props) {
  const [values, setValues] = useState<TagValues | null>(null);
  const [mixed, setMixed] = useState<Set<keyof TagValues>>(new Set());

  useEffect(() => {
    if (!visible || !rows.length) return;
    const start = commonTags(rows);
    setValues(start.values);
    setMixed(start.mixed);
  }, [visible, rows]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Enter' && values) onSave(values);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, values, onCancel, onSave]);

  if (!visible || !values || !rows.length) return null;
  const several = rows.length > 1;
  const writable = rows.filter((r) => tagTarget(r)).length;

  return (
    <Modal transparent animationType="none" visible onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={styles.heading}>✏️ Edit Tags</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {several ? `${rows.length} songs selected` : fileNameOfRow(rows[0])}
          </Text>
          <ScrollView style={styles.fields} keyboardShouldPersistTaps="handled">
            {TAG_FIELDS.map((f, i) => (
              <View key={f.key} style={styles.field}>
                <Text style={styles.label}>{f.label}</Text>
                <TextInput
                  style={styles.input}
                  value={values[f.key]}
                  onChangeText={(text) => setValues((v) => (v ? { ...v, [f.key]: text } : v))}
                  placeholder={several && mixed.has(f.key) ? '(mixed — leave blank to keep)' : f.placeholder}
                  placeholderTextColor={theme.colors.textSecondary}
                  autoFocus={i === 0}
                  autoCorrect={false}
                  keyboardType={f.key === 'year' || f.key === 'track_no' ? 'number-pad' : 'default'}
                  accessibilityLabel={f.label}
                />
              </View>
            ))}
          </ScrollView>
          <View style={styles.writeRow}>
            <Switch value={writeFiles} onValueChange={onWriteFilesChange} accessibilityLabel="Also write the tags into the song files" />
            <Text style={styles.writeText}>
              Also write the tags into the song files
              {writable < rows.length ? ` (${writable} of ${rows.length} are MP3 or zip and can hold tags)` : ''}
            </Text>
          </View>
          <View style={styles.buttons}>
            <Pressable style={styles.button} onPress={onCancel} accessibilityRole="button">
              <Text style={styles.buttonText}>Cancel</Text>
            </Pressable>
            <Pressable style={[styles.button, styles.primary]} onPress={() => onSave(values)} accessibilityRole="button">
              <Text style={[styles.buttonText, styles.primaryText]}>Save Changes</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: theme.spacing.md },
  box: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    backgroundColor: theme.colors.background,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.accent,
    padding: theme.spacing.md,
  },
  heading: { color: theme.colors.textPrimary, fontSize: 20, fontWeight: '700' },
  sub: { color: theme.colors.textSecondary, marginTop: 2, marginBottom: theme.spacing.sm },
  fields: { flexGrow: 0 },
  field: { marginBottom: theme.spacing.sm },
  label: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginBottom: 4 },
  input: {
    backgroundColor: theme.colors.card,
    color: theme.colors.textPrimary,
    borderRadius: theme.radius.sm,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm + 2,
    fontSize: 15,
  },
  writeRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginTop: theme.spacing.sm },
  writeText: { color: theme.colors.textSecondary, flex: 1 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: theme.spacing.sm, marginTop: theme.spacing.md },
  button: { backgroundColor: theme.colors.card, borderRadius: theme.radius.md, paddingVertical: 10, paddingHorizontal: theme.spacing.md },
  primary: { backgroundColor: theme.colors.accent },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '700' },
  primaryText: { color: '#00131C' },
});
