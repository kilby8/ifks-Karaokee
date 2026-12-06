import type { RealtimeChannel } from '@supabase/supabase-js';
import { allTracksForCloud } from '../db/database';
import { batches, cloudTrackId, removedTrackIds, toCloudSongs } from './catalog';
import { cloud } from './client';
import { makeJoinCode } from './joinCode';

export type CloudShow = { id: string; name: string; join_code: string; is_open: boolean };
export type PhoneRequest = {
  id: string;
  show_id: string;
  track_id: string;
  artist: string;
  title: string;
  singer_name: string;
  note: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'sung';
  created_at: string;
};

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export async function currentEmail(): Promise<string | null> {
  const { data } = await cloud().auth.getSession();
  return data.session?.user.email ?? null;
}

export async function signIn(email: string, password: string) {
  const { error } = await cloud().auth.signInWithPassword({ email: email.trim(), password });
  fail(error);
}

/** Creates a KJ account. Returns true when Supabase wants the email confirmed first. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const { data, error } = await cloud().auth.signUp({ email: email.trim(), password });
  fail(error);
  return !data.session;
}

export async function signOut() {
  await cloud().auth.signOut();
}

/**
 * Puts the song names of the local library online so singers can search them.
 * Songs deleted from the library are removed online too. Returns the count.
 */
export async function syncCatalog(onProgress?: (done: number, total: number) => void): Promise<number> {
  const db = cloud();
  const songs = toCloudSongs(allTracksForCloud());
  let done = 0;
  for (const batch of batches(songs, 500)) {
    const { error } = await db.from('songs').upsert(batch, { onConflict: 'kj_id,track_id' });
    fail(error);
    done += batch.length;
    onProgress?.(done, songs.length);
  }
  const online: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('songs').select('track_id').range(from, from + 999);
    fail(error);
    online.push(...(data ?? []).map((r) => r.track_id as string));
    if (!data || data.length < 1000) break;
  }
  for (const ids of batches(removedTrackIds(online, songs), 200)) {
    const { error } = await db.from('songs').delete().in('track_id', ids);
    fail(error);
  }
  return songs.length;
}

/** Opens tonight's show for phone requests (or returns the one already open). */
export async function openShow(name = 'Karaoke night'): Promise<CloudShow> {
  const db = cloud();
  const { data: open, error } = await db
    .from('shows')
    .select('id, name, join_code, is_open')
    .eq('is_open', true)
    .order('created_at', { ascending: false })
    .limit(1);
  fail(error);
  if (open && open.length) return open[0] as CloudShow;
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error: insertError } = await db
      .from('shows')
      .insert({ name, join_code: makeJoinCode() })
      .select('id, name, join_code, is_open')
      .single();
    if (!insertError) return data as CloudShow;
    if (!/duplicate|unique/i.test(insertError.message)) fail(insertError);
  }
  throw new Error('Could not make a join code. Try again.');
}

export async function closeShow(showId: string) {
  const { error } = await cloud()
    .from('shows')
    .update({ is_open: false, closed_at: new Date().toISOString() })
    .eq('id', showId);
  fail(error);
}

export async function pendingRequests(showId: string): Promise<PhoneRequest[]> {
  const { data, error } = await cloud()
    .from('song_requests')
    .select('*')
    .eq('show_id', showId)
    .eq('status', 'pending')
    .order('created_at');
  fail(error);
  return (data ?? []) as PhoneRequest[];
}

export async function setRequestStatus(id: string, status: PhoneRequest['status']) {
  const { error } = await cloud()
    .from('song_requests')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);
  fail(error);
}

/** Calls `onChange` whenever a request for this show arrives or changes. */
export function watchRequests(showId: string, onChange: () => void): () => void {
  const channel: RealtimeChannel = cloud()
    .channel(`requests-${showId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'song_requests', filter: `show_id=eq.${showId}` },
      onChange
    )
    .subscribe();
  return () => {
    cloud().removeChannel(channel);
  };
}

/** Finds the local track a phone request points at. */
export function localTrackIdFor(cloudId: string): string | null {
  for (const t of allTracksForCloud()) if (cloudTrackId(t.id) === cloudId) return t.id;
  return null;
}
