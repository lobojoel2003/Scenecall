import { describe, expect, it } from 'vitest';
import { personEvents, productionEvents, renderCalendar } from './ical';

const production = {
	name: 'A Midsummer Night’s Dream',
	venue: 'Hall, Room B',
	timezone: 'America/New_York'
};

describe('iCal feeds', () => {
	it('renders a valid calendar with UTC times and escaped text', () => {
		const events = personEvents(production, [
			{
				personId: 'ana',
				date: '2027-01-12',
				call: 1140,
				release: 1260,
				idle: 0,
				items: [
					{
						taskId: 'a',
						label: 'Act 1, Scene 1 · Blocking',
						kind: 'blocking',
						start: 1140,
						end: 1200
					},
					{ taskId: 'b', label: 'Act 1; Scene 2', kind: 'work', start: 1200, end: 1260 }
				]
			}
		]);
		const ics = renderCalendar('My calls', events, new Date('2027-01-01T00:00:00Z'));
		expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
		expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
		expect(ics).toContain('UID:call-ana-2027-01-12@scenecall');
		expect(ics).toContain('DTSTART:20270113T000000Z');
		expect(ics).toContain('DTEND:20270113T020000Z');
		expect(ics).toContain('LOCATION:Hall\\, Room B');
		expect(ics).toContain('7 pm Act 1\\, Scene 1 · Blocking\\n8 pm Act 1\\; Scene 2');
		for (const line of ics.split('\r\n'))
			expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
	});

	it('lists every placement in the production feed', () => {
		const events = productionEvents(
			production,
			[
				{
					taskId: 't',
					date: '2027-07-01',
					startMinute: 600,
					endMinute: 660,
					space: 0,
					people: ['ana', 'ben']
				}
			],
			{ t: { label: 'Full run', kind: 'run', people: ['ana', 'ben'] } },
			new Map([
				['ana', 'Ana'],
				['ben', 'Ben']
			])
		);
		expect(events[0]).toMatchObject({ summary: 'Full run', description: 'Called: Ana, Ben' });
		expect(events[0].start.toISOString()).toBe('2027-07-01T14:00:00.000Z');
	});
});
