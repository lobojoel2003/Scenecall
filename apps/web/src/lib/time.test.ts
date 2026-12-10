import { describe, expect, it } from 'vitest';
import {
	addDays,
	daysBetween,
	fmtDate,
	fmtDuration,
	fmtRange,
	fmtTime,
	fromHHMM,
	isValidTimeZone,
	todayIn,
	toHHMM,
	weekday,
	weekStart,
	zonedToUtc
} from './time';

describe('dates', () => {
	it('does calendar arithmetic without time-zone drift', () => {
		expect(addDays('2027-02-27', 2)).toBe('2027-03-01');
		expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
		expect(daysBetween('2027-01-01', '2027-03-01')).toBe(59);
		expect(weekday('2027-01-11')).toBe(0); // Monday
		expect(weekday('2027-01-16')).toBe(5); // Saturday
		expect(weekStart('2027-01-14')).toBe('2027-01-11');
	});

	it('formats dates and times the way calls read', () => {
		expect(fmtDate('2027-03-04')).toBe('Thu 4 Mar');
		expect(fmtDate('2027-03-04', { long: true, year: true })).toBe('Thursday 4 Mar 2027');
		expect(fmtTime(19 * 60)).toBe('7 pm');
		expect(fmtTime(19 * 60 + 30)).toBe('7:30 pm');
		expect(fmtTime(0)).toBe('12 am');
		expect(fmtRange(600, 960)).toBe('10 am – 4 pm');
		expect(fmtDuration(45)).toBe('45 min');
		expect(fmtDuration(120)).toBe('2 h');
		expect(fmtDuration(150)).toBe('2 h 30 min');
	});

	it('parses and prints HH:MM', () => {
		expect(fromHHMM('19:30')).toBe(1170);
		expect(fromHHMM('7:05')).toBe(425);
		expect(fromHHMM('24:00')).toBe(1440);
		expect(fromHHMM('24:30')).toBeNull();
		expect(fromHHMM('nope')).toBeNull();
		expect(toHHMM(425)).toBe('07:05');
	});
});

describe('time zones', () => {
	it('converts local wall-clock time to UTC across DST', () => {
		// New York: EST (UTC-5) in January, EDT (UTC-4) in July.
		expect(zonedToUtc('2027-01-12', 19 * 60, 'America/New_York').toISOString()).toBe(
			'2027-01-13T00:00:00.000Z'
		);
		expect(zonedToUtc('2027-07-12', 19 * 60, 'America/New_York').toISOString()).toBe(
			'2027-07-12T23:00:00.000Z'
		);
		expect(zonedToUtc('2027-01-12', 19 * 60, 'Asia/Kolkata').toISOString()).toBe(
			'2027-01-12T13:30:00.000Z'
		);
	});

	it('knows today in a given zone', () => {
		const instant = new Date('2027-01-12T03:00:00Z');
		expect(todayIn('America/Los_Angeles', instant)).toBe('2027-01-11');
		expect(todayIn('Europe/London', instant)).toBe('2027-01-12');
	});

	it('validates zone names', () => {
		expect(isValidTimeZone('Europe/Paris')).toBe(true);
		expect(isValidTimeZone('Mars/Olympus')).toBe(false);
	});
});
