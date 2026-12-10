/**
 * Runtime configuration, read from environment variables once at startup.
 * In development a local `.env` file is loaded if present.
 */
import { version as pkgVersion } from '../../../package.json';

try {
	process.loadEnvFile?.();
} catch {
	// no .env file: fine
}

const env = (name: string): string | undefined => {
	const v = process.env[name];
	return v === undefined || v.trim() === '' ? undefined : v.trim();
};

const int = (name: string, fallback: number): number => {
	const v = env(name);
	const n = v === undefined ? NaN : Number(v);
	return Number.isFinite(n) ? n : fallback;
};

export const config = {
	databaseUrl: env('DATABASE_URL') ?? 'postgres://scenecall:scenecall@localhost:5432/scenecall',
	solverUrl: (env('SOLVER_URL') ?? 'http://localhost:8000').replace(/\/$/, ''),
	solverToken: env('SOLVER_TOKEN'),
	solverTimeLimit: int('SOLVER_TIME_LIMIT', 10),
	publicUrl: env('PUBLIC_BASE_URL')?.replace(/\/$/, ''),
	adminPassword: env('ADMIN_PASSWORD'),
	sessionSecret: env('SESSION_SECRET') ?? env('ADMIN_PASSWORD') ?? 'scenecall-dev-secret',
	cronSecret: env('CRON_SECRET'),
	smtpUrl: env('SMTP_URL'),
	mailFrom: env('MAIL_FROM') ?? 'Scenecall <calls@scenecall.local>',
	twilioSid: env('TWILIO_ACCOUNT_SID'),
	twilioToken: env('TWILIO_AUTH_TOKEN'),
	twilioFrom: env('TWILIO_FROM'),
	migrateOnStart: env('MIGRATE_ON_START') !== 'false',
	seedDemo: env('SCENECALL_DEMO') === '1' || env('SCENECALL_DEMO') === 'true'
};

export const build = {
	version: env('SCENECALL_VERSION') ?? pkgVersion,
	build: env('SCENECALL_BUILD_NUMBER') ?? 'dev',
	commit: env('SCENECALL_COMMIT') ?? 'unknown',
	get full(): string {
		const sha = this.commit !== 'unknown' ? `.${this.commit.slice(0, 7)}` : '';
		return `${this.version}+build.${this.build}${sha}`;
	}
};
