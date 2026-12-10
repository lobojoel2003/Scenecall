import { describe, expect, it } from 'vitest';
import { buildProblem } from './problem';
import type { ProductionData } from './types';

function data(): ProductionData {
	return {
		production: {
			id: 'prod',
			slug: 'p',
			name: 'Show',
			venue: null,
			timezone: 'UTC',
			opening: null,
			feedToken: 'f',
			needsRepair: false,
			repairReason: null,
			createdAt: new Date()
		},
		people: [
			{
				id: 'ana',
				productionId: 'prod',
				name: 'Ana',
				email: null,
				phone: null,
				role: 'actor',
				staffKinds: [],
				token: 't1',
				notifyEmail: true,
				notifySms: false,
				conflictsSubmittedAt: null
			},
			{
				id: 'ben',
				productionId: 'prod',
				name: 'Ben',
				email: null,
				phone: null,
				role: 'actor',
				staffKinds: [],
				token: 't2',
				notifyEmail: true,
				notifySms: false,
				conflictsSubmittedAt: null
			},
			{
				id: 'md',
				productionId: 'prod',
				name: 'Music Director',
				email: null,
				phone: null,
				role: 'staff',
				staffKinds: ['music'],
				token: 't3',
				notifyEmail: true,
				notifySms: false,
				conflictsSubmittedAt: null
			}
		],
		characters: [
			{ id: 'puck', name: 'Puck', personId: 'ana', position: 0 },
			{ id: 'fairy', name: 'Fairy', personId: 'ana', position: 1 },
			{ id: 'bottom', name: 'Bottom', personId: 'ben', position: 2 },
			{ id: 'snug', name: 'Snug', personId: null, position: 3 }
		],
		scenes: [
			{ id: 's21', act: 2, number: 1, title: 'Wood' },
			{ id: 's11', act: 1, number: 1, title: 'Court' },
			{ id: 's12', act: 1, number: 2, title: null }
		],
		sceneCharacters: [
			{ sceneId: 's11', characterId: 'puck' },
			{ sceneId: 's11', characterId: 'fairy' },
			{ sceneId: 's21', characterId: 'bottom' },
			{ sceneId: 's21', characterId: 'puck' },
			{ sceneId: 's12', characterId: 'snug' }
		],
		workItems: [
			{
				id: 'w1',
				sceneId: 's21',
				kind: 'music',
				label: null,
				act: null,
				minutes: 45,
				sessions: 2,
				weight: 1,
				position: 0
			},
			{
				id: 'w2',
				sceneId: 's11',
				kind: 'blocking',
				label: null,
				act: null,
				minutes: 60,
				sessions: 1,
				weight: 1,
				position: 0
			},
			{
				id: 'w3',
				sceneId: 's12',
				kind: 'blocking',
				label: null,
				act: null,
				minutes: 30,
				sessions: 1,
				weight: 1,
				position: 0
			},
			{
				id: 'run',
				sceneId: null,
				kind: 'run',
				label: null,
				act: null,
				minutes: 120,
				sessions: 1,
				weight: 2,
				position: 9
			}
		],
		days: [
			{ id: 'd2', date: '2027-01-12', startMinute: 1140, endMinute: 1320, spaces: 1, note: null },
			{
				id: 'd1',
				date: '2027-01-11',
				startMinute: 1140,
				endMinute: 1320,
				spaces: 1,
				note: 'First day'
			}
		],
		conflicts: [
			{
				id: 'c1',
				personId: 'ben',
				date: '2027-01-11',
				startMinute: null,
				endMinute: null,
				note: 'Work'
			},
			{
				id: 'c2',
				personId: 'ben',
				date: '2027-02-01',
				startMinute: null,
				endMinute: null,
				note: 'not a rehearsal day'
			}
		],
		rules: [
			{
				id: 'r',
				template: 'act_order',
				params: { kind: 'blocking' },
				hard: true,
				enabled: true,
				position: 0
			}
		],
		locks: [{ taskId: 'w2:1', date: '2027-01-12', startMinute: 1140 }]
	};
}

describe('buildProblem', () => {
	it('turns scenes x characters x actors into tasks with the people who must be there', () => {
		const { problem, info, warnings } = buildProblem(data(), { timeLimit: 7 });
		expect(problem.tasks.map((t) => t.id)).toEqual(['w2:1', 'w1:1', 'w1:2', 'run:1']);
		const [block, music1, music2, run] = problem.tasks;
		expect(block).toMatchObject({
			label: 'Act 1, Scene 1 · Blocking',
			people: ['ana'],
			attrs: { act: 1, scene: 's11', kind: 'blocking', pass: 1 }
		});
		expect(music1.label).toBe('Act 2, Scene 1 · Music (1 of 2)');
		expect(music1.people).toEqual(['ben', 'ana', 'md']);
		expect(music2.requires).toEqual(['w1:1']);
		expect(run).toMatchObject({
			label: 'Full run-through',
			people: ['ana', 'ben'],
			weight: 2,
			attrs: { kind: 'run' }
		});
		expect(info['w1:2']).toMatchObject({ kind: 'music', sceneId: 's21' });
		expect(warnings.join(' ')).toMatch(/1 character has no actor yet: Snug/);
		expect(warnings.join(' ')).toMatch(/Act 1, Scene 2 has no cast assigned/);
		expect(problem.options.time_limit).toBe(7);
	});

	it('sorts days, keeps only conflicts on rehearsal days and pins locked items', () => {
		const { problem } = buildProblem(data());
		expect(problem.days.map((d) => d.date)).toEqual(['2027-01-11', '2027-01-12']);
		expect(problem.days[0].label).toBe('First day');
		expect(problem.conflicts).toEqual([
			{ person: 'ben', date: '2027-01-11', start: null, end: null, note: 'Work' }
		]);
		expect(problem.tasks[0].pinned).toEqual({
			task: 'w2:1',
			date: '2027-01-12',
			start: 1140,
			end: 1200
		});
		expect(problem.rules.map((r) => r.label)).toEqual(['Block Act 1 before Act 2']);
	});

	it('passes the previous schedule for repair, minus vanished tasks and days', () => {
		const { problem } = buildProblem(data(), {
			previous: [
				{ task: 'w2:1', date: '2027-01-11', start: 1140, end: 1200 },
				{ task: 'gone:1', date: '2027-01-11', start: 1200, end: 1260 },
				{ task: 'w1:1', date: '2027-03-01', start: 1140, end: 1185 }
			],
			freezeBefore: '2027-01-12'
		});
		expect(problem.previous).toEqual([
			{ task: 'w2:1', date: '2027-01-11', start: 1140, end: 1200 }
		]);
		expect(problem.options.freeze_before).toBe('2027-01-12');
	});
});
