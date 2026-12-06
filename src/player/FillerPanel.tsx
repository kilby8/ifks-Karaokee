import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getSetting, setSetting } from '../db/database';
import { files } from '../platform/files';
import { darkKJTheme as theme } from '../ui/theme';
import { trackName } from './fillerPlaylist';
import { FillerPlayer } from './FillerPlayer';

export const FILLER_AUTO_KEY = 'filler.auto';
const FOLDER_KEY = 'filler.folder';
const VOLUME_KEY = 'filler.volume';

/** Whether filler music should start by itself between singers. */
export function fillerAutoEnabled() {
  return getSetting(FILLER_AUTO_KEY) !== '0';
}

/** Filler music controls: pick a folder, play/stop, skip, volume. */
export function FillerPanel({ player }: { player: FillerPlayer }) {
  const [, refresh] = useState(0);
  const [open, setOpen] = useState(false);
  const [auto, setAuto] = useState(fillerAutoEnabled);
  const [message, setMessage] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(() => getSetting(FOLDER_KEY));

  useEffect(() => {
    player.onChange = () => refresh((n) => n + 1);
    player.onError = setMessage;
    const savedVolume = Number(getSetting(VOLUME_KEY));
    if (savedVolume > 0) player.setVolume(savedVolume);
    if (folder && !player.trackCount) player.setFolder(folder).catch(() => setMessage('The filler folder could not be opened. Pick it again.'));
    return () => {
      player.onChange = null;
      player.onError = null;
    };
  }, [player]);

  const choose = async () => {
    const picked = await files.pickFolder(folder ?? undefined);
    if (!picked) return;
    try {
      const count = await player.setFolder(picked);
      setFolder(picked);
      setSetting(FOLDER_KEY, picked);
      setMessage(count ? `${count} songs ready.` : 'No music files (MP3, M4A, WAV…) in that folder.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const changeVolume = (delta: number) => {
    player.setVolume(Math.round((player.level + delta) * 10) / 10);
    setSetting(VOLUME_KEY, String(player.level));
  };

  return (
    <View style={styles.card}>
      <Pressable style={styles.header} onPress={() => setOpen((o) => !o)}>
        <Text style={styles.title}>🎵 Filler music</Text>
        <Text style={styles.muted} numberOfLines={1}>
          {player.isPlaying && player.current ? trackName(player.current) : player.trackCount ? `${player.trackCount} songs` : open ? '▲' : '▼'}
        </Text>
      </Pressable>
      {open && (
        <View>
          <Text style={styles.muted}>Plays a folder of your own music between singers and fades out when the next singer starts.</Text>
          <View style={styles.row}>
            <Btn label={folder ? 'Change folder' : 'Choose music folder'} onPress={choose} />
            {player.trackCount > 0 &&
              (player.isPlaying ? (
                <>
                  <Btn label="Stop" onPress={() => player.fadeOut()} />
                  <Btn label="Skip ⏭" onPress={() => player.skip()} />
                </>
              ) : (
                <Btn label="▶ Play" kind="primary" onPress={() => player.play()} />
              ))}
          </View>
          <View style={styles.row}>
            <Btn label="−" onPress={() => changeVolume(-0.1)} />
            <Text style={styles.value}>Volume {Math.round(player.level * 100)}%</Text>
            <Btn label="+" onPress={() => changeVolume(0.1)} />
          </View>
          <Pressable
            style={styles.row}
            onPress={() => {
              setAuto(!auto);
              setSetting(FILLER_AUTO_KEY, auto ? '0' : '1');
            }}
          >
            <Text style={styles.checkbox}>{auto ? '☑' : '☐'}</Text>
            <Text style={styles.text}>Play automatically between singers</Text>
          </Pressable>
          {message && <Text style={styles.message}>{message}</Text>}
        </View>
      )}
    </View>
  );
}

function Btn({ label, onPress, kind }: { label: string; onPress: () => void; kind?: 'primary' }) {
  return (
    <Pressable style={[styles.button, kind === 'primary' && styles.primary]} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: theme.radius.lg, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: theme.spacing.sm },
  title: { color: theme.colors.textPrimary, fontSize: 16, fontWeight: '700' },
  text: { color: theme.colors.textPrimary },
  muted: { color: theme.colors.textSecondary, marginVertical: 4, flexShrink: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.sm, marginTop: theme.spacing.sm },
  button: { backgroundColor: '#1D2533', borderRadius: theme.radius.md, paddingVertical: theme.spacing.sm + 2, paddingHorizontal: theme.spacing.md },
  primary: { backgroundColor: '#006C8F' },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
  value: { color: theme.colors.textPrimary, fontWeight: '600', minWidth: 100, textAlign: 'center' },
  checkbox: { color: theme.colors.accent, fontSize: 20 },
  message: { color: theme.colors.warning, marginTop: theme.spacing.sm },
});
