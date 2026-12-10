/** Client for the Python CP-SAT solver service. */
import type { SolverProblem } from '../problem';
import type { SolverSolution } from '../types';
import { config } from './config';

export class SolverError extends Error {}

export async function callSolver(problem: SolverProblem): Promise<SolverSolution> {
	const timeout = (problem.options.time_limit + 30) * 1000;
	let res: Response;
	try {
		res = await fetch(`${config.solverUrl}/v1/solve`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				...(config.solverToken ? { authorization: `Bearer ${config.solverToken}` } : {})
			},
			body: JSON.stringify(problem),
			signal: AbortSignal.timeout(timeout)
		});
	} catch (e) {
		throw new SolverError(
			`Could not reach the solver at ${config.solverUrl} (${(e as Error).message}). Is it running?`
		);
	}
	if (!res.ok) {
		const body = await res.text();
		throw new SolverError(`The solver rejected the request (${res.status}): ${body.slice(0, 500)}`);
	}
	return (await res.json()) as SolverSolution;
}

export async function solverVersion(): Promise<Record<string, string> | null> {
	try {
		const res = await fetch(`${config.solverUrl}/version`, { signal: AbortSignal.timeout(2000) });
		return res.ok ? ((await res.json()) as Record<string, string>) : null;
	} catch {
		return null;
	}
}
