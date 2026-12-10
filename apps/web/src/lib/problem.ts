/**
 * Build the solver request from a production: scenes x characters x actors become tasks with the
 * people who must be present; director rules become solver rules.
 */
import { expandRule, type SolverRule } from './rules';
import {
	KIND_LABEL,
	type ProductionData,
	type SolverPlacement,
	type SolverTask,
	type TaskInfo
} from './types';

export interface SolverProblem {
	version: 1;
	days: { date: string; start: number; end: number; spaces: number; label?: string | null }[];
	people: { id: string; name: string }[];
	conflicts: {
		person: string;
		date: string;
		start: number | null;
		end: number | null;
		note: string | null;
	}[];
	tasks: SolverTask[];
	rules: SolverRule[];
	previous?: SolverPlacement[] | null;
	options: {
		granularity: number;
		time_limit: number;
		freeze_before?: string | null;
		workers?: number;
	};
}

export interface BuildOptions {
	timeLimit?: number;
	previous?: SolverPlacement[] | null;
	freezeBefore?: string | null;
}

export interface BuiltProblem {
	problem: SolverProblem;
	info: Record<string, TaskInfo>;
	warnings: string[];
}

export function sceneName(scene: { act: number; number: number }): string {
	return `Act ${scene.act}, Scene ${scene.number}`;
}

export function buildProblem(data: ProductionData, opts: BuildOptions = {}): BuiltProblem {
	const warnings: string[] = [];
	const personOf = new Map(data.characters.map((c) => [c.id, c.personId]));
	const charsByScene = new Map<string, string[]>();
	for (const sc of data.sceneCharacters) {
		const list = charsByScene.get(sc.sceneId) ?? [];
		list.push(sc.characterId);
		charsByScene.set(sc.sceneId, list);
	}
	const sceneById = new Map(data.scenes.map((s) => [s.id, s]));
	const peopleIds = new Set(data.people.map((p) => p.id));

	const castOfScene = (sceneId: string): string[] => {
		const ids = (charsByScene.get(sceneId) ?? [])
			.map((c) => personOf.get(c))
			.filter((p): p is string => !!p && peopleIds.has(p));
		return [...new Set(ids)];
	};
	const staffFor = (kind: string): string[] =>
		data.people.filter((p) => p.role === 'staff' && p.staffKinds.includes(kind)).map((p) => p.id);

	const unassigned = data.characters.filter(
		(c) => !c.personId && data.sceneCharacters.some((sc) => sc.characterId === c.id)
	);
	if (unassigned.length) {
		warnings.push(
			`${unassigned.length} character${unassigned.length === 1 ? ' has' : 's have'} no actor yet: ${unassigned
				.slice(0, 5)
				.map((c) => c.name)
				.join(', ')}${unassigned.length > 5 ? '…' : ''}`
		);
	}

	const tasks: SolverTask[] = [];
	const info: Record<string, TaskInfo> = {};
	const locks = new Map(data.locks.map((l) => [l.taskId, l]));
	const items = [...data.workItems].sort((a, b) => {
		const sa = a.sceneId ? sceneById.get(a.sceneId) : undefined;
		const sb = b.sceneId ? sceneById.get(b.sceneId) : undefined;
		if (sa && sb) return sa.act - sb.act || sa.number - sb.number || a.position - b.position;
		if (sa) return -1;
		if (sb) return 1;
		return a.position - b.position;
	});

	for (const item of items) {
		let people: string[];
		let head: string;
		const attrs: Record<string, string | number> = { kind: item.kind };
		if (item.sceneId) {
			const scene = sceneById.get(item.sceneId);
			if (!scene) continue;
			people = castOfScene(scene.id);
			head = sceneName(scene);
			attrs.act = scene.act;
			attrs.scene = scene.id;
			if (!people.length) {
				warnings.push(
					`${head} has no cast assigned, so its ${KIND_LABEL[item.kind].toLowerCase()} is skipped.`
				);
				continue;
			}
		} else {
			const scenes = data.scenes
				.filter((s) => item.act == null || s.act === item.act)
				.sort((a, b) => a.act - b.act || a.number - b.number);
			people = [...new Set(scenes.flatMap((s) => castOfScene(s.id)))];
			head = item.label?.trim() || (item.act ? `Act ${item.act} run-through` : 'Full run-through');
			if (item.act != null) attrs.act = item.act;
			if (!people.length) {
				warnings.push(`${head} has nobody to call yet.`);
				continue;
			}
		}
		people = [...new Set([...people, ...staffFor(item.kind)])];
		for (let pass = 1; pass <= item.sessions; pass++) {
			const id = `${item.id}:${pass}`;
			const suffix = item.sessions > 1 ? ` (${pass} of ${item.sessions})` : '';
			const label = item.sceneId
				? `${head} · ${KIND_LABEL[item.kind]}${suffix}`
				: `${head}${item.sessions > 1 ? ` · ${pass} of ${item.sessions}` : ''}`;
			const lock = locks.get(id);
			tasks.push({
				id,
				label,
				duration: item.minutes,
				people,
				attrs: { ...attrs, pass },
				weight: item.weight,
				requires: pass > 1 ? [`${item.id}:${pass - 1}`] : [],
				pinned: lock
					? {
							task: id,
							date: lock.date,
							start: lock.startMinute,
							end: lock.startMinute + item.minutes
						}
					: null
			});
			info[id] = { label, kind: item.kind, people, sceneId: item.sceneId };
		}
	}

	const dates = new Set(data.days.map((d) => d.date));
	const acts = [...new Set(data.scenes.map((s) => s.act))].sort((a, b) => a - b);
	const rules = [...data.rules]
		.sort((a, b) => a.position - b.position)
		.flatMap((r) => expandRule(r, acts));

	const taskIds = new Set(tasks.map((t) => t.id));
	const previous = opts.previous?.filter((p) => taskIds.has(p.task) && dates.has(p.date)) ?? null;

	return {
		problem: {
			version: 1,
			days: [...data.days]
				.sort((a, b) => a.date.localeCompare(b.date))
				.map((d) => ({
					date: d.date,
					start: d.startMinute,
					end: d.endMinute,
					spaces: d.spaces,
					label: d.note
				})),
			people: data.people.map((p) => ({ id: p.id, name: p.name })),
			conflicts: data.conflicts
				.filter((c) => dates.has(c.date))
				.map((c) => ({
					person: c.personId,
					date: c.date,
					start: c.startMinute,
					end: c.endMinute,
					note: c.note
				})),
			tasks,
			rules,
			previous: previous && previous.length ? previous : null,
			options: {
				granularity: 15,
				time_limit: opts.timeLimit ?? 10,
				freeze_before: opts.freezeBefore ?? null
			}
		},
		info,
		warnings
	};
}
