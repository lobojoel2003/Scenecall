import { describe, expect, it } from 'vitest';
import { describeRule, expandRule, ruleFromForm } from './rules';
import type { RuleRow } from './types';

const rule = (template: RuleRow['template'], params: RuleRow['params'], hard = true): RuleRow => ({
	id: 'r1',
	template,
	params,
	hard,
	enabled: true,
	position: 0
});

describe('describeRule', () => {
	it('speaks like a director', () => {
		expect(describeRule(rule('act_order', { kind: 'blocking' }))).toBe(
			'Block Act 1 before Act 2, and so on'
		);
		expect(
			describeRule(rule('kind_order', { before: 'music', after: 'choreography', perScene: true }))
		).toBe('Music before choreography (per scene)');
		expect(describeRule(rule('weekdays', { kind: 'run', weekdays: [5] }))).toBe(
			'Run-throughs only on Saturdays'
		);
		expect(describeRule(rule('weekdays', { kind: 'music', weekdays: [0, 3] }))).toBe(
			'Music only on Mondays and Thursdays'
		);
		expect(describeRule(rule('window', { kind: 'choreography', notBefore: '2027-02-01' }))).toBe(
			'Choreography from Mon 1 Feb'
		);
		expect(describeRule(rule('daily_cap', { minutes: 180 }))).toBe(
			'Nobody called for more than 3 hours a day'
		);
		expect(describeRule(rule('daily_cap', { minutes: 150 }))).toBe(
			'Nobody called for more than 150 minutes a day'
		);
	});
});

describe('expandRule', () => {
	it('chains act order across consecutive acts', () => {
		const out = expandRule(rule('act_order', { kind: 'blocking' }), [1, 2, 3]);
		expect(out.map((r) => r.label)).toEqual([
			'Block Act 1 before Act 2',
			'Block Act 2 before Act 3'
		]);
		expect(out[0]).toMatchObject({
			kind: 'precedence',
			before: { attrs: { act: 1, kind: 'blocking' } },
			after: { attrs: { act: 2, kind: 'blocking' } },
			hard: true
		});
	});

	it('scopes work order to scenes when asked', () => {
		const [r] = expandRule(
			rule('kind_order', { before: 'music', after: 'choreography', perScene: true }, false),
			[1]
		);
		expect(r).toMatchObject({ kind: 'precedence', same: ['scene'], hard: false });
	});

	it('maps weekday, window and cap rules', () => {
		expect(expandRule(rule('weekdays', { kind: 'run', weekdays: [5] }), [1])[0]).toMatchObject({
			kind: 'weekdays',
			weekdays: [5],
			tasks: { attrs: { kind: 'run' } }
		});
		expect(
			expandRule(rule('window', { kind: 'run', notBefore: '2027-03-01', notAfter: null }), [1])[0]
		).toMatchObject({
			kind: 'window',
			not_before: '2027-03-01',
			not_after: null
		});
		expect(expandRule(rule('daily_cap', { minutes: 240 }), [1])[0]).toMatchObject({
			kind: 'max_person_minutes',
			minutes: 240
		});
	});

	it('drops disabled and empty rules', () => {
		expect(expandRule({ ...rule('daily_cap', { minutes: 60 }), enabled: false }, [1])).toEqual([]);
		expect(expandRule(rule('window', { kind: 'run' }), [1])).toEqual([]);
		expect(expandRule(rule('act_order', { kind: 'blocking' }), [1])).toEqual([]);
	});
});

describe('ruleFromForm', () => {
	const form = (entries: [string, string][]) => {
		const f = new FormData();
		for (const [k, v] of entries) f.append(k, v);
		return f;
	};

	it('builds valid rules', () => {
		expect(
			ruleFromForm(
				form([
					['template', 'weekdays'],
					['kind', 'run'],
					['weekdays', '5'],
					['weekdays', '6']
				])
			)
		).toEqual({
			template: 'weekdays',
			params: { kind: 'run', weekdays: [5, 6] }
		});
		expect(
			ruleFromForm(
				form([
					['template', 'daily_cap'],
					['hours', '2.5']
				])
			)
		).toEqual({
			template: 'daily_cap',
			params: { minutes: 150 }
		});
	});

	it('rejects nonsense with a readable message', () => {
		expect(ruleFromForm(form([['template', 'nope']]))).toBe('Pick a rule type.');
		expect(
			ruleFromForm(
				form([
					['template', 'kind_order'],
					['before', 'music'],
					['after', 'music']
				])
			)
		).toMatch(/two different/);
		expect(
			ruleFromForm(
				form([
					['template', 'weekdays'],
					['kind', 'run']
				])
			)
		).toMatch(/weekday/);
		expect(
			ruleFromForm(
				form([
					['template', 'window'],
					['notBefore', '2027-03-02'],
					['notAfter', '2027-03-01']
				])
			)
		).toMatch(/after the end/);
	});
});
