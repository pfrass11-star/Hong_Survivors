# Hong Survivors

A small social network: short posts (280 characters), replies, follows, hashtags, notifications, reporting and moderation, and guardian controls for child accounts.

## Run it

Open `index.html` in a browser, or serve the folder:

```
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## What works today

- Demo accounts for every role (use Switch in the sidebar): admin, guardian, standard, private, child
- Post, save drafts, edit (with history), delete; visibility: everyone, followers, only me
- Like, repost, comment and reply (200 characters), follow, mute, block, search people, words and #tags
- Notifications for likes, comments, follows, reposts and mentions
- Reports and keyword filters, reviewed on the Moderation page (admin)
- Guardian page: content filter, followers-only posting and screen-time limit for a linked child
- Light, dark and system themes

Data is stored in the browser (localStorage) in the same shape as the database tables, so nothing leaves your device.

## Database

`db/schema.sql` is the PostgreSQL schema. The next step is a small API (for example Node + `pg`) that reads and writes those tables instead of localStorage. Counters such as likes and followers are derived from the relationship tables in the UI; the schema's cached counter columns need triggers.
