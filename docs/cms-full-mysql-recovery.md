# Casa full MySQL backup and isolated recovery

This is an operator rehearsal path, not a verified GoDaddy snapshot or production rollback. The existing Super Admin business export remains useful for selective recovery, but it excludes password hashes, sessions, database structure and hosting assets. A full encrypted SQL dump preserves the database structure and rows; the isolated restore then quarantines active business processes before any app can be started.

## Backup path

`scripts/full-mysql-backup.mjs` accepts an absolute output path ending `.casa.sql.gz.enc` outside the website repository. It reads `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` and a private `CASA_BACKUP_PASSPHRASE` from the approved process environment. Do not put the passphrase or database password in command arguments, chat, a repository file or a support ticket. The passphrase must be retained in a separate owner-controlled secret store; losing it makes the backup unreadable. Keep the encrypted artifact and its returned SHA-256 in private off-host storage.

The script selects a verified Oracle MySQL 8+ client, preferring `CASA_MYSQL_CLIENT_DIR` when set and the installed MySQL Workbench client on this Windows PC. It refuses the MariaDB client currently on PATH. It creates a short-lived, user-restricted MySQL option file outside the repo, forces TCP, and gives the child process only routine OS variables. Remote source connections require `CASA_MYSQL_SSL_CA` pointing to a CA file and verified server identity; otherwise use an approved local secure tunnel. The encrypted stream uses a random salt and nonce with scrypt and AES-256-GCM; no plaintext SQL file is written. A failed dump is removed rather than returned as a backup.

After an interrupted backup or restore, inspect only the recognized `CasaHijamaMySQL-*` folders under this PC's private Local AppData (or the local temp directory on Unix) for an old `client.cnf`. Remove an orphan only after verifying its resolved path, ownership and age; it contains a database credential. A clean exit removes its own folder.

An InnoDB `--single-transaction` dump does not protect against concurrent schema changes. Freeze application writes and migrations for a real release backup, retain a matching source package, and compare the encrypted artifact hash after copying it off-host. MySQL client privileges for routines, triggers or events may differ by hosting plan; an exit code zero and an isolated restore are required before relying on the artifact.

## Isolated restore path

`scripts/restore-full-mysql.mjs` accepts an absolute encrypted backup path. It uses the same `DB_*` settings and passphrase, plus `CONFIRM_RESTORE_DB` matching an **empty local** `casa_restore_*` database. Use a dedicated MySQL account granted only that target schema; global, other-database and role grants are rejected. The script authenticates the entire encrypted file before executing any SQL, forces TCP, records all restored table counts before quarantine, and refuses a repeat import. A failed or partial target must be discarded; it is not a usable recovery copy.

After import, one transaction sets `recovery_inspection_only=true`, closes online booking, revokes restored sessions, disables restored staff accounts, marks retryable email jobs `UNKNOWN`, clears controlled inbox receipt proofs, and moves nonterminal test checkout attempts and their awaiting-payment orders into review. It removes stale checkout redirect URLs. These changes protect a local rehearsal copy; they intentionally differ from the raw dump. The original encrypted artifact stays unchanged. The app checks this marker before it opens a public listener or starts workers and refuses to start. Keep the copy local, without external credentials or a public listener, while inspecting records. Do not clear the marker directly to make the app start: first reconcile the restored records and external mail/payment state, establish a guarded recovery Super Admin credential, and run the release checks. A runnable full recovery flow remains unverified.

The startup refusal is enforced by this revised server source. Pair the restored database with the same reviewed server revision; an older app build may not know the inspection marker. The marker is a safety interlock, not a substitute for network isolation while the copy is under review.

## Current proof and release gate

`server/tests/full-db-backup.mjs` uses disposable loopback MySQL, the real installed Windows MySQL 8 clients and a target-only account. It restored 23 tables, compared pre-quarantine table counts and selected order, admin and media records, and checked wrong-key, tamper, remote-target, broad-grant, repeat-import and quarantine behavior. It deletes the test databases and encrypted fixture afterward.

No real GoDaddy database backup, off-host copy, CA identity, exact live code artifact or hosting-level rollback has been verified. The GoDaddy CLI has no documented Node.js database snapshot/restore command. Do not publish schema or checkout changes on the strength of this local rehearsal. A production cutover needs the actual host backup/restore route, a physical inventory baseline, approved maintenance window, and an isolated restore of that exact live snapshot.
