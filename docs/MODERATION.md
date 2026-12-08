# Moderation

## Making someone a moderator

Moderators can act **everywhere** (decision of 1 December 2026: they are trusted
people and may travel).

1. The person signs in to Sabil once, so their account exists.
2. An admin opens **Administration** in the side menu (`/{locale}/admin`), types
   their email and taps **Make moderator**. **Remove** takes the role back.
3. They now see **Moderation panel** in the side menu (`/{locale}/moderation`).

Becoming admin yourself: see `docs/DEPLOY.md` step 1.7.

### Optional: limiting a moderator to a region (SQL only)

A moderator linked to one or more regions can only act inside them. There is no
screen for this; it is kept in case the project grows. The pilot region
"Strasbourg Eurométropole + Kehl" exists in the seed data:

```sql
select public.admin_assign_moderator('their-email@example.com', 'Strasbourg Eurométropole + Kehl');
```

Removing the moderator role on the Administration screen also removes their regions.

### A new region

```sql
insert into public.moderator_regions (name, area) values (
  'Mulhouse',
  'SRID=4326;MULTIPOLYGON(((7.25 47.70, 7.40 47.70, 7.40 47.80, 7.25 47.80, 7.25 47.70)))'
);
```

The polygon is `longitude latitude` pairs, first point repeated at the end.
A drawing tool such as https://geojson.io helps to get the coordinates.

## The panel

| Tab                       | What you do                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Photos                    | Approve or reject. Rejected files are deleted; approved files move to the public bucket. Max 10 photos per place.  |
| Reports                   | Change the place status if needed (verify, permanently closed, hide), then mark the report resolved or dismiss it. |
| Suggestions               | Approve/reject members' edit suggestions. Recent direct edits by trusted members are listed too, with **Undo**.    |
| Unverified / Maybe closed | Verify after checking, mark closed, or hide (spam, private home).                                                  |

"Mute for 7 days" stops a member from adding, editing, rating, reporting or uploading.
Every action is written to `moderation_log` (who, what, when).

## How photo approval works

- The phone resizes the photo and removes all metadata (GPS included) **before** upload.
- Files go to the private bucket `photos-pending`. Only the uploader and the region's
  moderators can open them.
- Approve/reject calls the Edge Function `supabase/functions/photo-review`. It checks
  (with the moderator's own login) that they may review this photo, then moves or deletes
  the files with the service key. The service key never reaches the browser.
