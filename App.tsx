import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { prepareDatabase } from './src/db/database';
import { LibraryManager } from './src/library/LibraryManager';
import { ShowConsole } from './src/show/ShowConsole';
import { UpdateBanner } from './src/update/UpdateBanner';
import { darkKJTheme } from './src/ui/theme';

type Tab = 'console' | 'library';

export default function App() {
  // Tables must exist before the first query.
  const [ready, setReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  useEffect(() => {
    prepareDatabase()
      .then(() => setReady(true))
      .catch((e) => setDbError(e instanceof Error ? e.message : String(e)));
  }, []);
  const [tab, setTab] = useState<Tab>('console');

  if (!ready) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={styles.subtitle}>{dbError ? `Could not open the song database: ${dbError}` : 'Loading…'}</Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
    {/* React Native's own SafeAreaView only pads on iOS; this one also keeps
        Android content clear of the status bar and navigation bar. */}
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style="light" />
      <UpdateBanner />
      <Text style={styles.title}>IKFS Karaoke Console</Text>
      <View style={styles.tabs}>
        {(['console', 'library'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]}>
            <Text style={styles.tabText}>{t === 'console' ? 'Console' : 'Library'}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'console' ? <ShowConsole /> : <LibraryManager />}
    </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: darkKJTheme.colors.background,
    padding: darkKJTheme.spacing.md,
  },
  title: {
    color: darkKJTheme.colors.textPrimary,
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    color: darkKJTheme.colors.textSecondary,
  },
  tabs: { flexDirection: 'row', gap: darkKJTheme.spacing.sm, marginVertical: darkKJTheme.spacing.md },
  tab: {
    paddingVertical: darkKJTheme.spacing.sm,
    paddingHorizontal: darkKJTheme.spacing.md,
    borderRadius: darkKJTheme.radius.md,
    backgroundColor: darkKJTheme.colors.card,
  },
  tabActive: { backgroundColor: darkKJTheme.colors.accent },
  tabText: { color: darkKJTheme.colors.textPrimary, fontWeight: '600' },
  card: {
    backgroundColor: darkKJTheme.colors.card,
    borderRadius: darkKJTheme.radius.lg,
    padding: darkKJTheme.spacing.md,
  },
  row: {
    color: darkKJTheme.colors.textPrimary,
    marginBottom: darkKJTheme.spacing.sm,
  },
});
