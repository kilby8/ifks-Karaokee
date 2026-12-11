import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { darkKJTheme as theme } from '../ui/theme';
import { DuplicatesPanel } from './DuplicatesPanel';
import { HealthPanel } from './HealthPanel';
import { OrganizePanel } from './OrganizePanel';
import { RenamePanel } from './RenamePanel';
import { ScanPanel } from './ScanPanel';
import { SongTable } from './SongTable';

const MODE_LABELS = { all: 'All songs', duplicates: 'Duplicates', rename: 'Fix names', organize: 'Folders', health: 'Health check' };

/**
 * The Library tab: the song table and tag editor from the original IKFS PC
 * app, beside the newer cleanup tools.
 */
export function LibraryManager() {
  const [refresh, setRefresh] = useState(0);
  const [mode, setMode] = useState<'all' | 'duplicates' | 'rename' | 'organize' | 'health'>('all');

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
        <SongTable refreshKey={refresh} onChanged={() => setRefresh((n) => n + 1)} />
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
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
});
