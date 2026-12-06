import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PhoneRequestsPanel } from '../cloud/PhoneRequestsPanel';
import { getSetting, getTrackById, setSetting } from '../db/database';
import { files as platformFiles } from '../platform/files';
import { CdgDecoder } from '../lyrics/cdgDecoder';
import { CdgView } from '../lyrics/CdgView';
import { LrcLine, parseLrc } from '../lyrics/lrcParser';
import { getSyncedLyricState } from '../lyrics/lyricSyncEngine';
import { FillerPanel, fillerAutoEnabled } from '../player/FillerPanel';
import { FillerPlayer } from '../player/FillerPlayer';
import { KaraokePlayer } from '../player/KaraokePlayer';
import { formatKey, formatTempo, formatTime, TEMPO_STEP } from '../player/keyTempo';
import { resolveSongFiles } from '../player/songSource';
import { smartSearch } from '../search/smartSearch';
import { darkKJTheme as theme } from '../ui/theme';
import { RotationPanel } from './RotationPanel';
import { nextUp, removeRequest, requestSong, RotationState, skipTurn, upcoming } from './rotation';
import { finishTurn, newSession, saveShow, startShow } from './showSession';

const AUTO_ADVANCE_KEY = 'show.autoAdvance';
const AUTO_ADVANCE_SECONDS = 10;

type NowPlaying = { requestId: string; singerId: string; singerName: string; title: string; artist: string; lrc: LrcLine[]; cdg: CdgDecoder | null };

function trackLabel(trackId: string) {
  const t = getTrackById(trackId);
  return t ? `${t.artist} — ${t.title}` : 'Missing song';
}

/** The KJ's main screen: add requests, see who's up, and run the current song. */
export function ShowConsole() {
  const [rotation, setRotation] = useState<RotationState>(() => startShow());
  const rotationRef = useRef(rotation);
  rotationRef.current = rotation;
  const [singerName, setSingerName] = useState('');
  const [query, setQuery] = useState('');
  const [now, setNow] = useState<NowPlaying | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [, tick] = useState(0);
  const [view, setView] = useState<'next' | 'rotation'>('next');
  const [autoAdvance, setAutoAdvance] = useState(() => getSetting(AUTO_ADVANCE_KEY) === '1');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const player = useMemo(() => new KaraokePlayer(), []);
  const filler = useMemo(() => new FillerPlayer(), []);

  // Save after every change, so closing the app mid-show loses nothing.
  useEffect(() => saveShow(rotation), [rotation]);

  const results = useMemo(() => (query.trim().length >= 2 ? smartSearch(query, 25) : []), [query]);
  const queue = upcoming(rotation, 8);

  // Refresh the position display while playing.
  useEffect(() => {
    const id = setInterval(() => player.isPlaying && tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [player]);
  useEffect(() => () => player.unload(), [player]);
  useEffect(() => () => void filler.fadeOut(), [filler]);

  const nowRef = useRef(now);
  nowRef.current = now;
  const finish = () => {
    const { state } = finishTurn(rotationRef.current, player.settings, nowRef.current?.requestId);
    setRotation(state);
    player.unload();
    setNow(null);
    if (fillerAutoEnabled()) filler.play();
    if (autoAdvanceRef.current && nextUp(state)) setCountdown(AUTO_ADVANCE_SECONDS);
  };
  const autoAdvanceRef = useRef(autoAdvance);
  autoAdvanceRef.current = autoAdvance;

  // "Proceed automatically": count down, then start the next singer.
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      startNextRef.current();
      return;
    }
    const id = setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(id);
  }, [countdown]);
  player.onEnded = finish;

  const addRequest = (trackId: string) => {
    if (!singerName.trim()) {
      setMessage('Type the singer’s name first.');
      return;
    }
    setRotation((s) => requestSong(s, singerName, trackId));
    setMessage(`Added for ${singerName.trim()}.`);
    setQuery('');
  };

  const startNext = async () => {
    const up = nextUp(rotation);
    if (!up) return;
    const track = getTrackById(up.request.trackId);
    if (!track) {
      setMessage('That song is no longer in the library. Skipping.');
      setRotation((s) => removeRequest(s, up.request.requestId));
      return;
    }
    try {
      setMessage(`Loading ${track.title}…`);
      const fading = filler.fadeOut();
      const files = await resolveSongFiles(track);
      await player.load(files.audioUri, up.request.settings);
      const cdg = files.cdgUri ? new CdgDecoder(await platformFiles.readBytes(files.cdgUri)) : null;
      const lrc = !cdg && files.lrcUri ? parseLrc(await platformFiles.readText(files.lrcUri)) : [];
      setNow({
        requestId: up.request.requestId,
        singerId: up.singer.id,
        singerName: up.singer.name,
        title: track.title,
        artist: track.artist,
        lrc,
        cdg,
      });
      setMessage(null);
      await fading;
      await player.play();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const startNextRef = useRef(startNext);
  startNextRef.current = startNext;

  const lyric = now && now.lrc.length ? getSyncedLyricState(player.position * 1000, now.lrc) : null;

  return (
    // A ScrollView, because CDG graphics make the now-playing card tall and the
    // KJ still needs to reach "Add a request" during a song.
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
      {now ? (
        <View style={styles.card}>
          <Text style={styles.label}>Now singing</Text>
          <Text style={styles.big}>{now.singerName}</Text>
          <Text style={styles.text}>
            {now.artist} — {now.title}
          </Text>
          <Text style={styles.muted}>
            {formatTime(player.position)} / {formatTime(player.duration)}
          </Text>
          {now.cdg && (
            <View style={styles.lyrics}>
              <CdgView decoder={now.cdg} getPositionMs={() => player.position * 1000} />
            </View>
          )}
          {lyric && (
            <View style={styles.lyrics}>
              <Text style={styles.lyricActive}>{lyric.activeLine?.text ?? ''}</Text>
              <Text style={styles.lyricNext}>{lyric.nextLine?.text ?? ''}</Text>
            </View>
          )}
          <View style={styles.row}>
            <Btn label="Key −" onPress={() => { player.setKey(player.settings.keyShift - 1); tick((n) => n + 1); }} />
            <Text style={styles.value}>{formatKey(player.settings.keyShift)}</Text>
            <Btn label="Key +" onPress={() => { player.setKey(player.settings.keyShift + 1); tick((n) => n + 1); }} />
          </View>
          <View style={styles.row}>
            <Btn label="Slower" onPress={() => { player.setTempo(player.settings.tempo - TEMPO_STEP); tick((n) => n + 1); }} />
            <Text style={styles.value}>{formatTempo(player.settings.tempo)}</Text>
            <Btn label="Faster" onPress={() => { player.setTempo(player.settings.tempo + TEMPO_STEP); tick((n) => n + 1); }} />
          </View>
          <View style={styles.row}>
            <Btn
              label={player.isPlaying ? 'Pause' : 'Play'}
              onPress={async () => {
                if (player.isPlaying) player.pause();
                else await player.play();
                tick((n) => n + 1);
              }}
            />
            <Btn label="Restart" onPress={() => player.seek(0)} />
            <Btn label="Finish" kind="primary" onPress={finish} />
          </View>
        </View>
      ) : (
        <Pressable
          style={[styles.startButton, !nextUp(rotation) && styles.disabled]}
          onPress={startNext}
          disabled={!nextUp(rotation)}
        >
          <Text style={styles.startText}>
            {nextUp(rotation) ? `▶ Start ${nextUp(rotation)!.singer.name}` : 'Add a singer to start'}
          </Text>
        </Pressable>
      )}

      {countdown !== null && nextUp(rotation) && (
        <View style={styles.countdown}>
          <Text style={styles.text}>
            Starting <Text style={styles.bold}>{nextUp(rotation)!.singer.name}</Text> in {countdown}…
          </Text>
          <Btn label="Wait" onPress={() => setCountdown(null)} />
          <Btn label="Start now" kind="primary" onPress={() => setCountdown(0)} />
        </View>
      )}

      {message && <Text style={styles.message}>{message}</Text>}

      <Pressable
        style={styles.toggleRow}
        onPress={() => {
          const next = !autoAdvance;
          setAutoAdvance(next);
          setSetting(AUTO_ADVANCE_KEY, next ? '1' : '0');
          if (!next) setCountdown(null);
        }}
      >
        <Text style={styles.checkbox}>{autoAdvance ? '☑' : '☐'}</Text>
        <Text style={styles.text}>Start the next singer automatically ({AUTO_ADVANCE_SECONDS} s after each song)</Text>
      </Pressable>

      <View style={styles.tabs}>
        <Pressable style={[styles.tab, view === 'next' && styles.tabActive]} onPress={() => setView('next')}>
          <Text style={styles.buttonText}>Up next</Text>
        </Pressable>
        <Pressable style={[styles.tab, view === 'rotation' && styles.tabActive]} onPress={() => setView('rotation')}>
          <Text style={styles.buttonText}>Rotation ({rotation.singers.length})</Text>
        </Pressable>
      </View>
      {view === 'rotation' && (
        <RotationPanel rotation={rotation} onChange={(update) => setRotation(update)} singingId={now?.singerId} />
      )}
      {view === 'next' && queue.length === 0 && <Text style={styles.muted}>Nobody waiting.</Text>}
      {view === 'next' && queue.slice(now ? 0 : 1).map(({ singer, request }) => (
        <View key={request.requestId} style={styles.queueRow}>
          <Text style={styles.text} numberOfLines={1}>
            <Text style={styles.bold}>{singer.name}</Text> · {trackLabel(request.trackId)}
            {request.settings.keyShift !== 0 ? ` (${formatKey(request.settings.keyShift)})` : ''}
          </Text>
        </View>
      ))}
      {!now && nextUp(rotation) && (
        <Pressable onPress={() => setRotation((s) => skipTurn(s))}>
          <Text style={styles.link}>Skip {nextUp(rotation)!.singer.name} (no-show)</Text>
        </Pressable>
      )}

      <View style={{ marginTop: theme.spacing.md }}>
        <FillerPanel player={filler} />
        <PhoneRequestsPanel
          onAccept={(name, trackId) => {
            setRotation((s) => requestSong(s, name, trackId));
            setMessage(`Added ${name}'s phone request.`);
          }}
        />
      </View>

      <Text style={styles.label}>Add a request</Text>
      <TextInput
        style={styles.input}
        value={singerName}
        onChangeText={setSingerName}
        placeholder="Singer name"
        placeholderTextColor={theme.colors.textSecondary}
      />
      <TextInput
        style={styles.input}
        value={query}
        onChangeText={setQuery}
        placeholder="Search songs"
        placeholderTextColor={theme.colors.textSecondary}
        autoCorrect={false}
      />
      {results.map((item) => (
        <Pressable key={item.id} style={styles.resultRow} onPress={() => addRequest(item.id)}>
          <Text style={styles.text} numberOfLines={1}>
            {item.artist} — {item.title}
          </Text>
        </Pressable>
      ))}

      {!now && (
        <Pressable
          style={styles.newSession}
          onPress={() => {
            if (!confirmNew) {
              setConfirmNew(true);
              setTimeout(() => setConfirmNew(false), 4000);
              return;
            }
            setConfirmNew(false);
            setCountdown(null);
            setRotation(newSession());
            setMessage('New session started. Song history and singers’ keys are kept.');
          }}
        >
          <Text style={confirmNew ? styles.warnText : styles.muted}>
            {confirmNew ? 'Tap again to clear tonight’s rotation' : 'New session (clear the rotation)'}
          </Text>
        </Pressable>
      )}
    </ScrollView>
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
  container: { flex: 1 },
  card: { backgroundColor: theme.colors.card, borderRadius: theme.radius.lg, padding: theme.spacing.md },
  label: { color: theme.colors.textSecondary, fontSize: 12, textTransform: 'uppercase', marginBottom: 4 },
  big: { color: theme.colors.textPrimary, fontSize: 26, fontWeight: '700' },
  text: { color: theme.colors.textPrimary, fontSize: 15 },
  bold: { fontWeight: '700' },
  muted: { color: theme.colors.textSecondary, marginVertical: 4 },
  value: { color: theme.colors.textPrimary, fontWeight: '600', minWidth: 96, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginTop: theme.spacing.sm },
  button: {
    backgroundColor: '#1D2533',
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.sm + 2,
    paddingHorizontal: theme.spacing.md,
  },
  primary: { backgroundColor: '#006C8F' },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
  startButton: { backgroundColor: '#006C8F', borderRadius: theme.radius.lg, padding: theme.spacing.md, alignItems: 'center' },
  startText: { color: theme.colors.textPrimary, fontSize: 18, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  message: { color: theme.colors.warning, marginVertical: theme.spacing.sm },
  queueRow: { paddingVertical: 6 },
  link: { color: theme.colors.accent, marginTop: 4 },
  input: {
    backgroundColor: theme.colors.card,
    color: theme.colors.textPrimary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm + 4,
    marginBottom: theme.spacing.sm,
  },
  resultRow: { paddingVertical: theme.spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#1D2533' },
  lyrics: { marginTop: theme.spacing.md },
  lyricActive: { color: theme.colors.accent, fontSize: 22, fontWeight: '700' },
  countdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm,
    marginTop: theme.spacing.sm,
    flexWrap: 'wrap',
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginVertical: theme.spacing.sm },
  checkbox: { color: theme.colors.accent, fontSize: 20 },
  tabs: { flexDirection: 'row', gap: theme.spacing.sm, marginBottom: theme.spacing.sm },
  tab: { backgroundColor: '#1D2533', borderRadius: theme.radius.md, paddingVertical: 8, paddingHorizontal: 14 },
  tabActive: { backgroundColor: '#006C8F' },
  newSession: { marginTop: theme.spacing.lg, paddingVertical: theme.spacing.md, alignItems: 'center' },
  warnText: { color: theme.colors.warning, fontWeight: '700' },
  lyricNext: { color: theme.colors.textSecondary, fontSize: 18, marginTop: 4 },
});
