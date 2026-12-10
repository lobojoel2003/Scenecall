/** Shared domain types. Dates are ISO `YYYY-MM-DD` strings, times are minutes after midnight. */

export const KINDS = ['blocking', 'music', 'choreography', 'work', 'run'] as const;
export type Kind = (typeof KINDS)[number];
export const SCENE_KINDS = ['blocking', 'music', 'choreography', 'work'] as const;

export const KIND_LABEL: Record<Kind, string> = {
	blocking: 'Blocking',
	music: 'Music',
	choreography: 'Choreography',
	work: 'Work-through',
	run: 'Run-through'
};

export interface Production {
	id: string;
	slug: string;
	name: string;
	venue: string | null;
	timezone: string;
	opening: string | null;
	feedToken: string;
	needsRepair: boolean;
	repairReason: string | null;
	createdAt: Date;
}

export interface Person {
	id: string;
	productionId: string;
	name: string;
	email: string | null;
	phone: string | null;
	role: 'actor' | 'staff';
	staffKinds: string[];
	token: string;
	notifyEmail: boolean;
	notifySms: boolean;
	conflictsSubmittedAt: Date | null;
}

export interface Character {
	id: string;
	name: string;
	personId: string | null;
	position: number;
}

export interface Scene {
	id: string;
	act: number;
	number: number;
	title: string | null;
}

export interface WorkItem {
	id: string;
	sceneId: string | null;
	kind: Kind;
	label: string | null;
	act: number | null;
	minutes: number;
	sessions: number;
	weight: number;
	position: number;
}

export interface RehearsalDay {
	id: string;
	date: string;
	startMinute: number;
	endMinute: number;
	spaces: number;
	note: string | null;
}

export interface Conflict {
	id: string;
	personId: string;
	date: string;
	startMinute: number | null;
	endMinute: number | null;
	note: string | null;
}

export type RuleTemplate = 'act_order' | 'kind_order' | 'weekdays' | 'window' | 'daily_cap';

export interface RuleParams {
	kind?: Kind;
	before?: Kind;
	after?: Kind;
	perScene?: boolean;
	weekdays?: number[];
	notBefore?: string | null;
	notAfter?: string | null;
	minutes?: number;
}

export interface RuleRow {
	id: string;
	template: RuleTemplate;
	params: RuleParams;
	hard: boolean;
	enabled: boolean;
	position: number;
}

export interface Lock {
	taskId: string;
	date: string;
	startMinute: number;
}

/** Everything the solver and the UI need about one production. */
export interface ProductionData {
	production: Production;
	people: Person[];
	characters: Character[];
	scenes: Scene[];
	sceneCharacters: { sceneId: string; characterId: string }[];
	workItems: WorkItem[];
	days: RehearsalDay[];
	conflicts: Conflict[];
	rules: RuleRow[];
	locks: Lock[];
}

// ----------------------------------------------------------------- solver I/O

export interface SolverPlacement {
	task: string;
	date: string;
	start: number;
	end: number;
	space?: number;
}

export interface SolverTask {
	id: string;
	label: string;
	duration: number;
	people: string[];
	attrs: Record<string, string | number>;
	weight: number;
	requires: string[];
	pinned?: SolverPlacement | null;
}

export interface Explanation {
	kind:
		| 'no_full_cast'
		| 'late_full_cast'
		| 'dropped'
		| 'delayed_by_rule'
		| 'rule_bent'
		| 'moved'
		| 'pin_released'
		| 'pin_conflict';
	severity: 'info' | 'warning' | 'critical';
	message: string;
	task?: string | null;
	rule?: string | null;
	date?: string | null;
	people?: string[];
}

export interface Change {
	task: string;
	before: SolverPlacement | null;
	after: SolverPlacement | null;
	kind: 'moved' | 'retimed' | 'added' | 'dropped';
}

export interface SolverStats {
	tasks_total: number;
	tasks_scheduled: number;
	minutes_total: number;
	minutes_scheduled: number;
	coverage: number;
	coverage_optimal?: boolean;
	gap?: number | null;
	moves: number;
	soft_violations: number;
	idle_minutes: number;
	wall_time: number;
	objective?: number | null;
	bound?: number | null;
}

export interface SolverSolution {
	status: 'optimal' | 'feasible' | 'infeasible' | 'model_invalid' | 'unknown';
	placements: SolverPlacement[];
	unscheduled: string[];
	explanations: Explanation[];
	changes: Change[];
	affected_people: string[];
	stats: SolverStats;
	solver_version: string;
}

export interface TaskInfo {
	label: string;
	kind: Kind;
	people: string[];
	sceneId?: string | null;
}

export interface Placement {
	taskId: string;
	date: string;
	startMinute: number;
	endMinute: number;
	space: number;
	people: string[];
}

export interface Schedule {
	id: string;
	version: number;
	status: 'draft' | 'published' | 'archived';
	isRepair: boolean;
	solverStatus: string;
	stats: SolverStats;
	explanations: Explanation[];
	changes: Change[];
	unscheduled: string[];
	labels: Record<string, TaskInfo>;
	createdAt: Date;
	publishedAt: Date | null;
	placements: Placement[];
}
