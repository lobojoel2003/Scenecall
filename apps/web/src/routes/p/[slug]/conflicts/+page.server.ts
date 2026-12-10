import { loadProductionData, requireProduction } from '#lib/server/repo.ts';
import { sceneName } from '#lib/problem.ts';
import type { PageServerLoad } from './$types';

export type CellState = 'free' | 'part' | 'out';

export const load: PageServerLoad = async ({ params }) => {
	const production = await requireProduction(params.slug);
	const data = await loadProductionData(production);
	const key = (p: string, d: string) => `${p}|${d}`;
	const byCell = new Map<string, { state: CellState; text: string[] }>();
	for (const c of data.conflicts) {
		const k = key(c.personId, c.date);
		const cell = byCell.get(k) ?? { state: 'free' as CellState, text: [] };
		const allDay = c.startMinute === null;
		cell.state = allDay || cell.state === 'out' ? 'out' : 'part';
		cell.text.push(
			`${allDay ? 'All day' : `${Math.floor(c.startMinute! / 60)}:${String(c.startMinute! % 60).padStart(2, '0')}–${Math.floor(c.endMinute! / 60)}:${String(c.endMinute! % 60).padStart(2, '0')}`}${c.note ? ` · ${c.note}` : ''}`
		);
		byCell.set(k, cell);
	}
	const people = data.people.map((p) => ({
		id: p.id,
		name: p.name,
		role: p.role,
		token: p.token,
		submitted: Boolean(p.conflictsSubmittedAt),
		cells: data.days.map((d) => byCell.get(key(p.id, d.date)) ?? { state: 'free' as CellState, text: [] })
	}));
	const personOf = new Map(data.characters.map((c) => [c.id, c.personId]));
	const names = new Map(data.people.map((p) => [p.id, p.name]));
	const scenes = data.scenes.map((s) => {
		const cast = [
			...new Set(
				data.sceneCharacters
					.filter((sc) => sc.sceneId === s.id)
					.map((sc) => personOf.get(sc.characterId))
					.filter((p): p is string => !!p)
			)
		];
		return {
			id: s.id,
			label: `${s.act}.${s.number}`,
			title: s.title ?? sceneName(s),
			size: cast.length,
			cells: data.days.map((d) => {
				const out = cast.filter((p) => byCell.get(key(p, d.date))?.state === 'out');
				const part = cast.filter((p) => byCell.get(key(p, d.date))?.state === 'part');
				const state: CellState = out.length ? 'out' : part.length ? 'part' : 'free';
				return {
					state,
					text: [...out.map((p) => `${names.get(p)} out`), ...part.map((p) => `${names.get(p)} part`)]
				};
			})
		};
	});
	const freeCount = data.days.map(
		(_, i) => people.filter((p) => p.role === 'actor' && p.cells[i].state === 'free').length
	);
	return {
		days: data.days.map((d) => ({ date: d.date })),
		people,
		scenes,
		freeCount,
		actors: people.filter((p) => p.role === 'actor').length
	};
};
