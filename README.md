# Repo Documentary

Paste a public GitHub repository and watch its history as a short film: eras, turning points, rewrites and quiet years, narrated on an animated timeline. Every line of narration links to the commits behind it.

**Status:** in development.

## Development

Requires Node.js 24 and pnpm. There is one environment: production. Local development uses the same database.

```sh
pnpm install
cp .env.example .env.local   # then fill in the values
pnpm db:migrate              # apply database migrations
pnpm dev                     # start the app
pnpm check                   # types, lint and unit tests
pnpm test:db                 # database tests, always rolled back
```

After changing `src/db/schema.ts`, run `pnpm db:generate` to create a migration.
