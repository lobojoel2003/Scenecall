<script lang="ts">
	import { enhance } from '$app/forms';
	import CoverageRing from '#lib/components/CoverageRing.svelte';
	import ExplanationList from '#lib/components/ExplanationList.svelte';
	import { addDays, fmtDate, fmtDuration, fmtRange, fmtTime, weekStart } from '#lib/time.ts';
	import type { Change } from '#lib/types.ts';
	import { groupBy } from '#lib/util.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let solving = $state(false);
	const s = $derived(data.current);
	const base = $derived(`/p/${data.production.slug}`);
	const changeOf = $derived(new Map<string, Change>((s?.changes ?? []).map((c) => [c.task, c])));
	const locked = $derived(new Set(data.locks));
	const windowOf = $derived(new Map(data.days.map((d) => [d.date, d])));

	const weeks = $derived.by(() => {
		if (!s) return [];
		const byDate = Object.fromEntries(groupBy(s.placements, (p) => p.date));
		const days = data.days
			.filter((d) => d.date >= data.today || byDate[d.date])
			.map((d) => ({ date: d.date, items: byDate[d.date] ?? [] }));
		return groupBy(days, (d) => weekStart(d.date));
	});
	const dropped = $derived((s?.changes ?? []).filter((c) => c.kind === 'dropped'));
	const severityCount = $derived({
		critical: s?.explanations.filter((e) => e.severity === 'critical').length ?? 0,
		warning: s?.explanations.filter((e) => e.severity === 'warning').length ?? 0
	});
	function changeText(c: Change | undefined): string | null {
		if (!c) return null;
		if (c.kind === 'added') return 'New';
		if (c.kind === 'dropped' || !c.before) return null;
		return c.kind === 'moved'
			? `Moved from ${fmtDate(c.before.date)}`
			: `Was ${fmtTime(c.before.start)}`;
	}
</script>

<div class="page-head">
	<div>
		<h2>
			Schedule
			{#if s}
				<span class="badge {data.isDraft ? 'badge-accent' : 'badge-ok'}">
					{data.isDraft ? `Draft v${s.version}` : `Published v${s.version}`}{s.isRepair
						? ' · repair'
						: ''}
				</span>
			{/if}
		</h2>
		<p>
			{#if data.hasPublished}
				Solving again repairs the published schedule: what has already happened stays put and as few
				calls as possible move.
			{:else}
				Scenecall rehearses as many items as possible with their full cast, follows your rules, then
				keeps people from waiting around.
			{/if}
		</p>
	</div>
	<div class="row">
		<form
			method="post"
			action="?/solve"
			use:enhance={() => {
				solving = true;
				return async ({ update }) => {
					await update();
					solving = false;
				};
			}}
		>
			<button class={data.production.needsRepair || !s ? 'btn-primary' : ''} disabled={solving}>
				{#if solving}<span class="spinner"></span> Solving…{:else if data.hasPublished}Repair
					schedule{:else}Solve schedule{/if}
			</button>
		</form>
		{#if data.isDraft}
			<form method="post" action="?/discard" use:enhance>
				<button class="btn-quiet">Discard draft</button>
			</form>
			<form method="post" action="?/publish" use:enhance>
				<button class="btn-gold">Publish v{s?.version}</button>
			</form>
		{/if}
	</div>
</div>

{#if form && 'error' in form}<div class="alert alert-bad"><p>{form.error}</p></div>{/if}
{#if form && 'solved' in form}
	<div class="alert alert-ok">
		<div>
			<p>{form.solved} Review the trade-offs, then publish.</p>
			{#each form.warnings ?? [] as w (w)}<p class="small">⚠ {w}</p>{/each}
		</div>
	</div>
{/if}
{#if form && 'published' in form}
	<div class="alert alert-ok">
		<div style="flex:1">
			<p>
				<strong>Published.</strong>
				{form.changedPeople
					? `${form.changedPeople} people have changed calls from today on.`
					: 'No one’s calls changed.'}
				{#if form.tomorrowChanged}{form.tomorrowChanged} of them are called differently tomorrow.{/if}
			</p>
		</div>
		{#if form.tomorrowChanged}
			<form method="post" action="?/sendTomorrow" use:enhance>
				<button class="btn-primary btn-small">
					Send tomorrow’s call to the {form.tomorrowChanged} affected
				</button>
			</form>
		{/if}
	</div>
{/if}
{#if form && 'sent' in form}
	<div class="alert alert-info">
		<p>
			Sent {form.sent}
			{form.sent === 1 ? 'message' : 'messages'} for {fmtDate(form.sentDate ?? data.tomorrow)}.
			<a href="{base}/calls?date={form.sentDate}">See the call sheet →</a>
		</p>
	</div>
{/if}
{#if data.production.needsRepair && !data.isDraft}
	<div class="alert alert-warn">
		<p>
			<strong>Out of date:</strong>
			{data.production.repairReason} Repair to fix it with the fewest moves.
		</p>
	</div>
{/if}

{#if !s}
	<div class="card empty">
		<h3>No schedule yet</h3>
		<p>Make sure scenes, cast and calendar are in, then solve. It takes a few seconds.</p>
	</div>
{:else}
	<div class="layout">
		<div>
			<section class="card summary">
				<CoverageRing value={s.stats.coverage} />
				<div class="facts">
					<div class="stat">
						<span class="value">
							{s.stats.tasks_scheduled}<small class="muted">/{s.stats.tasks_total}</small>
						</span><span class="label">items, full cast</span>
					</div>
					<div class="stat">
						<span class="value">{fmtDuration(s.stats.minutes_scheduled)}</span><span class="label">
							rehearsal
						</span>
					</div>
					<div class="stat">
						<span class="value">{fmtDuration(s.stats.idle_minutes)}</span><span class="label">
							waiting, whole cast
						</span>
					</div>
					{#if s.isRepair}
						<div class="stat">
							<span class="value">{s.stats.moves}</span><span class="label">moves</span>
						</div>
					{:else}
						<div class="stat">
							<span class="value">{s.stats.soft_violations}</span><span class="label">
								rules bent
							</span>
						</div>
					{/if}
				</div>
				<div class="meta muted">
					{#if s.solverStatus === 'optimal'}
						Proven optimal
					{:else if s.stats.coverage_optimal}
						Most full-cast rehearsals possible{s.stats.gap != null
							? ` · tidy-up within ${Math.ceil(s.stats.gap * 100)}%`
							: ''}
					{:else}
						Best found
					{/if}
					· {s.stats.wall_time.toFixed(1)} s
				</div>
			</section>

			{#if data.isDraft && data.hasPublished}
				<div class="alert alert-info diff">
					<p>
						<strong>Compared with the published schedule:</strong>
						{s.changes.length ? `${s.changes.length} items change` : 'nothing moves'}{data.affected
							.people.length
							? `, affecting ${data.affected.people.length} people (${data.affected.people.slice(0, 6).join(', ')}${data.affected.people.length > 6 ? '…' : ''})`
							: ''}.
						{#if data.affected.tomorrow}{data.affected.tomorrow} calls change for tomorrow.{/if}
					</p>
				</div>
			{/if}

			{#each weeks as [week, days] (week)}
				<section class="week">
					<h3>Week of {fmtDate(week)} <span class="muted">– {fmtDate(addDays(week, 6))}</span></h3>
					<div class="days">
						{#each days as d (d.date)}
							{@const win = windowOf.get(d.date)}
							<div
								class="day card"
								class:past={d.date < data.today}
								class:tomorrow={d.date === data.tomorrow}
							>
								<div class="day-head">
									<strong>{fmtDate(d.date)}</strong>
									{#if win}<span class="muted">
											{fmtRange(win.startMinute, win.endMinute)}
										</span>{/if}
								</div>
								{#if d.date === data.tomorrow}<span class="badge badge-gold">Tomorrow</span>{/if}
								{#each d.items as p (p.taskId)}
									{@const info = s.labels[p.taskId]}
									{@const ch = changeText(changeOf.get(p.taskId))}
									<div class="item kind-border-{info?.kind ?? 'work'}" class:changed={ch}>
										<div class="item-top">
											<span class="mono">{fmtRange(p.startMinute, p.endMinute)}</span>
											{#if (win?.spaces ?? 1) > 1}<span class="room">Room {p.space + 1}</span>{/if}
											<form method="post" action="?/lock" use:enhance class="lock">
												<input type="hidden" name="task" value={p.taskId} />
												<input type="hidden" name="date" value={p.date} />
												<input type="hidden" name="start" value={p.startMinute} />
												{#if locked.has(p.taskId)}<input
														type="hidden"
														name="unlock"
														value="1"
													/>{/if}
												<button
													class="btn-quiet"
													title={locked.has(p.taskId)
														? 'Locked: solving keeps this slot. Click to unlock.'
														: 'Lock this slot'}
													aria-label="Lock"
												>
													{locked.has(p.taskId) ? '🔒' : '🔓'}
												</button>
											</form>
										</div>
										<div class="label">{info?.label ?? p.taskId}</div>
										<div class="muted small">
											{p.people.length} called{#if ch}
												· <span class="chg">{ch}</span>{/if}
										</div>
									</div>
								{:else}
									<p class="muted small free">Nothing scheduled</p>
								{/each}
							</div>
						{/each}
					</div>
				</section>
			{/each}
		</div>

		<aside class="side">
			<section class="card">
				<div class="card-head">
					<h3>Trade-offs</h3>
					<span class="row">
						{#if severityCount.critical}<span class="badge badge-bad">
								{severityCount.critical} missing
							</span>{/if}
						{#if severityCount.warning}<span class="badge badge-warn">
								{severityCount.warning}
							</span>{/if}
					</span>
				</div>
				<ExplanationList items={s.explanations} />
			</section>
			{#if s.unscheduled.length}
				<section class="card">
					<h3>Not scheduled</h3>
					<ul class="plain">
						{#each s.unscheduled as t (t)}
							<li>
								<span class="kind kind-{s.labels[t]?.kind ?? 'work'}"></span>
								{s.labels[t]?.label ?? t}
							</li>
						{/each}
					</ul>
					{#if dropped.length}<p class="muted small">
							{dropped.length} of these were in the published schedule.
						</p>{/if}
				</section>
			{/if}
			<section class="card">
				<h3>Versions</h3>
				<ul class="plain versions">
					{#each data.versions as v (v.id)}
						<li>
							<span>v{v.version}{v.isRepair ? ' · repair' : ''}</span>
							<span
								class="badge {v.status === 'published'
									? 'badge-ok'
									: v.status === 'draft'
										? 'badge-accent'
										: ''}"
							>
								{v.status}
							</span>
							<span class="muted">{Math.round(v.coverage * 100)}%</span>
						</li>
					{/each}
				</ul>
				{#if data.isDraft && data.hasPublished}
					<a class="small" href="?view=published">View the published version</a>
				{:else if data.hasDraft}
					<a class="small" href="?">Back to the draft</a>
				{/if}
			</section>
		</aside>
	</div>
{/if}

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 360px;
		gap: 20px;
		align-items: start;
	}
	@media (max-width: 1080px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.side {
		display: grid;
		gap: 16px;
	}
	.side .card {
		margin: 0 !important;
	}
	.summary {
		display: flex;
		align-items: center;
		gap: 24px;
		flex-wrap: wrap;
		margin-bottom: 16px;
	}
	.facts {
		display: flex;
		gap: 28px;
		flex-wrap: wrap;
		flex: 1;
	}
	.facts .value {
		font-size: 1.5rem;
	}
	.meta {
		font-size: 12px;
	}
	.diff {
		margin-bottom: 16px;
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
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
		gap: 10px;
	}
	.day {
		padding: 12px;
		margin: 0 !important;
		display: grid;
		gap: 8px;
		align-content: start;
	}
	.day.past {
		opacity: 0.55;
	}
	.day.tomorrow {
		border-color: var(--gold);
		box-shadow:
			0 0 0 2px var(--gold-soft),
			var(--shadow);
	}
	.badge-gold {
		background: var(--gold-soft);
		color: #7a5310;
		justify-self: start;
	}
	.day-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 6px;
		font-size: 13px;
	}
	.item {
		border-left: 4px solid var(--k-work);
		background: var(--surface-2);
		border-radius: 6px;
		padding: 6px 8px;
		font-size: 13px;
	}
	.item.changed {
		background: #fff4d6;
		outline: 1px dashed var(--gold);
	}
	.kind-border-blocking {
		border-left-color: var(--k-blocking);
	}
	.kind-border-music {
		border-left-color: var(--k-music);
	}
	.kind-border-choreography {
		border-left-color: var(--k-choreography);
	}
	.kind-border-work {
		border-left-color: var(--k-work);
	}
	.kind-border-run {
		border-left-color: var(--k-run);
		background: var(--gold-soft);
	}
	.item-top {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		color: var(--ink-2);
	}
	.room {
		font-size: 11px;
		background: var(--surface);
		padding: 0 6px;
		border-radius: 99px;
	}
	.lock {
		margin-left: auto;
	}
	.lock button {
		padding: 0 2px;
		font-size: 12px;
		opacity: 0.55;
	}
	.lock button:hover {
		opacity: 1;
	}
	.label {
		font-weight: 600;
		line-height: 1.3;
		margin: 2px 0;
	}
	.small {
		font-size: 12px;
		margin: 0;
	}
	.chg {
		color: #8a5a00;
		font-weight: 600;
	}
	.free {
		padding: 6px 0;
	}
	.plain {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 6px;
		font-size: 14px;
	}
	.versions li {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.versions li > :first-child {
		flex: 1;
	}
	.spinner {
		width: 14px;
		height: 14px;
		border: 2px solid currentColor;
		border-right-color: transparent;
		border-radius: 50%;
		animation: spin 0.7s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
