# Database migrations

Change the database through migrations, not `prisma db push`. CI builds an empty database from the migrations and fails if it differs from `schema.prisma`.

## Change the schema

1. Edit `packages/database/prisma/schema.prisma`.
2. With `packages/database/.env` pointing to a **local** database, run `bun run migrate <name>` in `packages/database`.
3. Commit the new folder in `prisma/migrations` together with the schema.

## Apply to production

`deploy/deploy.sh` runs no migrations. Take a backup, then in `packages/database`, with `DIRECT_URL` set to the direct (not pooled) connection:

```bash
bunx prisma migrate deploy
```

## One-time setup for a database made with `db push`

`migrate deploy` stops with `P3005` there, because the tables exist but the history is empty.

1. Compare the database with the schema. This only reads and prints the SQL that is missing:

   ```bash
   bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
   ```

   Only `CREATE INDEX` lines and the columns of migrations newer than `20261224190000` (`deletedAt`, `timezone`) may appear. Stop and look into anything else first.
2. Mark every migration up to and including `20261224190000_sync_with_schema` as applied:

   ```bash
   for m in $(ls prisma/migrations | grep '^2' | awk '$0 <= "20261224190000_sync_with_schema"'); do bunx prisma migrate resolve --applied "$m"; done
   ```

3. Run `bunx prisma migrate deploy`. It adds the indexes and the newer columns. Each index blocks writes to its table while it is built, so choose a quiet hour.
