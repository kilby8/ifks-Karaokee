import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { darkKJTheme as theme } from '../ui/theme';
import { AvailableUpdate, checkForUpdate, CURRENT_BUILD } from './appUpdate';

/** Shows "Update available" when GitHub has a newer APK than this one. */
export function UpdateBanner() {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    // PC and dev builds have no build number, so they never nag.
    if (CURRENT_BUILD > 0) checkForUpdate().then(setUpdate);
  }, []);

  if (!update || hidden) return null;
  return (
    <View style={styles.banner}>
      <Text style={styles.text}>Update available (build {update.build})</Text>
      <Pressable style={styles.button} onPress={() => Linking.openURL(update.apkUrl)}>
        <Text style={styles.buttonText}>Download</Text>
      </Pressable>
      <Pressable onPress={() => setHidden(true)}>
        <Text style={styles.later}>Later</Text>
      </Pressable>
    </View>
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
