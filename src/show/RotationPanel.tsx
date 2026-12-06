import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getTrackById } from '../db/database';
import { formatKey } from '../player/keyTempo';
import { darkKJTheme as theme } from '../ui/theme';
import { nudgeSinger, removeRequest, removeSinger, rotationOrder, RotationState, toggleHold } from './rotation';

type Props = {
  rotation: RotationState;
  onChange: (update: (s: RotationState) => RotationState) => void;
  /** Id of the singer on stage right now, if a song is playing. */
  singingId?: string | null;
};

function songLabel(trackId: string) {
  const t = getTrackById(trackId);
  return t ? `${t.artist} — ${t.title}` : 'Missing song';
}

/**
 * Every singer in the order they come up, with how many songs they've sung
 * tonight. Tap a singer to move them, hold them, or edit their songs.
 */
export function RotationPanel({ rotation, onChange, singingId }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const singers = rotationOrder(rotation);

  if (!singers.length) return <Text style={styles.muted}>No singers yet. Add a request below.</Text>;

  return (
    <View>
      {singers.map((singer, position) => {
        const open = openId === singer.id;
        return (
          <View key={singer.id} style={[styles.row, open && styles.rowOpen]}>
            <Pressable style={styles.header} onPress={() => setOpenId(open ? null : singer.id)}>
              <Text style={styles.position}>{position + 1}</Text>
              <Text style={[styles.name, singer.onHold && styles.held]} numberOfLines={1}>
                {singer.name}
                {singer.id === singingId ? '  🎤' : ''}
              </Text>
              {singer.onHold && <Text style={styles.badge}>ON HOLD</Text>}
              <Text style={styles.count}>
                {singer.sungCount} sung · {singer.queue.length} waiting
              </Text>
            </Pressable>

            {open && (
              <View style={styles.details}>
                <View style={styles.buttons}>
                  <Btn label="⤒ Top" onPress={() => onChange((s) => nudgeSinger(s, singer.id, 'top'))} />
                  <Btn label="↑" onPress={() => onChange((s) => nudgeSinger(s, singer.id, 'up'))} />
                  <Btn label="↓" onPress={() => onChange((s) => nudgeSinger(s, singer.id, 'down'))} />
                  <Btn label="⤓ Bottom" onPress={() => onChange((s) => nudgeSinger(s, singer.id, 'bottom'))} />
                  <Btn
                    label={singer.onHold ? '▶ Back in' : '⏸ Hold'}
                    kind={singer.onHold ? 'primary' : undefined}
                    onPress={() => onChange((s) => toggleHold(s, singer.id))}
                  />
                  <Btn
                    label={confirmRemove === singer.id ? 'Tap again to remove' : 'Remove'}
                    kind="danger"
                    onPress={() => {
                      if (confirmRemove !== singer.id) return setConfirmRemove(singer.id);
                      setConfirmRemove(null);
                      setOpenId(null);
                      onChange((s) => removeSinger(s, singer.id));
                    }}
                  />
                </View>
                {singer.queue.length === 0 && <Text style={styles.muted}>No songs waiting.</Text>}
                {singer.queue.map((request, i) => (
                  <View key={request.requestId} style={styles.song}>
                    <Text style={styles.songText} numberOfLines={1}>
                      {i + 1}. {songLabel(request.trackId)}
                      {request.settings.keyShift !== 0 ? `  (${formatKey(request.settings.keyShift)})` : ''}
                    </Text>
                    <Pressable onPress={() => onChange((s) => removeRequest(s, request.requestId))} hitSlop={8}>
                      <Text style={styles.remove}>✕</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Btn({ label, onPress, kind }: { label: string; onPress: () => void; kind?: 'primary' | 'danger' }) {
  return (
    <Pressable style={[styles.button, kind === 'primary' && styles.primary, kind === 'danger' && styles.danger]} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#1D2533' },
  rowOpen: { backgroundColor: theme.colors.card, borderRadius: theme.radius.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, paddingVertical: 10, paddingHorizontal: 6 },
  position: { color: theme.colors.textSecondary, width: 22, textAlign: 'right' },
  name: { color: theme.colors.textPrimary, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  held: { color: theme.colors.textSecondary, textDecorationLine: 'line-through' },
  badge: { color: theme.colors.warning, fontSize: 11, fontWeight: '700' },
  count: { color: theme.colors.textSecondary, marginLeft: 'auto', fontSize: 13 },
  details: { paddingHorizontal: theme.spacing.sm, paddingBottom: theme.spacing.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: theme.spacing.sm },
  button: { backgroundColor: '#1D2533', borderRadius: theme.radius.md, paddingVertical: 8, paddingHorizontal: 12 },
  primary: { backgroundColor: '#006C8F' },
  danger: { backgroundColor: '#5A1F27' },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
  song: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: theme.spacing.sm },
  songText: { color: theme.colors.textPrimary, flex: 1 },
  remove: { color: theme.colors.textSecondary, fontSize: 16, paddingHorizontal: 6 },
  muted: { color: theme.colors.textSecondary, marginVertical: 4 },
});
