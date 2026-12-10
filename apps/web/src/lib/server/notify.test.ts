import { describe, expect, it } from 'vitest';
import { composeCall } from './notify';

const production = { name: 'Midsummer', venue: 'Riverside Playhouse' };
const person = { name: 'Maya Chen', token: 'tok123' };
const call = {
	personId: 'maya',
	date: '2027-03-04',
	call: 1140,
	release: 1290,
	idle: 0,
	items: [
		{ taskId: 'a', label: 'Act 2, Scene 3 · Blocking', kind: 'blocking', start: 1140, end: 1230 },
		{ taskId: 'b', label: 'Act 2, Scene 3 · Music', kind: 'music', start: 1230, end: 1290 }
	]
};

describe('composeCall', () => {
	it('writes a friendly call with links', () => {
		const m = composeCall(production, person, '2027-03-04', call, 'https://sc.example', false);
		expect(m.subject).toBe('Call Thu 4 Mar 7 pm · Midsummer');
		expect(m.text).toContain('Hi Maya,');
		expect(m.text).toContain(
			'You are called for Midsummer on Thursday 4 Mar at Riverside Playhouse.'
		);
		expect(m.text).toContain('Call 7 pm, release 9:30 pm.');
		expect(m.text).toContain('8:30 pm  Act 2, Scene 3 · Music');
		expect(m.text).toContain('https://sc.example/ical/tok123.ics');
		expect(m.text).not.toContain('replaces');
		expect(m.sms.length).toBeLessThanOrEqual(300);
	});

	it('says when a call replaces an earlier one, or is cancelled', () => {
		expect(composeCall(production, person, '2027-03-04', call, 'x', true).subject).toMatch(
			/^Updated call/
		);
		const off = composeCall(production, person, '2027-03-04', undefined, 'x', true);
		expect(off.subject).toBe('Not called Thu 4 Mar · Midsummer');
		expect(off.text).toContain('no longer called');
	});
});
