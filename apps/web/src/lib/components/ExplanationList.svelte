<script lang="ts">
	import type { Explanation } from '#lib/types.ts';

	let { items, limit = Infinity }: { items: Explanation[]; limit?: number } = $props();
	const shown = $derived(items.slice(0, limit));
	const icon = { critical: '✕', warning: '!', info: 'i' } as const;
	const title = { critical: 'Missing', warning: 'Trade-off', info: 'Note' } as const;
</script>

{#if shown.length === 0}
	<p class="muted">No trade-offs: every item has its full cast and every rule holds.</p>
{:else}
	<ul class="explanations">
		{#each shown as e, i (i)}
			<li class="sev-{e.severity}">
				<span class="icon" aria-hidden="true">{icon[e.severity]}</span>
				<div>
					<span class="sr-only">{title[e.severity]}:</span>
					{e.message}
				</div>
			</li>
		{/each}
	</ul>
	{#if items.length > shown.length}
		<p class="muted more">and {items.length - shown.length} more</p>
	{/if}
{/if}

<style>
	.explanations {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}
	li {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		padding: 10px 12px;
		border-radius: 10px;
		font-size: 14px;
		line-height: 1.45;
		border: 1px solid transparent;
	}
	.icon {
		flex: none;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-size: 11px;
		font-weight: 800;
		color: #fff;
		margin-top: 1px;
	}
	.sev-critical {
		background: var(--bad-soft);
		border-color: #f5c9c3;
	}
	.sev-critical .icon {
		background: var(--bad);
	}
	.sev-warning {
		background: var(--warn-soft);
		border-color: #f1dcb5;
	}
	.sev-warning .icon {
		background: var(--warn);
	}
	.sev-info {
		background: var(--info-soft);
		border-color: #cbdcf0;
	}
	.sev-info .icon {
		background: var(--info);
		font-family: var(--serif);
		font-style: italic;
	}
	.more {
		margin: 8px 0 0;
		font-size: 13px;
	}
</style>
