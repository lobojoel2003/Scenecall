import { describe, expect, it } from 'vitest';
import { formatBreakdown, parseBreakdown, parseWorkCell, romanToInt } from './breakdown';

describe('parseBreakdown: line format', () => {
	it('reads scene numbers, titles and characters', () => {
		const r = parseBreakdown(`1.1 The Court of Theseus: Theseus, Hippolyta, Egeus
1.2 Quince's house: Quince, Bottom (as Pyramus), Flute`);
		expect(r.format).toBe('lines');
		expect(r.errors).toEqual([]);
		expect(r.scenes).toEqual([
			{
				act: 1,
				number: 1,
				title: 'The Court of Theseus',
				characters: ['Theseus', 'Hippolyta', 'Egeus']
			},
			{ act: 1, number: 2, title: "Quince's house", characters: ['Quince', 'Bottom', 'Flute'] }
		]);
		expect(r.characters).toEqual(['Theseus', 'Hippolyta', 'Egeus', 'Quince', 'Bottom', 'Flute']);
	});

	it('understands "Act 2, Scene 1", roman numerals and act headers', () => {
		const r = parseBreakdown(`Act 2, Scene 1 – The wood: Puck; Oberon & Titania
III.ii: Hermia / Lysander
Act Four
Scene 2 Bottom returns: Bottom, Quince`);
		expect(r.scenes.map((s) => [s.act, s.number, s.title])).toEqual([
			[2, 1, 'The wood'],
			[3, 2, null],
			[4, 2, 'Bottom returns']
		]);
		expect(r.scenes[0].characters).toEqual(['Puck', 'Oberon', 'Titania']);
	});

	it('merges repeated scenes and canonicalises character case', () => {
		const r = parseBreakdown('1.1: Puck, oberon\n1.1 Wood: Oberon, Titania');
		expect(r.scenes).toHaveLength(1);
		expect(r.scenes[0]).toMatchObject({ title: 'Wood', characters: ['Puck', 'oberon', 'Titania'] });
		expect(r.characters).toEqual(['Puck', 'oberon', 'Titania']);
	});

	it('reports lines it cannot read without losing the rest', () => {
		const r = parseBreakdown('Opening number\n1.1 Court Theseus Hippolyta\n1.2: Bottom');
		expect(r.scenes).toHaveLength(1);
		expect(r.errors.map((e) => e.line)).toEqual([1, 2]);
		expect(r.errors[1].message).toMatch(/Missing “:”/);
	});

	it('returns empty for blank input', () => {
		expect(parseBreakdown('  \n ').format).toBe('empty');
	});
});

describe('parseBreakdown: spreadsheet grid', () => {
	it('reads ticks from a tab-separated grid', () => {
		const grid = [
			'Scene\tPuck\tOberon\tTitania',
			'2.1 Wood\tx\tx\t',
			'2.2\t\t✓\tyes',
			'bad\tx\t\t'
		].join('\n');
		const r = parseBreakdown(grid);
		expect(r.format).toBe('grid');
		expect(r.scenes).toEqual([
			{ act: 2, number: 1, title: 'Wood', characters: ['Puck', 'Oberon'] },
			{ act: 2, number: 2, title: null, characters: ['Oberon', 'Titania'] }
		]);
		expect(r.errors).toHaveLength(1);
	});
});

describe('helpers', () => {
	it('converts roman numerals', () => {
		expect([romanToInt('I'), romanToInt('iv'), romanToInt('IX'), romanToInt('xii')]).toEqual([
			1, 4, 9, 12
		]);
		expect(romanToInt('abc')).toBeNull();
	});

	it('round-trips the line format', () => {
		const text = '1.1 Court: Theseus, Hippolyta\n2.1: Puck';
		expect(formatBreakdown(parseBreakdown(text).scenes)).toBe(text);
	});

	it('parses work-plan cells', () => {
		expect(parseWorkCell('60')).toEqual({ minutes: 60, sessions: 1 });
		expect(parseWorkCell('45x2')).toEqual({ minutes: 45, sessions: 2 });
		expect(parseWorkCell('45 × 3')).toEqual({ minutes: 45, sessions: 3 });
		expect(parseWorkCell('')).toEqual({ minutes: 0, sessions: 1 });
		expect(parseWorkCell('lots')).toBeNull();
		expect(parseWorkCell('2')).toBeNull();
	});
});
