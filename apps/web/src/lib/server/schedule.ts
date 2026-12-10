/** Solving, storing, publishing and repairing schedules. */
import { diffCalls, type CallDiff } from '../calls';
import { buildProblem } from '../problem';
import { fmtDate, todayIn } from '../time';
import type { Placement, Production, Schedule, SolverPlacement, TaskInfo } from '../types';
import { config } from './config';
import { db, type Sql } from './db';
import { loadProductionData, setNeedsRepair } from './repo';
import { callSolver } from './solver';

type ScheduleRow = Omit<Schedule, 'placements'>;

export interface ScheduleSummary {
	id: string;
	version: number;
	status: Schedule['status'];
	isRepair: boolean;
	coverage: number;
	createdAt: Date;
	publishedAt: Date | null;
}

export async function listSchedules(
	productionId: string,
	sql: Sql = db()
): Promise<ScheduleSummary[]> {
	return sql<ScheduleSummary[]>`
		select id, version, status, is_repair, (stats->>'coverage')::float as coverage, created_at, published_at
		from schedules where production_id = ${productionId} order by version desc limit 20`;
}

export async function getSchedule(
	productionId: string,
	which: 'published' | 'draft' | { id: string },
	sql: Sql = db()
): Promise<Schedule | null> {
	const rows =
		typeof which === 'object'
			? await sql<
					ScheduleRow[]
				>`select * from schedules where production_id = ${productionId} and id = ${which.id}`
			: await sql<
					ScheduleRow[]
				>`select * from schedules where production_id = ${productionId} and status = ${which}
				order by version desc limit 1`;
	const row = rows[0];
	if (!row) return null;
	const placements = await sql<Placement[]>`
		select task_id, date, start_minute, end_minute, space, people::text[] as people
		from placements where schedule_id = ${row.id} order by date, start_minute, space`;
	return { ...row, placements };
}

function toSolver(p: Placement): SolverPlacement {
	return { task: p.taskId, date: p.date, start: p.startMinute, end: p.endMinute, space: p.space };
}

export interface SolveResult {
	schedule: Schedule;
	warnings: string[];
}

/** Solve, or repair the published schedule, and store the result as the draft. */
export async function solveProduction(
	production: Production,
	sql: Sql = db()
): Promise<SolveResult> {
	const data = await loadProductionData(production, sql);
	const published = await getSchedule(production.id, 'published', sql);
	const today = todayIn(production.timezone);
	const { problem, info, warnings } = buildProblem(data, {
		timeLimit: config.solverTimeLimit,
		previous: published?.placements.map(toSolver) ?? null,
		freezeBefore: today
	});
	const solution = await callSolver(problem);
	const isRepair = problem.previous != null;
	const scheduleId = await sql.begin(async (tx) => {
		await tx`delete from schedules where production_id = ${production.id} and status = 'draft'`;
		const [{ next }] = await tx<{ next: number }[]>`
			select coalesce(max(version), 0) + 1 as next from schedules where production_id = ${production.id}`;
		const [row] = await tx<{ id: string }[]>`
			insert into schedules (production_id, version, status, is_repair, solver_status, stats,
				explanations, changes, unscheduled, labels)
			values (${production.id}, ${next}, 'draft', ${isRepair}, ${solution.status},
				${JSON.stringify(solution.stats)}::text::jsonb, ${JSON.stringify(solution.explanations)}::text::jsonb,
				${JSON.stringify(solution.changes)}::text::jsonb, ${JSON.stringify(solution.unscheduled)}::text::jsonb,
				${JSON.stringify(info)}::text::jsonb)
			returning id`;
		for (const p of solution.placements) {
			await tx`insert into placements (schedule_id, task_id, date, start_minute, end_minute, space, people)
				values (${row.id}, ${p.task}, ${p.date}, ${p.start}, ${p.end}, ${p.space ?? 0},
					${info[p.task]?.people ?? []}::uuid[])`;
		}
		return row.id;
	});
	const schedule = await getSchedule(production.id, { id: scheduleId }, sql);
	return { schedule: schedule!, warnings };
}

export interface PublishResult {
	diffs: CallDiff[];
	tomorrow: string;
}

/** Make the draft the published schedule and work out whose calls changed from today on. */
export async function publishDraft(
	production: Production,
	sql: Sql = db()
): Promise<PublishResult> {
	const draft = await getSchedule(production.id, 'draft', sql);
	if (!draft) throw new Error('There is no draft schedule to publish.');
	const previous = await getSchedule(production.id, 'published', sql);
	await sql.begin(async (tx) => {
		await tx`update schedules set status = 'archived' where production_id = ${production.id} and status = 'published'`;
		await tx`update schedules set status = 'published', published_at = now() where id = ${draft.id}`;
		// Locks for items that no longer exist are dropped.
		await tx`delete from locks l where l.production_id = ${production.id}
			and not exists (select 1 from placements p where p.schedule_id = ${draft.id} and p.task_id = l.task_id)`;
	});
	await setNeedsRepair(production.id, null, sql);
	const today = todayIn(production.timezone);
	const diffs = diffCalls(previous, draft, today);
	return { diffs, tomorrow: nextDate(today) };
}

export async function discardDraft(productionId: string, sql: Sql = db()) {
	await sql`delete from schedules where production_id = ${productionId} and status = 'draft'`;
}

function nextDate(date: string): string {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + 1);
	return d.toISOString().slice(0, 10);
}

/**
 * After someone's conflicts change, check whether the published schedule still holds.
 * Flags the production for repair with a human reason when it does not.
 */
export async function checkPublishedAgainstConflicts(
	production: Production,
	person: { id: string; name: string },
	sql: Sql = db()
): Promise<number> {
	const today = todayIn(production.timezone);
	const broken = await sql<{ taskId: string; date: string }[]>`
		select distinct p.task_id, p.date::text as date
		from schedules s
		join placements p on p.schedule_id = s.id
		join conflicts c on c.person_id = ${person.id} and c.date = p.date
		where s.production_id = ${production.id} and s.status = 'published'
			and ${person.id}::uuid = any(p.people)
			and p.date >= ${today}
			and (c.start_minute is null or (c.start_minute < p.end_minute and p.start_minute < c.end_minute))`;
	if (broken.length) {
		const first = broken.map((b) => b.date).sort()[0];
		const reason = `${person.name}'s new conflicts break ${broken.length} published ${
			broken.length === 1 ? 'call' : 'calls'
		} (first on ${fmtDate(first)}).`;
		const existing =
			production.needsRepair && production.repairReason ? `${production.repairReason} ` : '';
		await setNeedsRepair(
			production.id,
			existing.includes(reason) ? existing.trim() : `${existing}${reason}`,
			sql
		);
	}
	return broken.length;
}

export type { CallDiff, TaskInfo };
