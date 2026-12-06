# IKFS Karaoke

IKFS boilerplate for a high-performance Expo/React Native karaoke manager.

## Getting started

```bash
npm install
npm start          # Expo dev server; press "a" for Android
npm run typecheck  # TypeScript
npm test           # unit tests
```

The app uses native modules (SQLite, Skia), so run it in a development build
(`npx expo run:android`) rather than Expo Go if a module is missing there.

## Architecture

See `docs/ARCHITECTURE.md` for the full architecture and integration notes.

## Boilerplate modules

- `src/db/database.ts`: SQLite schema, batched upserts, and `markTrackSung()` for play counts and singer history.
- `src/metadata/filenameParser.ts`: karaoke filename parsing (disc codes like `SC8123-05`, `[MP3+G]` tags, `Artist - Title`).
- `src/metadata/libraryGrouping.ts`: pairs `.mp3` + `.cdg` (MP3+G) and `.mp3` + `.lrc` into one song.
- `src/metadata/metadataEngine.ts`: builds track rows (optional on-device AI categorization) and writes them in batched transactions.
- `src/lyrics/lrcParser.ts`: `.lrc` parser.
- `src/lyrics/cdgDecoder.ts`: CD+G decoder (300 packets/s: palette, presets, tiles, XOR, scrolling) that replays packets up to the song position.
- `src/lyrics/lyricSyncEngine.ts`: frame-perfect timeline synchronization.
- `src/lyrics/CdgView.tsx`: draws the CDG screen with Skia on its own 20 fps timer.
- `src/search/normalize.ts`: one normalization for indexing and queries (apostrophes, `AC/DC`, accents).
- `src/search/ranking.ts`: word-by-word fuzzy ranking (any word order, typos) + Top Hit and recently-sung boosts.
- `src/search/smartSearch.ts`: SQL candidate fetch + ranking.
- `src/show/rotation.ts`: fair singer rotation (new singers join at the end of the round, empty queues are skipped, reorder/skip/remove) with per-singer key and tempo memory. Platform-free, shared by the Android and future desktop apps.
- `src/show/showSession.ts`: connects the rotation to the database (loads remembered keys, records plays).
- `src/library/`: library cleanup. Search the original file names (finds tags like "Instrumental" or "[MP3+G]"), Select all, and delete selected songs from the library, optionally deleting the files from the device too.
- `src/library/scanLibrary.ts` + `ScanPanel.tsx`: choose your karaoke folder once, then Rescan. Walks every subfolder, indexes songs and removes songs whose files are gone.
- `src/library/zipSong.ts` + `zipExtract.ts`: read MP3+G zips (picks the matching mp3 + cdg, ignores macOS junk) and extract them to the app cache for playback.
- `src/player/`: playback with independent key (±6 semitones) and tempo (70–130%), using `react-native-audio-api` with pitch correction (time-stretch for tempo, `detune` for key). Plays MP3+G pairs, mp3+lrc and MP3+G zips; video comes later.
- `src/show/ShowConsole.tsx`: KJ console — add requests (singer + song search), Up next, Start next singer in their saved key, live Key/Tempo, Pause/Restart/Finish; finishing records the play and remembers the key.
- `src/ai/geminiNanoAnalyzer.ts`: Gemini Nano 10-second quality/vocal analysis template.
- `src/ui/theme.ts`: dark mode KJ theme tokens.

## Updates

Every merge to `main` runs `.github/workflows/android-release.yml`, which builds a signed arm64 APK and publishes it as a
GitHub release tagged `build-<n>`. The app checks the latest release on launch (`src/update/`), downloads the APK in the background and shows
"Update ready" with an Install button that opens Android's installer (Android always asks the user to confirm). The workflow needs the `ANDROID_KEYSTORE_B64` repository secret; every
build must use the same key or Android refuses to install it over the old app.

## Windows app

`desktop/` is the Windows app: an Electron window that runs the same app from its web build.

- `npm run desktop` builds the web version into `desktop/app` and opens it (run `npm install` in `desktop/` once).
- File access goes through `src/platform/files.web.ts` → `desktop/preload.js` → Node in `desktop/main.js`; Android uses `src/platform/files.ts`.
- SQLite runs in the page (wa-sqlite in a worker), served from the `app://` scheme with cross-origin isolation.
- Every release also builds `IKFS-Karaoke-Setup-<version>.exe`; the installed app updates itself from the latest release (electron-updater).

## Phone requests

Singers send requests from their phones while the KJ runs the show.

1. In the Console, open **Phone requests** and sign in with your KJ account (or create one).
2. Tap **Upload song list**. Only artist and title go online. Files and folder paths stay on the device.
3. Tap **Start taking requests**. The app shows a link and a 5-letter code.
4. Singers open the link (or https://kilby8.github.io/ifks-Karaokee/ and type the code), search, and send a request.
5. Requests show up in the panel live. **Add** puts the singer in the rotation, and **✕** declines.

The singer page is `docs/index.html`, served by GitHub Pages. The online database design is in `supabase/`.
