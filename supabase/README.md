# IKFS online database (Supabase)

The app keeps working fully offline on its own SQLite database. This online
database adds what needs the internet: singers sending song requests from
their phones, and a backup of the KJ's catalog and singer key settings.

Song files never leave the KJ's device. Only song names are stored online.

## Tables

| Table | What it holds |
| --- | --- |
| `kj_profiles` | One row per KJ account (made automatically at sign-up). |
| `shows` | A karaoke night, with the short `join_code` singers type on their phones. |
| `songs` | The KJ's catalog: artist, title and format only. |
| `song_requests` | Requests from singers: pending, accepted, declined or sung. Live updates through Realtime. |
| `singer_key_prefs` | Each singer's key and tempo per song (backup of the app's local copy). |

Every row belongs to a KJ, and row level security keeps each KJ to their own rows.

## What singers can do

Singers never sign in and have no access to the tables. They can only call:

- `show_by_code(code)`: find an open show.
- `search_show_songs(code, query)`: search that KJ's songs (typo tolerant).
- `submit_request(code, track_id, singer_name, note)`: send a request to an open show.

All three refuse closed shows.

## Applying changes

Migrations live in `supabase/migrations/` and are applied in order.
