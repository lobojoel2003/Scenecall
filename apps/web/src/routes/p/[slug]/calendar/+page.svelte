<script lang="ts">
	import { enhance } from '$app/forms';
	import { addDays, fmtDate, fmtDuration, toHHMM, weekStart } from '#lib/time.ts';
	import { WEEKDAY_NAMES } from '#lib/rules.ts';
	import { groupBy } from '#lib/util.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const defaults = [
		{ on: true, start: '19:00', end: '22:00', spaces: 1 },
		{ on: true, start: '19:00', end: '22:00', spaces: 1 },
		{ on: false, start: '19:00', end: '22:00', spaces: 1 },
		{ on: true, start: '19:00', end: '22:00', spaces: 1 },
		{ on: false, start: '19:00', end: '22:00', spaces: 1 },
		{ on: true, start: '10:00', end: '16:00', spaces: 2 },
		{ on: false, start: '13:00', end: '17:00', spaces: 1 }
	];
	const weeks = $derived(groupBy(data.days, (d) => weekStart(d.date)));
	const total = $derived(data.days.reduce((s, d) => s + (d.endMinute - d.startMinute), 0));
</script>

<div class="page-head">
	<div>
		<h2>Rehearsal calendar</h2>
		<p>
			When the room is available. {data.days.length} days, {fmtDuration(total)} of rehearsal time.
		</p>
	</div>
</div>

{#if form && 'saved' in form}<div class="alert alert-ok"><p>{form.saved}</p></div>{/if}
{#if form && 'error' in form}<div class="alert alert-bad"><p>{form.error}</p></div>{/if}

<div class="layout">
	<section>
		{#if data.days.length === 0}
			<div class="card empty">
				<h3>No rehearsal days yet</h3>
				<p>Use the weekly pattern on the right to fill the calendar in one go.</p>
			</div>
		{/if}
		{#each weeks as [week, days] (week)}
			<div class="week">
				<h3>Week of {fmtDate(week)} <span class="muted">– {fmtDate(addDays(week, 6))}</span></h3>
				<div class="days">
					{#each days as d (d.id)}
						<form
							method="post"
							action="?/update"
							class="day card"
							class:past={d.date < data.today}
							use:enhance={() =>
								async ({ update }) =>
									update({ reset: false })}
						>
							<input type="hidden" name="id" value={d.id} />
							<div class="spread">
								<strong>{fmtDate(d.date)}</strong>
								{#if d.conflicts}<span
										class="badge badge-warn"
										title="Conflicts entered for this day"
									>
										{d.conflicts} conflicts
									</span>{/if}
							</div>
							<div class="times">
								<input type="time" name="start" value={toHHMM(d.startMinute)} aria-label="Start" />
								<span>–</span>
								<input type="time" name="end" value={toHHMM(d.endMinute)} aria-label="End" />
							</div>
							<div class="row small">
								<label class="check">
									Rooms <input type="number" name="spaces" min="1" max="20" value={d.spaces} />
								</label>
								<input name="note" value={d.note ?? ''} placeholder="Note" aria-label="Note" />
							</div>
							<div class="row">
								<button class="btn-small">Save</button>
								<button class="btn-small btn-quiet" formaction="?/delete">Remove</button>
							</div>
						</form>
					{/each}
				</div>
			</div>
		{/each}
	</section>

	<aside class="stack">
		<form method="post" action="?/generate" class="card" use:enhance>
			<h3>Weekly pattern</h3>
			<div class="fields">
				<div>
					<label for="from">From</label><input
						id="from"
						type="date"
						name="from"
						value={data.today}
						required
					/>
				</div>
				<div>
					<label for="to">To</label><input
						id="to"
						type="date"
						name="to"
						value={addDays(data.today, 62)}
						required
					/>
				</div>
			</div>
			<table class="pattern">
				<tbody>
					{#each defaults as d, wd (wd)}
						<tr>
							<td>
								<label class="check">
									<input type="checkbox" name="on{wd}" checked={d.on} />
									{WEEKDAY_NAMES[wd].slice(0, 3)}
								</label>
							</td>
							<td>
								<input
									type="time"
									name="start{wd}"
									value={d.start}
									aria-label="{WEEKDAY_NAMES[wd]} start"
								/>
							</td>
							<td>
								<input
									type="time"
									name="end{wd}"
									value={d.end}
									aria-label="{WEEKDAY_NAMES[wd]} end"
								/>
							</td>
							<td>
								<input
									type="number"
									name="spaces{wd}"
									min="1"
									max="20"
									value={d.spaces}
									aria-label="{WEEKDAY_NAMES[wd]} rooms"
									title="Rooms"
								/>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="muted small">
				Last column: rooms in use at once (for music and choreography in parallel).
			</p>
			<button class="btn-primary">Add these days</button>
		</form>
		<form method="post" action="?/add" class="card" use:enhance>
			<h3>One extra day</h3>
			<div class="fields">
				<div>
					<label for="one-date">Date</label><input id="one-date" type="date" name="date" required />
				</div>
				<div>
					<label for="one-start">Start</label><input
						id="one-start"
						type="time"
						name="start"
						value="19:00"
					/>
				</div>
				<div>
					<label for="one-end">End</label><input
						id="one-end"
						type="time"
						name="end"
						value="22:00"
					/>
				</div>
			</div>
			<input name="note" placeholder="Note (e.g. tech rehearsal)" style="margin:12px 0" />
			<button>Add day</button>
		</form>
	</aside>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 380px;
		gap: 20px;
		align-items: start;
	}
	@media (max-width: 980px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.week {
		margin-bottom: 18px;
	}
	.week h3 {
		font-size: 0.95rem;
		margin-bottom: 8px;
	}
	.days {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		gap: 10px;
	}
	.day {
		padding: 12px;
		display: grid;
		gap: 8px;
		margin: 0 !important;
	}
	.day.past {
		opacity: 0.6;
	}
	.times {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.times input {
		padding: 6px 8px;
	}
	.small {
		font-size: 12px;
	}
	.small input {
		padding: 5px 7px;
		font-size: 12px;
	}
	.small input[type='number'] {
		width: 52px;
	}
	.pattern {
		margin: 12px 0 6px;
	}
	.pattern td {
		padding: 3px 4px;
		border: 0;
	}
	.pattern input[type='time'] {
		padding: 6px;
	}
	.pattern input[type='number'] {
		width: 58px;
		padding: 6px;
	}
</style>
