<script lang="ts">
	import { page } from '$app/state';
	import { fmtDate } from '#lib/time.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	const p = $derived(data.production);
	const base = $derived(`/p/${p.slug}`);
	const tabs = $derived([
		{ href: base, label: 'Overview' },
		{ href: `${base}/scenes`, label: 'Scenes', count: data.counts.scenes },
		{ href: `${base}/cast`, label: 'Cast', count: data.counts.people },
		{ href: `${base}/calendar`, label: 'Calendar', count: data.counts.days },
		{ href: `${base}/conflicts`, label: 'Conflicts' },
		{ href: `${base}/rules`, label: 'Rules' },
		{ href: `${base}/schedule`, label: 'Schedule', dot: data.counts.draft > 0 },
		{ href: `${base}/calls`, label: 'Calls' }
	]);
	const active = (href: string) =>
		href === base ? page.url.pathname === base : page.url.pathname.startsWith(href);
</script>

<svelte:head><title>{p.name} · Scenecall</title></svelte:head>

<div class="container">
	<div class="prod-head">
		<div>
			<h1>{p.name}</h1>
			<p class="muted">
				{p.venue ?? 'No venue set'}
				{#if data.counts.firstDay && data.counts.lastDay}
					· rehearsals {fmtDate(data.counts.firstDay)} – {fmtDate(data.counts.lastDay)}
				{/if}
				{#if p.opening}· opens {fmtDate(p.opening, { long: true })}{/if}
			</p>
		</div>
		{#if p.needsRepair}
			<a class="badge badge-warn repair" href="{base}/schedule">Schedule needs repair →</a>
		{/if}
	</div>
	<nav class="tabs" aria-label="Production sections">
		{#each tabs as t (t.href)}
			<a
				href={t.href}
				class:active={active(t.href)}
				aria-current={active(t.href) ? 'page' : undefined}
			>
				{t.label}
				{#if t.count !== undefined}<span class="count">{t.count}</span>{/if}
				{#if t.dot}<span class="dot" title="Unpublished draft"></span>{/if}
			</a>
		{/each}
	</nav>
	{@render children()}
</div>

<style>
	.prod-head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 12px;
		flex-wrap: wrap;
	}
	.prod-head h1 {
		margin-bottom: 2px;
	}
	.repair {
		font-size: 13px;
		padding: 6px 12px;
		text-decoration: none;
	}
	.tabs {
		display: flex;
		gap: 2px;
		overflow-x: auto;
		border-bottom: 1px solid var(--line);
		margin: 16px 0 24px;
		scrollbar-width: none;
	}
	.tabs a {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 10px 14px;
		color: var(--muted);
		text-decoration: none;
		font-weight: 550;
		font-size: 14px;
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
		white-space: nowrap;
	}
	.tabs a:hover {
		color: var(--ink);
	}
	.tabs a.active {
		color: var(--accent);
		border-bottom-color: var(--accent);
	}
	.count {
		font-size: 11px;
		background: var(--surface-2);
		color: var(--muted);
		padding: 1px 7px;
		border-radius: 99px;
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--gold);
	}
</style>
