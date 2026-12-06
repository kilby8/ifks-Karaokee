import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { darkKJTheme as theme } from '../ui/theme';
import { requestPageLink } from './config';
import {
  closeShow,
  CloudShow,
  currentEmail,
  localTrackIdFor,
  openShow,
  pendingRequests,
  PhoneRequest,
  setRequestStatus,
  signIn,
  signOut,
  signUp,
  syncCatalog,
  watchRequests,
} from './kjCloud';

type Props = {
  /** Puts an accepted phone request into the rotation. */
  onAccept: (singerName: string, localTrackId: string) => void;
};

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Phone requests: the KJ signs in, uploads the song list, and opens the show.
 * Singers then send requests from their phones and they show up here live.
 */
export function PhoneRequestsPanel({ onAccept }: Props) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [form, setForm] = useState({ email: '', password: '' });
  const [show, setShow] = useState<CloudShow | null>(null);
  const [requests, setRequests] = useState<PhoneRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    currentEmail().then(setEmail).catch(() => setEmail(null));
  }, []);

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setMessage(null);
    try {
      await work();
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const refresh = useCallback(async () => {
    if (show) setRequests(await pendingRequests(show.id));
  }, [show]);

  useEffect(() => {
    if (!show) return;
    refresh().catch((e) => setMessage(errorText(e)));
    const stop = watchRequests(show.id, () => refresh().catch(() => {}));
    // Realtime can drop on bad venue Wi-Fi, so also check every 20 seconds.
    const timer = setInterval(() => refresh().catch(() => {}), 20000);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [show, refresh]);

  const accept = (r: PhoneRequest) =>
    run('accept', async () => {
      const local = localTrackIdFor(r.track_id);
      if (!local) {
        await setRequestStatus(r.id, 'declined');
        throw new Error(`"${r.title}" is no longer in your library, so it was declined.`);
      }
      onAccept(r.singer_name, local);
      await setRequestStatus(r.id, 'accepted');
      setRequests((list) => list.filter((x) => x.id !== r.id));
    });

  const decline = (r: PhoneRequest) =>
    run('decline', async () => {
      await setRequestStatus(r.id, 'declined');
      setRequests((list) => list.filter((x) => x.id !== r.id));
    });

  return (
    <View style={styles.card}>
      <Pressable onPress={() => setOpen((o) => !o)} style={styles.header}>
        <Text style={styles.title}>📱 Phone requests</Text>
        <Text style={styles.muted}>
          {show ? `Open · code ${show.join_code}${requests.length ? ` · ${requests.length} new` : ''}` : open ? '▲' : '▼'}
        </Text>
      </Pressable>

      {open && !email && (
        <View>
          <Text style={styles.muted}>Sign in with your KJ account to take requests from phones.</Text>
          <TextInput
            style={styles.input}
            value={form.email}
            onChangeText={(t) => setForm((f) => ({ ...f, email: t }))}
            placeholder="Email"
            placeholderTextColor={theme.colors.textSecondary}
            autoCapitalize="none"
            keyboardType="email-address"
            autoCorrect={false}
          />
          <TextInput
            style={styles.input}
            value={form.password}
            onChangeText={(t) => setForm((f) => ({ ...f, password: t }))}
            placeholder="Password (6+ characters)"
            placeholderTextColor={theme.colors.textSecondary}
            secureTextEntry
          />
          <View style={styles.row}>
            <Btn
              label="Sign in"
              kind="primary"
              disabled={!!busy}
              onPress={() =>
                run('signin', async () => {
                  await signIn(form.email, form.password);
                  setEmail(await currentEmail());
                })
              }
            />
            <Btn
              label="Create account"
              disabled={!!busy}
              onPress={() =>
                run('signup', async () => {
                  const needsConfirm = await signUp(form.email, form.password);
                  if (needsConfirm) setMessage('Check your email and tap the link, then come back and sign in.');
                  else setEmail(await currentEmail());
                })
              }
            />
          </View>
        </View>
      )}

      {open && email && (
        <View>
          <Text style={styles.muted}>Signed in as {email}</Text>
          <View style={styles.row}>
            <Btn
              label={busy === 'sync' ? 'Uploading…' : 'Upload song list'}
              disabled={!!busy}
              onPress={() =>
                run('sync', async () => {
                  const count = await syncCatalog((done, total) => setMessage(`Uploading songs… ${done} of ${total}`));
                  setMessage(`${count} songs are online for singers to search.`);
                })
              }
            />
            {!show ? (
              <Btn
                label="Start taking requests"
                kind="primary"
                disabled={!!busy}
                onPress={() => run('open', async () => setShow(await openShow()))}
              />
            ) : (
              <Btn
                label="Stop requests"
                disabled={!!busy}
                onPress={() =>
                  run('close', async () => {
                    await closeShow(show.id);
                    setShow(null);
                    setRequests([]);
                  })
                }
              />
            )}
          </View>
          {!show && (
            <Pressable
              onPress={() =>
                run('signout', async () => {
                  await signOut();
                  setEmail(null);
                })
              }
            >
              <Text style={styles.link}>Sign out</Text>
            </Pressable>
          )}
        </View>
      )}

      {show && (
        <View style={styles.codeBox}>
          <Text style={styles.muted}>Singers open this on their phone:</Text>
          <Text style={styles.linkText} selectable>
            {requestPageLink(show.join_code)}
          </Text>
          <Text style={styles.muted}>or type the code</Text>
          <Text style={styles.code} selectable>
            {show.join_code}
          </Text>
        </View>
      )}

      {message && <Text style={styles.message}>{message}</Text>}

      {show && requests.length === 0 && <Text style={styles.muted}>No new requests.</Text>}
      {show &&
        requests.map((r) => (
          <View key={r.id} style={styles.requestRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.text} numberOfLines={1}>
                <Text style={styles.bold}>{r.singer_name}</Text> · {r.artist} — {r.title}
              </Text>
              {r.note ? <Text style={styles.muted} numberOfLines={2}>“{r.note}”</Text> : null}
            </View>
            <Btn label="Add" kind="primary" disabled={!!busy} onPress={() => accept(r)} />
            <Btn label="✕" disabled={!!busy} onPress={() => decline(r)} />
          </View>
        ))}
    </View>
  );
}

function Btn({ label, onPress, kind, disabled }: { label: string; onPress: () => void; kind?: 'primary'; disabled?: boolean }) {
  return (
    <Pressable
      style={[styles.button, kind === 'primary' && styles.primary, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: theme.radius.lg, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: theme.colors.textPrimary, fontSize: 16, fontWeight: '700' },
  text: { color: theme.colors.textPrimary, fontSize: 15 },
  bold: { fontWeight: '700' },
  muted: { color: theme.colors.textSecondary, marginVertical: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.sm, marginTop: theme.spacing.sm },
  input: {
    backgroundColor: '#1D2533',
    color: theme.colors.textPrimary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm + 4,
    marginTop: theme.spacing.sm,
  },
  button: { backgroundColor: '#1D2533', borderRadius: theme.radius.md, paddingVertical: theme.spacing.sm + 2, paddingHorizontal: theme.spacing.md },
  primary: { backgroundColor: '#006C8F' },
  disabled: { opacity: 0.5 },
  buttonText: { color: theme.colors.textPrimary, fontWeight: '600' },
  link: { color: theme.colors.accent, marginTop: theme.spacing.sm },
  linkText: { color: theme.colors.accent, fontSize: 14 },
  codeBox: { marginTop: theme.spacing.md, alignItems: 'center' },
  code: { color: theme.colors.textPrimary, fontSize: 40, fontWeight: '800', letterSpacing: 6 },
  message: { color: theme.colors.warning, marginTop: theme.spacing.sm },
  requestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#1D2533',
  },
});
