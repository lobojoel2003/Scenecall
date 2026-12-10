import { defineConfig, devices } from '@playwright/test';

const ci = Boolean(process.env.CI);
const solverPort = process.env.E2E_SOLVER_PORT ?? '8765';
const webPort = process.env.E2E_WEB_PORT ?? '4173';
const databaseUrl =
	process.env.DATABASE_URL ?? 'postgres://scenecall:scenecall@localhost:5432/scenecall';

/**
 * End-to-end tests run the real stack: the Python solver service, the built Node server and
 * Postgres. CI provides Postgres as a service container and installs the solver first.
 */
export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	timeout: 180_000,
	expect: { timeout: 20_000 },
	fullyParallel: false,
	workers: 1,
	retries: ci ? 1 : 0,
	forbidOnly: ci,
	reporter: ci ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: `http://127.0.0.1:${webPort}`,
		trace: 'off',
		screenshot: 'only-on-failure'
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }
		}
	],
	webServer: [
		{
			command: process.env.SOLVER_CMD ?? '../../solver/.venv/bin/scenecall-solver-server',
			url: `http://127.0.0.1:${solverPort}/healthz`,
			env: { PORT: solverPort, HOST: '127.0.0.1' },
			reuseExistingServer: !ci,
			timeout: 60_000
		},
		{
			command: 'npm run build && node build',
			url: `http://127.0.0.1:${webPort}/api/health`,
			env: {
				PORT: webPort,
				HOST: '127.0.0.1',
				ORIGIN: `http://127.0.0.1:${webPort}`,
				DATABASE_URL: databaseUrl,
				SOLVER_URL: `http://127.0.0.1:${solverPort}`,
				SOLVER_TIME_LIMIT: '5',
				CRON_SECRET: 'e2e-cron-secret'
			},
			reuseExistingServer: !ci,
			timeout: 240_000
		}
	]
});
