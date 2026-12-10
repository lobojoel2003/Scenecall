/**
 * Director rules. The UI stores a small set of templates; `expandRule` turns each into the
 * generic solver rules (precedence, weekdays, window, max_person_minutes).
 */
import { KIND_LABEL, type Kind, type RuleParams, type RuleRow, type RuleTemplate } from './types';
import { field } from './util';
import { fmtDate } from './time';

export const WEEKDAY_NAMES = [
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
	'Sunday'
];

export interface SolverRule {
	kind: 'precedence' | 'weekdays' | 'window' | 'max_person_minutes';
	id: string;
	label: string;
	hard: boolean;
	weight: number;
	[key: string]: unknown;
}

export const TEMPLATES: {
	id: RuleTemplate;
	title: string;
	help: string;
	defaults: RuleParams;
}[] = [
	{
		id: 'act_order',
		title: 'Act order',
		help: 'Finish a kind of work for each act before starting it for the next (block Act 1 before Act 2).',
		defaults: { kind: 'blocking' }
	},
	{
		id: 'kind_order',
		title: 'Work order',
		help: 'One kind of work before another, per scene or across the show (music before choreography).',
		defaults: { before: 'music', after: 'choreography', perScene: true }
	},
	{
		id: 'weekdays',
		title: 'Days of the week',
		help: 'Only schedule a kind of work on certain weekdays (full-cast run-throughs on Saturdays).',
		defaults: { kind: 'run', weekdays: [5] }
	},
	{
		id: 'window',
		title: 'Date window',
		help: 'Only schedule a kind of work between two dates (no choreography before the choreographer arrives).',
		defaults: { kind: 'choreography', notBefore: null, notAfter: null }
	},
	{
		id: 'daily_cap',
		title: 'Daily limit',
		help: 'Never call anyone for more than this much work in one day.',
		defaults: { minutes: 180 }
	}
];

const lower = (k: Kind | undefined) => (k ? KIND_LABEL[k].toLowerCase() : 'work');
const plural = (k: Kind | undefined) => (k === 'run' ? 'run-throughs' : lower(k));

function listDays(days: number[]): string {
	const names = [...days].sort().map((d) => `${WEEKDAY_NAMES[d]}s`);
	if (names.length <= 1) return names.join('');
	return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** A plain-English sentence for a rule, as directors would say it. */
export function describeRule(rule: Pick<RuleRow, 'template' | 'params'>): string {
	const p = rule.params;
	switch (rule.template) {
		case 'act_order':
			return p.kind === 'blocking'
				? 'Block Act 1 before Act 2, and so on'
				: `${KIND_LABEL[p.kind ?? 'work']} for Act 1 before Act 2, and so on`;
		case 'kind_order':
			return `${KIND_LABEL[p.before ?? 'music']} before ${plural(p.after)}${p.perScene ? ' (per scene)' : ''}`;
		case 'weekdays':
			return `${capitalize(plural(p.kind))} only on ${listDays(p.weekdays ?? [])}`;
		case 'window': {
			const from = p.notBefore ? ` from ${fmtDate(p.notBefore)}` : '';
			const to = p.notAfter ? ` until ${fmtDate(p.notAfter)}` : '';
			return `${capitalize(plural(p.kind))}${from}${to}${!from && !to ? ' (no dates set)' : ''}`;
		}
		case 'daily_cap': {
			const m = p.minutes ?? 180;
			const h = m / 60;
			return `Nobody called for more than ${Number.isInteger(h) ? `${h} hour${h === 1 ? '' : 's'}` : `${m} minutes`} a day`;
		}
	}
}

function capitalize(s: string): string {
	return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Expand one stored rule into solver rules. `acts` is the sorted list of acts in the show. */
export function expandRule(rule: RuleRow, acts: number[]): SolverRule[] {
	if (!rule.enabled) return [];
	const p = rule.params;
	const base = { hard: rule.hard, weight: 5 };
	switch (rule.template) {
		case 'act_order': {
			const kind = p.kind ?? 'blocking';
			const out: SolverRule[] = [];
			for (let i = 0; i + 1 < acts.length; i++) {
				const a = acts[i];
				const b = acts[i + 1];
				out.push({
					...base,
					kind: 'precedence',
					id: `${rule.id}:${a}-${b}`,
					label:
						kind === 'blocking'
							? `Block Act ${a} before Act ${b}`
							: `Act ${a} ${lower(kind)} before Act ${b}`,
					before: { attrs: { act: a, kind } },
					after: { attrs: { act: b, kind } }
				});
			}
			return out;
		}
		case 'kind_order':
			return [
				{
					...base,
					kind: 'precedence',
					id: rule.id,
					label: describeRule(rule),
					before: { attrs: { kind: p.before ?? 'music' } },
					after: { attrs: { kind: p.after ?? 'choreography' } },
					same: p.perScene ? ['scene'] : []
				}
			];
		case 'weekdays':
			if (!p.weekdays?.length) return [];
			return [
				{
					...base,
					kind: 'weekdays',
					id: rule.id,
					label: describeRule(rule),
					tasks: { attrs: { kind: p.kind ?? 'run' } },
					weekdays: p.weekdays
				}
			];
		case 'window':
			if (!p.notBefore && !p.notAfter) return [];
			return [
				{
					...base,
					kind: 'window',
					id: rule.id,
					label: describeRule(rule),
					tasks: { attrs: { kind: p.kind ?? 'choreography' } },
					not_before: p.notBefore ?? null,
					not_after: p.notAfter ?? null
				}
			];
		case 'daily_cap':
			return [
				{
					...base,
					kind: 'max_person_minutes',
					id: rule.id,
					label: describeRule(rule),
					minutes: p.minutes ?? 180
				}
			];
	}
}

/** Parse a rule from form fields. Returns an error message for bad input. */
export function ruleFromForm(
	form: FormData
): { template: RuleTemplate; params: RuleParams } | string {
	const template = field(form.get('template')) as RuleTemplate;
	if (!TEMPLATES.some((t) => t.id === template)) return 'Pick a rule type.';
	const kind = (k: FormDataEntryValue | null): Kind | undefined => {
		const v = field(k);
		return ['blocking', 'music', 'choreography', 'work', 'run'].includes(v)
			? (v as Kind)
			: undefined;
	};
	switch (template) {
		case 'act_order':
			return { template, params: { kind: kind(form.get('kind')) ?? 'blocking' } };
		case 'kind_order': {
			const before = kind(form.get('before'));
			const after = kind(form.get('after'));
			if (!before || !after || before === after) return 'Choose two different kinds of work.';
			return { template, params: { before, after, perScene: form.get('perScene') === 'on' } };
		}
		case 'weekdays': {
			const weekdays = form
				.getAll('weekdays')
				.map(Number)
				.filter((d) => d >= 0 && d <= 6);
			if (!weekdays.length) return 'Choose at least one weekday.';
			return { template, params: { kind: kind(form.get('kind')) ?? 'run', weekdays } };
		}
		case 'window': {
			const notBefore = field(form.get('notBefore')) || null;
			const notAfter = field(form.get('notAfter')) || null;
			if (!notBefore && !notAfter) return 'Set a start date, an end date or both.';
			if (notBefore && notAfter && notBefore > notAfter)
				return 'The start date is after the end date.';
			return {
				template,
				params: { kind: kind(form.get('kind')) ?? 'choreography', notBefore, notAfter }
			};
		}
		case 'daily_cap': {
			const minutes = Math.round(Number(form.get('hours')) * 60);
			if (!Number.isFinite(minutes) || minutes < 30 || minutes > 720)
				return 'Daily limit must be between 0.5 and 12 hours.';
			return { template, params: { minutes } };
		}
	}
}
