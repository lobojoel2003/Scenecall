<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head><title>{page.status} · Scenecall</title></svelte:head>

<div class="container" style="max-width:560px">
	<div class="card empty">
		<p class="code">{page.status}</p>
		<h1>{page.status === 404 ? 'Nothing on this stage' : 'Something went wrong'}</h1>
		<p>{page.error?.message}</p>
		<a class="btn btn-primary" href="/">Back to productions</a>
	</div>
</div>

<style>
	.code {
		font-family: var(--serif);
		font-size: 3rem;
		color: var(--accent);
		margin: 0;
	}
</style>
