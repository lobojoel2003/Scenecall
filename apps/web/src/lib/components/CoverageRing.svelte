<script lang="ts">
	let {
		value,
		size = 96,
		label = 'full cast'
	}: { value: number; size?: number; label?: string } = $props();
	const r = 42;
	const c = 2 * Math.PI * r;
	const pct = $derived(Math.round(value * 100));
	const color = $derived(value >= 0.9 ? 'var(--ok)' : value >= 0.7 ? 'var(--gold)' : 'var(--bad)');
</script>

<div class="ring" style="width:{size}px;height:{size}px">
	<svg viewBox="0 0 100 100" aria-hidden="true">
		<circle cx="50" cy="50" {r} fill="none" stroke="var(--surface-2)" stroke-width="10" />
		<circle
			cx="50"
			cy="50"
			{r}
			fill="none"
			stroke={color}
			stroke-width="10"
			stroke-linecap="round"
			stroke-dasharray="{c * value} {c}"
			transform="rotate(-90 50 50)"
		/>
	</svg>
	<div class="text">
		<strong>{pct}%</strong>
		<span>{label}</span>
	</div>
</div>

<style>
	.ring {
		position: relative;
		flex: none;
	}
	svg {
		width: 100%;
		height: 100%;
	}
	.text {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		text-align: center;
		line-height: 1.1;
	}
	strong {
		font-family: var(--serif);
		font-size: 1.45rem;
	}
	span {
		font-size: 10px;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}
</style>
