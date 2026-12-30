# Names of settings say where they belong, what they are for and what they are

- Status: accepted
- Decided by: owner

A name has up to three parts in this order: `S3_BACKUPS_ACCESS_KEY_ID`. It leaves out a part that says nothing new, as in `MAIL_FROM`.

| Part | Says | Examples |
| --- | --- | --- |
| Group | which part of the system it belongs to | `APP`, `DB`, `S3`, `AUTH`, `MAIL`, `BACKUP`, `TELEGRAM`, `HEALTHCHECKS` |
| Use | which one of several | `FILES`, `BACKUPS`, `WEB`, `ADMIN` |
| Kind | what the value is, in the words of the service that gives it | `ACCESS_KEY_ID`, `ENCRYPTION_KEY`, `URL` |

- `KEY` alone is not enough. Say which kind, such as `PING_KEY` or `ENCRYPTION_KEY`.
- A shared variable in Coolify starts with the service that the value comes from, such as `R2` or `RESEND`. [The guide](../../deploy/README.md#a-new-environment) says which setting takes it.
- These keep their names: `PORT`, because hosting tools expect it, `SERVICE_…`, because Coolify makes them up, and what only the compose file reads about the containers, such as `STACK_NAME` and `WEB_MEMORY`. `SERVER_ADDRESS` too, because only the compose file sets it.

## Why

- The values are entered by hand, so a name has to say on its own what belongs there.
- `S3_ACCESS_KEY_ID` did not say which of the two buckets it opens, and `BACKUP_KEY` did not say that it locks the files and does not open the bucket.

## What we rejected

- Reading old names too, or refusing to start when one has a value. No environment ran with the old names, and the compose file hands on only the names it knows.

## What would make us reopen this

A setting is renamed after an environment runs. Then the parts should refuse to start while the old name still has a value, so that no old password stays behind.
