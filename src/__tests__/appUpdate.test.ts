import { checkForUpdate, pickUpdate } from '../update/appUpdate';

const release = {
  tag_name: 'build-12',
  body: 'CDG graphics',
  assets: [
    { name: 'notes.txt', browser_download_url: 'https://x/notes.txt' },
    { name: 'IKFS-Karaoke.apk', browser_download_url: 'https://x/IKFS-Karaoke.apk' },
  ],
};

describe('app updates', () => {
  it('offers a newer build with its APK', () => {
    expect(pickUpdate(release, 11)).toEqual({ build: 12, apkUrl: 'https://x/IKFS-Karaoke.apk', notes: 'CDG graphics' });
  });

  it('ignores the same or older builds, other tags and releases without an APK', () => {
    expect(pickUpdate(release, 12)).toBeNull();
    expect(pickUpdate(release, 20)).toBeNull();
    expect(pickUpdate({ ...release, tag_name: 'v1.0' }, 0)).toBeNull();
    expect(pickUpdate({ ...release, assets: [] }, 0)).toBeNull();
  });

  it('treats network failures as no update', async () => {
    const failing = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    await expect(checkForUpdate(failing)).resolves.toBeNull();
    const notFound = (() => Promise.resolve({ ok: false })) as unknown as typeof fetch;
    await expect(checkForUpdate(notFound)).resolves.toBeNull();
  });
});
