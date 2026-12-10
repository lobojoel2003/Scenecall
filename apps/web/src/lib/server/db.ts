import postgres from 'postgres';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config';

export type Sql = postgres.Sql;

let client: Sql | undefined;

/** The shared connection pool. Dates come back as `YYYY-MM-DD` strings, columns as camelCase. */
export function db(): Sql {
	client ??= postgres(config.databaseUrl, {
		max: 10,
		onnotice: () => {},
		transform: { ...postgres.camel, json: false },
		types: {
			date: {
				to: 1082,
				from: [1082],
				serialize: (x: string) => x,
				parse: (x: string) => x
			}
		}
	});
	return client;
}

function migrationsDir(): string {
	const candidates = [
		process.env.MIGRATIONS_DIR,
		path.resolve(process.cwd(), 'migrations'),
		path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../migrations')
	].filter((x): x is string => Boolean(x));
	return candidates[0];
}

/** Apply any SQL files in ./migrations that have not run yet, in name order. */
export async function migrate(sql: Sql = db()): Promise<string[]> {
	await sql`create table if not exists schema_migrations (
		version text primary key,
		applied_at timestamptz not null default now()
	)`;
	const dir = migrationsDir();
	const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
	const done = new Set(
		(await sql<{ version: string }[]>`select version from schema_migrations`).map((r) => r.version)
	);
	const applied: string[] = [];
	for (const file of files) {
		if (done.has(file)) continue;
		const text = await readFile(path.join(dir, file), 'utf8');
		await sql.begin(async (tx) => {
			await tx.unsafe(text);
			await tx`insert into schema_migrations (version) values (${file})`;
		});
		applied.push(file);
	}
	return applied;
}
