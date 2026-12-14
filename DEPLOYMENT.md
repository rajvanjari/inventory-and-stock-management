# Deployment

## Local

Use the commands in [README.md](README.md). Configure a separate `PARTFLEET_DB_PATH` for each environment. Keep the site origin aligned with the URL used in the browser. Running a production Next.js build locally uses `npm.cmd run build` then `npm.cmd start`, with `PARTFLEET_LOCAL=1` still required. Run the import worker separately.

This Windows workspace has Node and npm. It has no accessible PostgreSQL server, psql or Docker. WSL distribution enumeration is denied. npm registry access is restricted. The initial install used the locally available npm cache and pinned lockfile.

## Backup and restore drill

For application-consistent local backups, use SQLite `VACUUM INTO` to a new path, including the committed WAL state. Run `npm.cmd run benchmark` for a non-production backup and validation against a separate snapshot. A restore should use a fresh path while the original database remains available for investigation.

## Production prerequisites

Provision PostgreSQL, add and verify the production adapter and migrations, verify an independent restore, configure encrypted private storage and identity and billing providers, then add production infrastructure. Live deployment, customer email and payment are outside this local release. A publicly reachable service requires separate authorization.
