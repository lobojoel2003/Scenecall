<script lang="ts">
	import { enhance } from '$app/forms';
	import logo from '#lib/assets/logo.svg';
	import { fmtDate, fmtRange, fmtTime, toHHMM, weekStart } from '#lib/time.ts';
	import { groupBy } from '#lib/util.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	type Status = 'free' | 'part' | 'out';
	let avail = $state<Record<string, { status: Status; from: string; to: string; note: string }>>(
		{}
	);
	let dirty = $state(false);
	let saving = $state(false);
	$effect.pre(() => {
		const next: typeof avail = {};
		for (const d of data.days)
			next[d.date] = {
				status: d.status as Status,
				from: toHHMM(d.from),
				to: toHHMM(d.to),
				note: d.note
			};
		avail = next;
		dirty = false;
	});
	const upcoming = $derived(data.days.filter((d) => d.date >= data.today));
	const weeks = $derived(groupBy(upcoming, (d) => weekStart(d.date)));
	const outCount = $derived(Object.values(avail).filter((s) => s.status !== 'free').length);
	const first = $derived(data.person.name.split(' ')[0]);
	function set(date: string, status: Status) {
		avail[date].status = status;
		dirty = true;
	}
</script>

<svelte:head><title>Conflicts · {data.production.name}</title></svelte:head>

<div class="actor">
	<header>
		<img src={logo} alt="" width="36" height="36" />
		<div>
			<p class="prod">{data.production.name}</p>
			<h1>Hi {first}</h1>
		</div>
	</header>

	{#if form?.saved}
		<div class="alert alert-ok" role="status">
			<p>
				Saved {form.count}
				{form.count === 1 ? 'conflict' : 'conflicts'}. Thank you!
				{#if form.broken}Your stage manager has been told that {form.broken} of your calls need to change.{/if}
			</p>
		</div>
	{/if}
	{#if form?.error}<div class="alert alert-bad"><p>{form.error}</p></div>{/if}

	{#if data.calls.length}
		<section class="card">
			<h2>Your next calls</h2>
			<ul class="calls">
				{#each data.calls.slice(0, 5) as c (c.date)}
					<li>
						<div class="when">
							<b>{fmtDate(c.date)}</b><span>{fmtRange(c.call, c.release)}</span>
						</div>
						<div class="what">
							{#each c.items as i (i.taskId)}<div>
									<span class="kind kind-{i.kind}"></span>
									{fmtTime(i.start)}
									{i.label}
								</div>{/each}
						</div>
					</li>
				{/each}
			</ul>
			<div class="row">
				<a class="btn btn-small" href={data.feed}>Subscribe in your calendar</a>
				<a class="btn btn-small btn-quiet" href={data.download}>Download .ics</a>
			</div>
		</section>
	{/if}

	<form
		method="post"
		use:enhance={() => {
			saving = true;
			return async ({ update }) => {
				await update({ reset: false });
				saving = false;
			};
		}}
	>
		<section class="card">
			<h2>When can’t you make it?</h2>
			<p class="muted">
				Tap the days you can’t come, or can only come for part of. Everything else counts as free.
				{#if data.production.venue}Rehearsals are at {data.production.venue}.{/if}
			</p>
			{#each weeks as [week, days] (week)}
				<h3 class="week">Week of {fmtDate(week)}</h3>
				{#each days as d (d.date)}
					{@const s = avail[d.date]}
					{#if s}
						<div class="day status-{s.status}">
							<div class="day-top">
								<div class="date">
									<b>{fmtDate(d.date)}</b>
									<span>{fmtRange(d.start, d.end)}</span>
								</div>
								<div class="seg" role="radiogroup" aria-label="Availability on {fmtDate(d.date)}">
									{#each [['free', 'Free'], ['part', 'Part'], ['out', 'Can’t']] as [value, label] (value)}
										<button
											type="button"
											role="radio"
											aria-checked={s.status === value}
											class:on={s.status === value}
											class="opt-{value}"
											onclick={() => set(d.date, value as Status)}
										>
											{label}
										</button>
									{/each}
								</div>
							</div>
							<input type="hidden" name="status_{d.date}" value={s.status} />
							{#if s.status === 'part'}
								<div class="part">
									<label>
										Can’t come from <input
											type="time"
											name="from_{d.date}"
											bind:value={s.from}
											oninput={() => (dirty = true)}
										/>
									</label>
									<label>
										until <input
											type="time"
											name="to_{d.date}"
											bind:value={s.to}
											oninput={() => (dirty = true)}
										/>
									</label>
								</div>
							{/if}
							{#if s.status !== 'free'}
								<input
									class="note"
									name="note_{d.date}"
									bind:value={s.note}
									placeholder="Reason (optional, only the stage manager sees it)"
									oninput={() => (dirty = true)}
								/>
							{/if}
						</div>
					{/if}
				{/each}
			{:else}
				<p class="muted">There are no upcoming rehearsal days.</p>
			{/each}
		</section>

		{#if upcoming.length}
			<div class="savebar">
				<span>
					{outCount}
					{outCount === 1 ? 'day' : 'days'} marked{dirty ? ' · not saved yet' : ''}
				</span>
				<button class="btn-primary" disabled={saving}>
					{saving ? 'Saving…' : data.person.submitted ? 'Save changes' : 'Send my conflicts'}
				</button>
			</div>
		{/if}
	</form>
	<p class="foot muted">Scenecall · this link is just for you; please don’t share it.</p>
</div>

<style>
	.actor {
		max-width: 560px;
		margin: 0 auto;
		padding: 16px 14px 110px;
	}
	header {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 8px 0 16px;
	}
	header h1 {
		margin: 0;
		font-size: 1.7rem;
	}
	.prod {
		margin: 0;
		font-size: 13px;
		color: var(--muted);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}
	.card {
		margin-bottom: 14px !important;
		margin-top: 0 !important;
	}
	h2 {
		font-size: 1.2rem;
	}
	.calls {
		list-style: none;
		padding: 0;
		margin: 0 0 12px;
		display: grid;
		gap: 10px;
	}
	.calls li {
		display: grid;
		grid-template-columns: 110px 1fr;
		gap: 10px;
		font-size: 14px;
	}
	.when span {
		display: block;
		font-size: 12px;
		color: var(--muted);
	}
	.what {
		font-size: 13px;
	}
	.week {
		font-size: 0.85rem;
		font-family: var(--font);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--muted);
		margin: 18px 0 8px;
	}
	.day {
		border: 1px solid var(--line);
		border-radius: 12px;
		padding: 10px 12px;
		margin-bottom: 8px;
		background: #fff;
		transition: background 0.15s;
	}
	.day.status-out {
		background: var(--bad-soft);
		border-color: #f3c3bd;
	}
	.day.status-part {
		background: var(--warn-soft);
		border-color: #f0d6a6;
	}
	.day-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}
	.date span {
		display: block;
		font-size: 12px;
		color: var(--muted);
	}
	.seg {
		display: inline-flex;
		background: var(--surface-2);
		border-radius: 99px;
		padding: 3px;
		flex: none;
	}
	.seg button {
		border: 0;
		background: transparent;
		padding: 9px 13px;
		font-size: 13px;
		min-width: 54px;
	}
	.seg button.on {
		background: #fff;
		box-shadow: 0 1px 3px rgb(0 0 0 / 12%);
	}
	.seg button.on.opt-out {
		background: var(--bad);
		color: #fff;
	}
	.seg button.on.opt-part {
		background: var(--warn);
		color: #fff;
	}
	.part {
		display: flex;
		gap: 10px;
		margin-top: 10px;
		flex-wrap: wrap;
	}
	.part label {
		font-weight: 500;
		font-size: 12px;
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0;
	}
	.part input {
		width: auto;
		padding: 6px 8px;
	}
	.note {
		margin-top: 8px;
		font-size: 13px !important;
	}
	.savebar {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px max(16px, calc((100vw - 560px) / 2 + 14px));
		background: rgb(255 253 249 / 95%);
		backdrop-filter: blur(8px);
		border-top: 1px solid var(--line);
		font-size: 13px;
		color: var(--muted);
		z-index: 10;
	}
	.foot {
		text-align: center;
		font-size: 12px;
	}
</style>
