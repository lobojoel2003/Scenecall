<script lang="ts">
	import type { PageProps } from './$types';
	let { form }: PageProps = $props();
</script>

<svelte:head><title>Sign in · Scenecall</title></svelte:head>

<div class="container" style="max-width: 420px">
	<div class="card">
		<h1>Stage management</h1>
		<p class="muted">Enter the Scenecall password to manage productions.</p>
		{#if form?.error}<div class="alert alert-bad"><p>{form.error}</p></div>{/if}
		<form method="post">
			<div class="field">
				<label for="password">Password</label>
				<input
					id="password"
					name="password"
					type="password"
					autocomplete="current-password"
					required
				/>
			</div>
			<button class="btn-primary">Sign in</button>
		</form>
	</div>
</div>
