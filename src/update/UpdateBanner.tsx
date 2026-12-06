import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { File } from 'expo-file-system';
import { darkKJTheme as theme } from '../ui/theme';
import { AvailableUpdate, checkForUpdate, CURRENT_BUILD } from './appUpdate';
import { downloadUpdate, openInstaller } from './installUpdate';

type State =
  | { kind: 'none' }
  | { kind: 'downloading'; update: AvailableUpdate }
  | { kind: 'ready'; update: AvailableUpdate; apk: File }
  | { kind: 'failed'; update: AvailableUpdate };

/**
 * When GitHub has a newer build, downloads it in the background and then
 * offers "Install", which opens Android's installer.
 */
export function UpdateBanner() {
  const [state, setState] = useState<State>({ kind: 'none' });
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    // PC and dev builds have no build number, so they never update themselves.
    if (CURRENT_BUILD <= 0) return;
    let cancelled = false;
    (async () => {
      const update = await checkForUpdate();
      if (!update || cancelled) return;
      setState({ kind: 'downloading', update });
      try {
        const apk = await downloadUpdate(update);
        if (!cancelled) setState({ kind: 'ready', update, apk });
      } catch {
        if (!cancelled) setState({ kind: 'failed', update });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === 'none' || hidden) return null;
  const { update } = state;

  const install = async () => {
    if (state.kind !== 'ready') return;
    try {
      await openInstaller(state.apk);
    } catch {
      // Fall back to the browser download if the installer can't be opened.
      await Linking.openURL(update.apkUrl);
    }
  };

  return (
    <View style={styles.banner}>
      <Text style={styles.text}>
        {state.kind === 'downloading' && `Downloading update (build ${update.build})…`}
        {state.kind === 'ready' && `Update ready (build ${update.build})`}
        {state.kind === 'failed' && `Update available (build ${update.build})`}
      </Text>
      {state.kind === 'ready' && <Btn label="Install" onPress={install} />}
      {state.kind === 'failed' && <Btn label="Download" onPress={() => Linking.openURL(update.apkUrl)} />}
      <Pressable onPress={() => setHidden(true)}>
        <Text style={styles.later}>Later</Text>
      </Pressable>
    </View>
  );
}

function Btn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.button} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  text: { color: theme.colors.textPrimary, flex: 1 },
  button: { backgroundColor: theme.colors.accent, borderRadius: theme.radius.md, paddingVertical: 6, paddingHorizontal: 12 },
  buttonText: { color: '#000', fontWeight: '700' },
  later: { color: theme.colors.textSecondary },
});
