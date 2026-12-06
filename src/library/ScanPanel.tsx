import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { darkKJTheme as theme } from '../ui/theme';
import { chooseLibraryFolder, getLibraryFolder, scanLibrary } from './scanLibrary';

function folderLabel(uri: string | null) {
  if (!uri) return 'No karaoke folder chosen yet';
  // Android folder URIs end in an encoded path like "primary%3AKaraoke%2FSC".
  const tail = decodeURIComponent(uri.split('/').pop() || uri);
  return tail.replace(/^primary:/, 'Phone storage/');
}

/** "Choose folder" and "Scan" buttons with live progress, shown above the library list. */
export function ScanPanel({ onScanned }: { onScanned: () => void }) {
  const [folder, setFolder] = useState(getLibraryFolder());
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const scan = async () => {
    setBusy(true);
    setStatus('Scanning…');
    try {
      const result = await scanLibrary((p) =>
        setStatus(`Scanning… ${p.filesFound} files in ${p.foldersScanned} folders`)
      );
      let message = `${result.totalSongs} songs in library. Found ${result.songsIndexed} songs this scan`;
      if (result.songsRemoved) message += `, removed ${result.songsRemoved} missing`;
      if (result.unreadableFolders) message += `, ${result.unreadableFolders} folders unreadable`;
      setStatus(`${message}.`);
      onScanned();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const choose = async () => {
    const uri = await chooseLibraryFolder();
    if (uri) {
      setFolder(uri);
      await scan();
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.folder} numberOfLines={1}>
        {folderLabel(folder)}
      </Text>
      <View style={styles.buttons}>
        <Pressable style={[styles.button, busy && styles.disabled]} onPress={choose} disabled={busy}>
          <Text style={styles.buttonText}>{folder ? 'Change folder' : 'Choose karaoke folder'}</Text>
        </Pressable>
        {folder && (
          <Pressable style={[styles.button, styles.primary, busy && styles.disabled]} onPress={scan} disabled={busy}>
            <Text style={styles.buttonText}>{busy ? 'Scanning…' : 'Rescan'}</Text>
          </Pressable>
        )}
      </View>
      {status && <Text style={styles.status}>{status}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginBottom: theme.spacing.md },
  folder: { color: theme.colors.textSecondary, marginBottom: theme.spacing.sm },
  buttons: { flexDirection: 'row', gap: theme.spacing.sm },
  button: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.sm + 2,
    paddingHorizontal: theme.spacing.md,
  },
  primary: { backgroundColor: '#006C8F' },
  disabled: { opacity: 0.5 },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
  status: { color: theme.colors.textSecondary, marginTop: theme.spacing.sm },
});
