/** Data access. All functions take ids that callers have already scoped to a production. */
import { error } from '@sveltejs/kit';
import { randomBytes } from 'node:crypto';
import type { ParsedScene } from '../breakdown';
import type {
	Character,
	Conflict,
	Kind,
	Lock,
	Person,
	Production,
	ProductionData,
	RehearsalDay,
	RuleParams,
	RuleRow,
	RuleTemplate,
	Scene,
	WorkItem
} from '../types';
import { db, type Sql } from './db';

export const token = (bytes = 12): string => randomBytes(bytes).toString('base64url');

export function slugify(name: string): string {
	return (
		name
			.normalize('NFKD')
			.replace(/[̀-ͯ]/g, '')
			.toLowerCase()
			.replace(/['’]/g, '')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 48) || 'production'
	);
}

// ------------------------------------------------------------------ productions

export interface ProductionSummary extends Production {
	people: number;
	scenes: number;
	days: number;
	submitted: number;
	firstDay: string | null;
	lastDay: string | null;
	coverage: number | null;
}

export async function listProductions(sql: Sql = db()): Promise<ProductionSummary[]> {
	return sql<ProductionSummary[]>`
		select p.*,
			(select count(*)::int from people x where x.production_id = p.id) as people,
			(select count(*)::int from scenes x where x.production_id = p.id) as scenes,
			(select count(*)::int from rehearsal_days x where x.production_id = p.id) as days,
			(select count(*)::int from people x where x.production_id = p.id and x.conflicts_submitted_at is not null) as submitted,
			(select min(date)::text from rehearsal_days x where x.production_id = p.id) as first_day,
			(select max(date)::text from rehearsal_days x where x.production_id = p.id) as last_day,
			(select (s.stats->>'coverage')::float from schedules s
				where s.production_id = p.id and s.status = 'published' limit 1) as coverage
		from productions p
		order by p.created_at desc`;
}

export async function getProduction(
	slug: string,
	sql: Sql = db()
): Promise<Production | undefined> {
	const [row] = await sql<Production[]>`select * from productions where slug = ${slug}`;
	return row;
}

export async function getProductionByFeed(feedToken: string, sql: Sql = db()) {
	const [row] = await sql<Production[]>`select * from productions where feed_token = ${feedToken}`;
	return row;
}

export async function createProduction(
	input: { name: string; venue?: string | null; timezone: string; opening?: string | null },
	sql: Sql = db()
): Promise<Production> {
	const base = slugify(input.name);
	let slug = base;
	for (let i = 2; (await sql`select 1 from productions where slug = ${slug}`).length; i++) {
		slug = `${base}-${i}`;
	}
	const [row] = await sql<Production[]>`
		insert into productions (slug, name, venue, timezone, opening, feed_token)
		values (${slug}, ${input.name}, ${input.venue ?? null}, ${input.timezone}, ${input.opening ?? null}, ${token(16)})
		returning *`;
	await sql`
		insert into rules (production_id, template, params, hard, position) values
		(${row.id}, 'act_order', ${JSON.stringify({ kind: 'blocking' })}::text::jsonb, true, 0),
		(${row.id}, 'kind_order', ${JSON.stringify({ before: 'music', after: 'choreography', perScene: true })}::text::jsonb, true, 1),
		(${row.id}, 'kind_order', ${JSON.stringify({ before: 'blocking', after: 'work', perScene: true })}::text::jsonb, true, 2),
		(${row.id}, 'kind_order', ${JSON.stringify({ before: 'blocking', after: 'run', perScene: false })}::text::jsonb, true, 3),
		(${row.id}, 'weekdays', ${JSON.stringify({ kind: 'run', weekdays: [5] })}::text::jsonb, true, 4)`;
	return row;
}

export async function updateProduction(
	id: string,
	input: { name: string; venue: string | null; timezone: string; opening: string | null },
	sql: Sql = db()
): Promise<void> {
	await sql`update productions set name = ${input.name}, venue = ${input.venue},
		timezone = ${input.timezone}, opening = ${input.opening} where id = ${id}`;
}

export async function deleteProduction(id: string, sql: Sql = db()): Promise<void> {
	await sql`delete from productions where id = ${id}`;
}

export async function setNeedsRepair(id: string, reason: string | null, sql: Sql = db()) {
	await sql`update productions set needs_repair = ${reason !== null}, repair_reason = ${reason} where id = ${id}`;
}

export async function loadProductionData(
	production: Production,
	sql: Sql = db()
): Promise<ProductionData> {
	const id = production.id;
	const [people, characters, scenes, sceneCharacters, workItems, days, conflicts, rules, locks] =
		await Promise.all([
			sql<Person[]>`select * from people where production_id = ${id} order by role, name`,
			sql<
				Character[]
			>`select id, name, person_id, position from characters where production_id = ${id} order by position, name`,
			sql<
				Scene[]
			>`select id, act, number, title from scenes where production_id = ${id} order by act, number`,
			sql<{ sceneId: string; characterId: string }[]>`
				select sc.scene_id, sc.character_id from scene_characters sc
				join scenes s on s.id = sc.scene_id where s.production_id = ${id}`,
			sql<WorkItem[]>`select id, scene_id, kind, label, act, minutes, sessions, weight, position
				from work_items where production_id = ${id} order by position, kind`,
			sql<RehearsalDay[]>`select id, date, start_minute, end_minute, spaces, note
				from rehearsal_days where production_id = ${id} order by date`,
			sql<Conflict[]>`select c.id, c.person_id, c.date, c.start_minute, c.end_minute, c.note
				from conflicts c join people p on p.id = c.person_id
				where p.production_id = ${id} order by c.date, c.start_minute nulls first`,
			sql<RuleRow[]>`select id, template, params, hard, enabled, position
				from rules where production_id = ${id} order by position, id`,
			sql<Lock[]>`select task_id, date, start_minute from locks where production_id = ${id}`
		]);
	return {
		production,
		people,
		characters,
		scenes,
		sceneCharacters,
		workItems,
		days,
		conflicts,
		rules,
		locks
	};
}

// ------------------------------------------------------------------ people

export interface PersonInput {
	name: string;
	email: string | null;
	phone: string | null;
	role: 'actor' | 'staff';
	staffKinds: string[];
	notifyEmail: boolean;
	notifySms: boolean;
}

export async function addPerson(
	productionId: string,
	p: PersonInput,
	sql: Sql = db()
): Promise<Person> {
	const [row] = await sql<Person[]>`
		insert into people (production_id, name, email, phone, role, staff_kinds, token, notify_email, notify_sms)
		values (${productionId}, ${p.name}, ${p.email}, ${p.phone}, ${p.role}, ${p.staffKinds},
			${token()}, ${p.notifyEmail}, ${p.notifySms})
		returning *`;
	return row;
}

export async function updatePerson(
	productionId: string,
	id: string,
	p: PersonInput,
	sql: Sql = db()
) {
	await sql`update people set name = ${p.name}, email = ${p.email}, phone = ${p.phone}, role = ${p.role},
		staff_kinds = ${p.staffKinds}, notify_email = ${p.notifyEmail}, notify_sms = ${p.notifySms}
		where id = ${id} and production_id = ${productionId}`;
}

export async function deletePerson(productionId: string, id: string, sql: Sql = db()) {
	await sql`delete from people where id = ${id} and production_id = ${productionId}`;
}

/** Replace a person's private link (and calendar feed); the old one stops working at once. */
export async function rotateToken(
	productionId: string,
	id: string,
	sql: Sql = db()
): Promise<void> {
	await sql`update people set token = ${token()} where id = ${id} and production_id = ${productionId}`;
}

export async function getPersonByToken(
	tok: string,
	sql: Sql = db()
): Promise<{ person: Person; production: Production } | undefined> {
	const [person] = await sql<Person[]>`select * from people where token = ${tok}`;
	if (!person) return undefined;
	const [production] = await sql<
		Production[]
	>`select * from productions where id = ${person.productionId}`;
	return { person, production };
}

/** Assign characters to a person by name, creating characters that don't exist yet. */
export async function assignCharacters(
	productionId: string,
	personId: string,
	names: string[],
	sql: Sql = db()
): Promise<void> {
	await sql`update characters set person_id = null where production_id = ${productionId} and person_id = ${personId}`;
	for (const name of names) {
		await sql`
			insert into characters (production_id, name, person_id, position)
			values (${productionId}, ${name}, ${personId},
				(select coalesce(max(position), 0) + 1 from characters where production_id = ${productionId}))
			on conflict (production_id, name) do update set person_id = excluded.person_id`;
	}
}

export async function setCharacterActor(
	productionId: string,
	characterId: string,
	personId: string | null,
	sql: Sql = db()
) {
	await sql`update characters set person_id = ${personId} where id = ${characterId} and production_id = ${productionId}`;
}

// ------------------------------------------------------------------ scenes

/** Replace or merge the scene breakdown. New scenes get default blocking/work items. */
export async function importBreakdown(
	productionId: string,
	scenes: ParsedScene[],
	mode: 'replace' | 'merge',
	defaults: { blocking: number; work: number },
	sql: Sql = db()
): Promise<{ scenes: number; characters: number }> {
	return sql.begin(async (tx) => {
		if (mode === 'replace') {
			await tx`delete from scenes where production_id = ${productionId}`;
		}
		const charIds = new Map<string, string>();
		const existing = await tx<{ id: string; name: string }[]>`
			select id, name from characters where production_id = ${productionId}`;
		for (const c of existing) charIds.set(c.name.toLowerCase(), c.id);
		let position = existing.length;
		let created = 0;
		for (const scene of scenes) {
			for (const name of scene.characters) {
				if (charIds.has(name.toLowerCase())) continue;
				const [row] = await tx<{ id: string }[]>`
					insert into characters (production_id, name, position)
					values (${productionId}, ${name}, ${position++}) returning id`;
				charIds.set(name.toLowerCase(), row.id);
				created++;
			}
			const [row] = await tx<{ id: string; inserted: boolean }[]>`
				insert into scenes (production_id, act, number, title)
				values (${productionId}, ${scene.act}, ${scene.number}, ${scene.title})
				on conflict (production_id, act, number) do update set title = coalesce(excluded.title, scenes.title)
				returning id, (xmax = 0) as inserted`;
			await tx`delete from scene_characters where scene_id = ${row.id}`;
			for (const name of scene.characters) {
				await tx`insert into scene_characters (scene_id, character_id)
					values (${row.id}, ${charIds.get(name.toLowerCase())!}) on conflict do nothing`;
			}
			if (row.inserted) {
				await tx`insert into work_items (production_id, scene_id, kind, minutes) values
					(${productionId}, ${row.id}, 'blocking', ${defaults.blocking}),
					(${productionId}, ${row.id}, 'work', ${defaults.work})`;
			}
		}
		if (mode === 'replace') {
			await tx`delete from characters c where c.production_id = ${productionId} and c.person_id is null
				and not exists (select 1 from scene_characters sc where sc.character_id = c.id)`;
		}
		return { scenes: scenes.length, characters: created };
	});
}

/** Save the tick grid: the full set of (scene, character) pairs. */
export async function saveGrid(
	productionId: string,
	pairs: { sceneId: string; characterId: string }[],
	sql: Sql = db()
): Promise<void> {
	await sql.begin(async (tx) => {
		await tx`delete from scene_characters sc using scenes s
			where sc.scene_id = s.id and s.production_id = ${productionId}`;
		const sceneIds = new Set(
			(await tx<{ id: string }[]>`select id from scenes where production_id = ${productionId}`).map(
				(r) => r.id
			)
		);
		const charIds = new Set(
			(
				await tx<{ id: string }[]>`select id from characters where production_id = ${productionId}`
			).map((r) => r.id)
		);
		for (const p of pairs) {
			if (!sceneIds.has(p.sceneId) || !charIds.has(p.characterId)) continue;
			await tx`insert into scene_characters (scene_id, character_id) values (${p.sceneId}, ${p.characterId})
				on conflict do nothing`;
		}
	});
}

export async function addScene(
	productionId: string,
	scene: { act: number; number: number; title: string | null },
	defaults: { blocking: number; work: number },
	sql: Sql = db()
) {
	const [row] = await sql<{ id: string }[]>`
		insert into scenes (production_id, act, number, title) values (${productionId}, ${scene.act}, ${scene.number}, ${scene.title})
		on conflict (production_id, act, number) do update set title = excluded.title returning id`;
	await sql`insert into work_items (production_id, scene_id, kind, minutes) values
		(${productionId}, ${row.id}, 'blocking', ${defaults.blocking}),
		(${productionId}, ${row.id}, 'work', ${defaults.work}) on conflict do nothing`;
}

export async function deleteScene(productionId: string, sceneId: string, sql: Sql = db()) {
	await sql`delete from scenes where id = ${sceneId} and production_id = ${productionId}`;
}

export async function addCharacter(productionId: string, name: string, sql: Sql = db()) {
	await sql`insert into characters (production_id, name, position)
		values (${productionId}, ${name}, (select coalesce(max(position), 0) + 1 from characters where production_id = ${productionId}))
		on conflict do nothing`;
}

export async function deleteCharacter(productionId: string, id: string, sql: Sql = db()) {
	await sql`delete from characters where id = ${id} and production_id = ${productionId}`;
}

// ------------------------------------------------------------------ work plan

export interface WorkCell {
	sceneId: string;
	kind: Kind;
	minutes: number;
	sessions: number;
}

/** Upsert per-scene work; cells with 0 minutes remove the work item. */
export async function saveWorkPlan(productionId: string, cells: WorkCell[], sql: Sql = db()) {
	await sql.begin(async (tx) => {
		for (const c of cells) {
			const [scene] =
				await tx`select 1 from scenes where id = ${c.sceneId} and production_id = ${productionId}`;
			if (!scene) continue;
			if (c.minutes <= 0) {
				await tx`delete from work_items where scene_id = ${c.sceneId} and kind = ${c.kind}`;
				continue;
			}
			await tx`
				insert into work_items (production_id, scene_id, kind, minutes, sessions)
				values (${productionId}, ${c.sceneId}, ${c.kind}, ${c.minutes}, ${c.sessions})
				on conflict (scene_id, kind) where scene_id is not null
				do update set minutes = excluded.minutes, sessions = excluded.sessions`;
		}
	});
}

export async function addRun(
	productionId: string,
	run: { label: string | null; act: number | null; minutes: number; sessions: number },
	sql: Sql = db()
) {
	await sql`insert into work_items (production_id, kind, label, act, minutes, sessions, weight, position)
		values (${productionId}, 'run', ${run.label}, ${run.act}, ${run.minutes}, ${run.sessions}, 2,
			(select coalesce(max(position), 0) + 1 from work_items where production_id = ${productionId}))`;
}

export async function deleteWorkItem(productionId: string, id: string, sql: Sql = db()) {
	await sql`delete from work_items where id = ${id} and production_id = ${productionId}`;
}

// ------------------------------------------------------------------ calendar

export async function upsertDays(
	productionId: string,
	days: {
		date: string;
		startMinute: number;
		endMinute: number;
		spaces: number;
		note?: string | null;
	}[],
	sql: Sql = db()
): Promise<number> {
	let n = 0;
	for (const d of days) {
		const rows = await sql`
			insert into rehearsal_days (production_id, date, start_minute, end_minute, spaces, note)
			values (${productionId}, ${d.date}, ${d.startMinute}, ${d.endMinute}, ${d.spaces}, ${d.note ?? null})
			on conflict (production_id, date) do nothing returning id`;
		n += rows.length;
	}
	return n;
}

export async function updateDay(
	productionId: string,
	id: string,
	d: { startMinute: number; endMinute: number; spaces: number; note: string | null },
	sql: Sql = db()
) {
	await sql`update rehearsal_days set start_minute = ${d.startMinute}, end_minute = ${d.endMinute},
		spaces = ${d.spaces}, note = ${d.note} where id = ${id} and production_id = ${productionId}`;
}

export async function deleteDay(productionId: string, id: string, sql: Sql = db()) {
	await sql`delete from rehearsal_days where id = ${id} and production_id = ${productionId}`;
}

// ------------------------------------------------------------------ conflicts

export interface ConflictInput {
	date: string;
	startMinute: number | null;
	endMinute: number | null;
	note: string | null;
}

/** Replace a person's conflicts on the given dates (other dates are left alone). */
export async function replaceConflicts(
	personId: string,
	dates: string[],
	conflicts: ConflictInput[],
	sql: Sql = db()
): Promise<void> {
	await sql.begin(async (tx) => {
		if (dates.length) {
			await tx`delete from conflicts where person_id = ${personId} and date = any(${dates}::date[])`;
		}
		for (const c of conflicts) {
			await tx`insert into conflicts (person_id, date, start_minute, end_minute, note)
				values (${personId}, ${c.date}, ${c.startMinute}, ${c.endMinute}, ${c.note})`;
		}
		await tx`update people set conflicts_submitted_at = now() where id = ${personId}`;
	});
}

export async function personConflicts(personId: string, sql: Sql = db()): Promise<Conflict[]> {
	return sql<Conflict[]>`select id, person_id, date, start_minute, end_minute, note
		from conflicts where person_id = ${personId} order by date`;
}

// ------------------------------------------------------------------ rules & locks

export async function addRule(
	productionId: string,
	rule: { template: RuleTemplate; params: RuleParams; hard: boolean },
	sql: Sql = db()
) {
	await sql`insert into rules (production_id, template, params, hard, position)
		values (${productionId}, ${rule.template}, ${JSON.stringify(rule.params)}::text::jsonb, ${rule.hard},
			(select coalesce(max(position), 0) + 1 from rules where production_id = ${productionId}))`;
}

export async function updateRuleFlags(
	productionId: string,
	id: string,
	flags: { hard?: boolean; enabled?: boolean },
	sql: Sql = db()
) {
	if (flags.hard !== undefined)
		await sql`update rules set hard = ${flags.hard} where id = ${id} and production_id = ${productionId}`;
	if (flags.enabled !== undefined)
		await sql`update rules set enabled = ${flags.enabled} where id = ${id} and production_id = ${productionId}`;
}

export async function deleteRule(productionId: string, id: string, sql: Sql = db()) {
	await sql`delete from rules where id = ${id} and production_id = ${productionId}`;
}

export async function setLock(
	productionId: string,
	lock: Lock | { taskId: string; remove: true },
	sql: Sql = db()
) {
	if ('remove' in lock) {
		await sql`delete from locks where production_id = ${productionId} and task_id = ${lock.taskId}`;
		return;
	}
	await sql`insert into locks (production_id, task_id, date, start_minute)
		values (${productionId}, ${lock.taskId}, ${lock.date}, ${lock.startMinute})
		on conflict (production_id, task_id) do update set date = excluded.date, start_minute = excluded.start_minute`;
}

export async function requireProduction(slug: string): Promise<Production> {
	const p = await getProduction(slug);
	if (!p) error(404, 'No production at this address.');
	return p;
}
