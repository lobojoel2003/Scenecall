<script lang="ts">
	import CopyButton from '#lib/components/CopyButton.svelte';
	import CoverageRing from '#lib/components/CoverageRing.svelte';
	import ExplanationList from '#lib/components/ExplanationList.svelte';
	import { fmtDate, fmtDuration, fmtRange } from '#lib/time.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const p = $derived(data.production);
	const base = $derived(`/p/${p.slug}`);
	const done = $derived(data.checklist.filter((c) => c.done).length);
</script>

{#if p.needsRepair}
	<div class="alert alert-warn">
		<div style="flex:1">
			<p><strong>The published schedule is out of date.</strong> {p.repairReason}</p>
		</div>
		<a class="btn btn-primary btn-small" href="{base}/schedule">Repair schedule</a>
	</div>
{/if}

<div class="grid grid-4">
	<div class="card stat">
		<span class="label">Cast &amp; crew</span>
		<span class="value">{data.counts.people}</span>
		<span class="muted">{data.actors} actors</span>
	</div>
	<div class="card stat">
		<span class="label">Conflicts in</span>
		<span class="value">{data.submitted}<small class="muted">/{data.actors}</small></span>
		<div class="progress">
			<span style="width:{data.actors ? (data.submitted / data.actors) * 100 : 0}%"></span>
		</div>
	</div>
	<div class="card stat">
		<span class="label">Rehearsal days</span>
		<span class="value">{data.counts.days}</span>
		<span class="muted">{data.conflicts} conflicts logged</span>
	</div>
	<div class="card stat">
		<span class="label">Scenes</span>
		<span class="value">{data.counts.scenes}</span>
		<span class="muted">
			{#if data.published}{data.published.stats.tasks_scheduled}/{data.published.stats.tasks_total} items
				scheduled{:else}not scheduled yet{/if}
		</span>
	</div>
</div>

<div class="layout">
	<div class="stack">
		<section class="card">
			<div class="card-head">
				<h2>Schedule</h2>
				<a href="{base}/schedule">Open schedule →</a>
			</div>
			{#if data.published}
				<div class="summary">
					<CoverageRing value={data.published.stats.coverage} />
					<div>
						<p>
							<strong>Version {data.published.version}</strong> is published:
							{data.published.stats.tasks_scheduled} of {data.published.stats.tasks_total} rehearsal items
							have their full cast, {fmtDuration(data.published.stats.minutes_scheduled)} in total.
						</p>
						<p class="muted">
							{data.actorsCalled} people have calls ·
							{fmtDuration(data.published.stats.idle_minutes)} of waiting around across the whole cast
						</p>
						{#if data.draft}
							<span class="badge badge-accent">
								Draft v{data.draft.version} waiting to be published
							</span>
						{/if}
					</div>
				</div>
				<h3 style="margin-top:16px">Trade-offs</h3>
				<ExplanationList items={data.published.explanations} limit={4} />
			{:else if data.draft}
				<p>Draft version {data.draft.version} is ready to review and publish.</p>
				<a class="btn btn-primary" href="{base}/schedule">Review draft</a>
			{:else}
				<div class="empty">
					<h3>No schedule yet</h3>
					<p>When the breakdown, cast and calendar are in, let Scenecall propose one.</p>
					<a class="btn btn-primary" href="{base}/schedule">Go to schedule</a>
				</div>
			{/if}
		</section>

		{#if data.upcoming.length}
			<section class="card">
				<div class="card-head">
					<h2>Coming up</h2>
					<a href="{base}/calls">Calls →</a>
				</div>
				<div class="upcoming">
					{#each data.upcoming as day (day.date)}
						<div class="day">
							<h3>{fmtDate(day.date, { long: true })}</h3>
							{#each day.items as item (item.taskId)}
								<div class="item">
									<span class="kind kind-{item.kind}"></span>
									<span class="mono time">{fmtRange(item.startMinute, item.endMinute)}</span>
									<span>{item.label}</span>
									<span class="muted">· {item.people.length} called</span>
								</div>
							{/each}
						</div>
					{/each}
				</div>
			</section>
		{/if}
	</div>

	<aside class="stack">
		<section class="card">
			<div class="card-head">
				<h2>Setup</h2>
				<span class="muted">{done}/{data.checklist.length}</span>
			</div>
			<ul class="checklist">
				{#each data.checklist as c (c.label)}
					<li class:done={c.done}>
						<span class="tick" aria-hidden="true">{c.done ? '✓' : ''}</span>
						<a href="{base}/{c.href}">{c.label}</a>
					</li>
				{/each}
			</ul>
		</section>
		<section class="card">
			<h2>Share</h2>
			<p class="muted">
				Subscribe the production calendar in Google Calendar, Apple Calendar or Outlook. Each actor
				gets their own link from the Cast page.
			</p>
			<div class="row">
				<CopyButton text={data.feedUrl} label="Copy calendar feed" />
				<a class="btn btn-small" href="{base}/problem.json">Solver input (JSON)</a>
			</div>
		</section>
	</aside>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 320px;
		gap: 16px;
		margin-top: 16px;
		align-items: start;
	}
	@media (max-width: 960px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.summary {
		display: flex;
		gap: 20px;
		align-items: center;
	}
	.summary p {
		margin-bottom: 4px;
	}
	.upcoming {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 16px;
	}
	.day h3 {
		font-size: 0.98rem;
		margin-bottom: 6px;
	}
	.item {
		display: flex;
		align-items: baseline;
		gap: 8px;
		font-size: 13px;
		padding: 3px 0;
		flex-wrap: wrap;
	}
	.time {
		color: var(--ink-2);
	}
	.checklist {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 8px;
	}
	.checklist li {
		display: flex;
		gap: 10px;
		align-items: center;
	}
	.checklist a {
		color: var(--ink);
		text-decoration: none;
	}
	.checklist li.done a {
		color: var(--muted);
	}
	.tick {
		width: 20px;
		height: 20px;
		border-radius: 50%;
		border: 1.5px solid var(--line-strong);
		display: grid;
		place-items: center;
		font-size: 12px;
		font-weight: 700;
		color: #fff;
	}
	.done .tick {
		background: var(--ok);
		border-color: var(--ok);
	}
</style>
