import { fail } from '@sveltejs/kit';
import { str } from '#lib/server/http.ts';
import {
	addRule,
	deleteRule,
	loadProductionData,
	requireProduction,
	updateRuleFlags
} from '#lib/server/repo.ts';
import { describeRule, expandRule, ruleFromForm } from '#lib/rules.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const production = await requireProduction(params.slug);
	const data = await loadProductionData(production);
	const acts = [...new Set(data.scenes.map((s) => s.act))].sort((a, b) => a - b);
	return {
		rules: data.rules.map((r) => ({
			...r,
			text: describeRule(r),
			expanded: expandRule({ ...r, enabled: true }, acts).map((x) => x.label)
		}))
	};
};

export const actions: Actions = {
	add: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const rule = ruleFromForm(form);
		if (typeof rule === 'string') return fail(400, { error: rule });
		await addRule(production.id, { ...rule, hard: form.get('strength') !== 'soft' });
		return { saved: `Added “${describeRule(rule)}”.` };
	},
	toggle: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const field = str(form, 'field');
		const value = str(form, 'value') === 'true';
		await updateRuleFlags(
			production.id,
			str(form, 'id'),
			field === 'hard' ? { hard: value } : { enabled: value }
		);
	},
	delete: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		await deleteRule(production.id, str(await request.formData(), 'id'));
	}
};
