/** Daily calls: who is needed when, and what changed since the last call went out. */
import type { Placement, TaskInfo } from './types';

export interface CallItem {
	taskId: string;
	label: string;
	kind: string;
	start: number;
	end: number;
}

export interface PersonCall {
	personId: string;
	date: string;
	call: number;
	release: number;
	items: CallItem[];
	idle: number;
}

export function callsByPerson(
	placements: Placement[],
	labels: Record<string, TaskInfo>
): Map<string, PersonCall[]> {
	const grouped = new Map<string, Map<string, CallItem[]>>();
	for (const p of placements) {
		const info = labels[p.taskId];
		for (const person of p.people) {
			const byDate = grouped.get(person) ?? new Map<string, CallItem[]>();
			const list = byDate.get(p.date) ?? [];
			list.push({
				taskId: p.taskId,
				label: info?.label ?? p.taskId,
				kind: info?.kind ?? 'work',
				start: p.startMinute,
				end: p.endMinute
			});
			byDate.set(p.date, list);
			grouped.set(person, byDate);
		}
	}
	const out = new Map<string, PersonCall[]>();
	for (const [person, byDate] of grouped) {
		const calls: PersonCall[] = [];
		for (const [date, items] of byDate) {
			items.sort((a, b) => a.start - b.start || a.end - b.end);
			const call = items[0].start;
			const release = Math.max(...items.map((i) => i.end));
			const work = items.reduce((s, i) => s + (i.end - i.start), 0);
			calls.push({
				personId: person,
				date,
				call,
				release,
				items,
				idle: Math.max(0, release - call - work)
			});
		}
		calls.sort((a, b) => a.date.localeCompare(b.date));
		out.set(person, calls);
	}
	return out;
}

/** All calls on one date, keyed by person. */
export function callsOn(
	date: string,
	placements: Placement[],
	labels: Record<string, TaskInfo>
): Map<string, PersonCall> {
	const out = new Map<string, PersonCall>();
	for (const [person, calls] of callsByPerson(
		placements.filter((p) => p.date === date),
		labels
	)) {
		out.set(person, calls[0]);
	}
	return out;
}

/**
 * A stable fingerprint of what a person was told for a date. `"none"` means "not called".
 * Two calls with the same signature need no new message.
 */
export function callSignature(call: PersonCall | undefined): string {
	if (!call) return 'none';
	return [call.call, call.release, ...call.items.map((i) => `${i.taskId}@${i.start}`)].join('|');
}

export interface CallDiff {
	personId: string;
	date: string;
	before: PersonCall | undefined;
	after: PersonCall | undefined;
}

/** People whose call changed between two schedules, on or after `from`. */
export function diffCalls(
	before: { placements: Placement[]; labels: Record<string, TaskInfo> } | null,
	after: { placements: Placement[]; labels: Record<string, TaskInfo> },
	from: string
): CallDiff[] {
	const a = before
		? callsByPerson(before.placements, before.labels)
		: new Map<string, PersonCall[]>();
	const b = callsByPerson(after.placements, after.labels);
	const keys = new Set<string>();
	const index = (m: Map<string, PersonCall[]>) => {
		const out = new Map<string, PersonCall>();
		for (const [person, calls] of m)
			for (const c of calls) {
				if (c.date < from) continue;
				out.set(`${person}|${c.date}`, c);
				keys.add(`${person}|${c.date}`);
			}
		return out;
	};
	const ia = index(a);
	const ib = index(b);
	const diffs: CallDiff[] = [];
	for (const key of keys) {
		const x = ia.get(key);
		const y = ib.get(key);
		if (callSignature(x) !== callSignature(y)) {
			const [personId, date] = key.split('|');
			diffs.push({ personId, date, before: x, after: y });
		}
	}
	diffs.sort((p, q) => p.date.localeCompare(q.date) || p.personId.localeCompare(q.personId));
	return diffs;
}
