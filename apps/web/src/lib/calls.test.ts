import { describe, expect, it } from 'vitest';
import { callSignature, callsByPerson, callsOn, diffCalls } from './calls';
import type { Placement, TaskInfo } from './types';

const labels: Record<string, TaskInfo> = {
	a: { label: 'Act 1, Scene 1 · Blocking', kind: 'blocking', people: ['ana', 'ben'] },
	b: { label: 'Act 1, Scene 2 · Blocking', kind: 'blocking', people: ['ben'] },
	c: { label: 'Act 2, Scene 1 · Music', kind: 'music', people: ['ana'] }
};
const p = (taskId: string, date: string, start: number, end: number): Placement => ({
	taskId,
	date,
	startMinute: start,
	endMinute: end,
	space: 0,
	people: labels[taskId].people
});

describe('calls', () => {
	it('gives each person one call per day with idle time', () => {
		const calls = callsByPerson(
			[p('a', '2027-01-11', 1140, 1200), p('c', '2027-01-11', 1260, 1320)],
			labels
		);
		const ana = calls.get('ana')!;
		expect(ana).toHaveLength(1);
		expect(ana[0]).toMatchObject({ call: 1140, release: 1320, idle: 60 });
		expect(ana[0].items.map((i) => i.taskId)).toEqual(['a', 'c']);
		expect(calls.get('ben')![0]).toMatchObject({ call: 1140, release: 1200, idle: 0 });
	});

	it('looks up a single date', () => {
		const on = callsOn(
			'2027-01-12',
			[p('a', '2027-01-11', 1140, 1200), p('b', '2027-01-12', 1140, 1200)],
			labels
		);
		expect([...on.keys()]).toEqual(['ben']);
	});

	it('fingerprints calls so unchanged ones need no message', () => {
		const one = callsOn('2027-01-11', [p('a', '2027-01-11', 1140, 1200)], labels).get('ana');
		const same = callsOn('2027-01-11', [p('a', '2027-01-11', 1140, 1200)], labels).get('ana');
		const later = callsOn('2027-01-11', [p('a', '2027-01-11', 1170, 1230)], labels).get('ana');
		expect(callSignature(one)).toBe(callSignature(same));
		expect(callSignature(one)).not.toBe(callSignature(later));
		expect(callSignature(undefined)).toBe('none');
	});

	it('diffs two schedules from a date on, including people no longer called', () => {
		const before = {
			placements: [
				p('a', '2027-01-11', 1140, 1200),
				p('b', '2027-01-12', 1140, 1200),
				p('c', '2027-01-05', 1140, 1200)
			],
			labels
		};
		const after = {
			placements: [
				p('a', '2027-01-14', 1140, 1200),
				p('b', '2027-01-12', 1140, 1200),
				p('c', '2027-01-06', 1140, 1200)
			],
			labels
		};
		const diffs = diffCalls(before, after, '2027-01-10');
		expect(diffs.map((d) => [d.personId, d.date, Boolean(d.before), Boolean(d.after)])).toEqual([
			['ana', '2027-01-11', true, false],
			['ben', '2027-01-11', true, false],
			['ana', '2027-01-14', false, true],
			['ben', '2027-01-14', false, true]
		]);
	});
});
