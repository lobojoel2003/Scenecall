-- Scenecall schema, version 1.
create extension if not exists pgcrypto;

create table productions (
	id uuid primary key default gen_random_uuid(),
	slug text not null unique,
	name text not null,
	venue text,
	timezone text not null default 'America/New_York',
	opening date,
	feed_token text not null unique,
	needs_repair boolean not null default false,
	repair_reason text,
	created_at timestamptz not null default now()
);

create table people (
	id uuid primary key default gen_random_uuid(),
	production_id uuid not null references productions (id) on delete cascade,
	name text not null,
	email text,
	phone text,
	role text not null default 'actor' check (role in ('actor', 'staff')),
	staff_kinds text[] not null default '{}',
	token text not null unique,
	notify_email boolean not null default true,
	notify_sms boolean not null default false,
	conflicts_submitted_at timestamptz,
	created_at timestamptz not null default now()
);
create index people_production_idx on people (production_id);

create table characters (
	id uuid primary key default gen_random_uuid(),
	production_id uuid not null references productions (id) on delete cascade,
	name text not null,
	person_id uuid references people (id) on delete set null,
	position integer not null default 0,
	unique (production_id, name)
);

create table scenes (
	id uuid primary key default gen_random_uuid(),
	production_id uuid not null references productions (id) on delete cascade,
	act integer not null check (act > 0),
	number integer not null check (number > 0),
	title text,
	unique (production_id, act, number)
);

create table scene_characters (
	scene_id uuid not null references scenes (id) on delete cascade,
	character_id uuid not null references characters (id) on delete cascade,
	primary key (scene_id, character_id)
);

create table work_items (
	id uuid primary key default gen_random_uuid(),
	production_id uuid not null references productions (id) on delete cascade,
	scene_id uuid references scenes (id) on delete cascade,
	kind text not null check (kind in ('blocking', 'music', 'choreography', 'work', 'run')),
	label text,
	act integer,
	minutes integer not null check (minutes > 0 and minutes <= 720),
	sessions integer not null default 1 check (sessions between 1 and 20),
	weight integer not null default 1 check (weight between 1 and 100),
	position integer not null default 0
);
create unique index work_items_scene_kind on work_items (scene_id, kind) where scene_id is not null;

create table rehearsal_days (
	id uuid primary key default gen_random_uuid(),
	production_id uuid not null references productions (id) on delete cascade,
	date date not null,
	start_minute integer not null check (start_minute between 0 and 1440),
	end_minute integer not null check (end_minute between 0 and 1440),
	spaces integer not null default 1 check (spaces between 1 and 20),
	note text,
	unique (production_id, date),
	check (end_minute > start_minute)
);

create table conflicts (
	id uuid primary key default gen_random_uuid(),
	person_id uuid not null references people (id) on delete cascade,
	date date not null,
	start_minute integer,
	end_minute integer,
	note text,
	created_at timestamptz not null default now(),
	check ((start_minute is null) = (end_minute is null)),
	check (end_minute is null or end_minute > start_minute)
);
create index conflicts_person_idx on conflicts (person_id, date);

create table rules (
	id uuid primary key default gen_random_uuid(),
	production_id uuid not null references productions (id) on delete cascade,
	template text not null,
	params jsonb not null default '{}',
	hard boolean not null default true,
	enabled boolean not null default true,
	position integer not null default 0
);

create table locks (
	production_id uuid not null references productions (id) on delete cascade,
	task_id text not null,
	date date not null,
	start_minute integer not null,
	primary key (production_id, task_id)
);

create table schedules (
	id uuid primary key default gen_random_uuid(),
	production_id uuid not null references productions (id) on delete cascade,
	version integer not null,
	status text not null check (status in ('draft', 'published', 'archived')),
	is_repair boolean not null default false,
	solver_status text not null,
	stats jsonb not null,
	explanations jsonb not null default '[]',
	changes jsonb not null default '[]',
	unscheduled jsonb not null default '[]',
	labels jsonb not null default '{}',
	created_at timestamptz not null default now(),
	published_at timestamptz,
	unique (production_id, version)
);

create table placements (
	schedule_id uuid not null references schedules (id) on delete cascade,
	task_id text not null,
	date date not null,
	start_minute integer not null,
	end_minute integer not null,
	space integer not null default 0,
	people uuid[] not null default '{}',
	primary key (schedule_id, task_id)
);

create table call_snapshots (
	person_id uuid not null references people (id) on delete cascade,
	date date not null,
	signature text not null,
	sent_at timestamptz not null default now(),
	primary key (person_id, date)
);

create table notifications (
	id uuid primary key default gen_random_uuid(),
	production_id uuid not null references productions (id) on delete cascade,
	person_id uuid references people (id) on delete set null,
	channel text not null check (channel in ('email', 'sms', 'outbox')),
	recipient text,
	subject text,
	body text not null,
	status text not null check (status in ('sent', 'logged', 'failed')),
	error text,
	call_date date,
	created_at timestamptz not null default now()
);
create index notifications_production_idx on notifications (production_id, created_at desc);
