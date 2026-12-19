# Slate

**Run the app (about 2 minutes):**

1. Use Node 22.12 or newer: `node -v`
2. Install: `npm install`
3. Start: `npm run dev`
4. Open http://localhost:3000

**Run the backend too (about 5 minutes, first time only):**

1. Start the database: `docker run -d --name slate-db -e POSTGRES_USER=slate -e POSTGRES_PASSWORD=slate -e POSTGRES_DB=slate -p 5433:5432 postgres:16-alpine`
2. Make a test database: `docker exec slate-db psql -U slate -c "CREATE DATABASE slate_test;"`
3. Copy settings: `cp .env.example .env.local`
4. Create the tables: `npm run db:migrate` and `npm run db:test:migrate`
5. Optional: add `ANTHROPIC_API_KEY` to `.env.local`. Without it, Slate uses its rules reader.

**Other commands**

1. `npm test`: all tests, including the full Northline story on a real database
2. `npm run arena`: writes `arena/answers.json` (provisional format until the organizer shares theirs)
3. `npm run examples`: writes one Northline response per route to [docs/examples](docs/examples)

**Check your work before you push:** `npm run lint`, `npm run build` and `npm test`

**Where things are**

1. [Build plan](docs/BUILD_PLAN.md)
2. [Repo rules](agent.md)
3. [Test plan](docs/test-plan.md)

Put keys in `.env.local`. Git ignores it, so it never reaches GitHub.

**AI tools used:** Claude, Claude Code and Adaption.

**Next:** run `npm install`.
