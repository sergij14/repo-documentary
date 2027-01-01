CREATE TYPE "public"."film_status" AS ENUM('queued', 'fetching', 'analysing', 'narrating', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."narration_source" AS ENUM('model', 'fallback');--> statement-breakpoint
CREATE TABLE "beat_commits" (
	"beat_id" bigint NOT NULL,
	"commit_id" bigint NOT NULL,
	CONSTRAINT "beat_commits_beat_id_commit_id_pk" PRIMARY KEY("beat_id","commit_id")
);
--> statement-breakpoint
CREATE TABLE "beats" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "beats_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"scene_id" bigint NOT NULL,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "beats_scene_id_position_unique" UNIQUE("scene_id","position")
);
--> statement-breakpoint
CREATE TABLE "commits" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "commits_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"repo_id" bigint NOT NULL,
	"sha" text NOT NULL,
	"committed_at" timestamp with time zone NOT NULL,
	"subject" text NOT NULL,
	"additions" integer NOT NULL,
	"deletions" integer NOT NULL,
	"is_merge" boolean NOT NULL,
	"is_bot" boolean NOT NULL,
	CONSTRAINT "commits_repo_id_sha_unique" UNIQUE("repo_id","sha")
);
--> statement-breakpoint
CREATE TABLE "daily_usage" (
	"day" date PRIMARY KEY NOT NULL,
	"reserved_micro_usd" bigint DEFAULT 0 NOT NULL,
	"actual_micro_usd" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_usage_not_negative" CHECK ("daily_usage"."reserved_micro_usd" >= 0 and "daily_usage"."actual_micro_usd" >= 0)
);
--> statement-breakpoint
CREATE TABLE "eras" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "eras_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"film_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"kind" text NOT NULL,
	"facts" jsonb NOT NULL,
	CONSTRAINT "eras_film_id_position_unique" UNIQUE("film_id","position")
);
--> statement-breakpoint
CREATE TABLE "films" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"repo_id" bigint NOT NULL,
	"head_sha" text NOT NULL,
	"pipeline_version" integer NOT NULL,
	"status" "film_status" DEFAULT 'queued' NOT NULL,
	"progress_done" integer DEFAULT 0 NOT NULL,
	"progress_total" integer,
	"title" text,
	"closing_line" text,
	"error" text,
	"cost_micro_usd" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "films_repo_id_head_sha_pipeline_version_unique" UNIQUE("repo_id","head_sha","pipeline_version"),
	CONSTRAINT "films_failed_has_error" CHECK ("films"."status" <> 'failed' or "films"."error" is not null)
);
--> statement-breakpoint
CREATE TABLE "repos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "repos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"github_id" bigint NOT NULL,
	"owner" text NOT NULL,
	"name" text NOT NULL,
	"default_branch" text NOT NULL,
	CONSTRAINT "repos_github_id_unique" UNIQUE("github_id")
);
--> statement-breakpoint
CREATE TABLE "scenes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "scenes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"era_id" bigint NOT NULL,
	"title" text NOT NULL,
	"source" "narration_source" NOT NULL,
	CONSTRAINT "scenes_era_id_unique" UNIQUE("era_id")
);
--> statement-breakpoint
CREATE TABLE "visitor_usage" (
	"day" date NOT NULL,
	"visitor_hash" text NOT NULL,
	"films_started" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "visitor_usage_day_visitor_hash_pk" PRIMARY KEY("day","visitor_hash")
);
--> statement-breakpoint
ALTER TABLE "beat_commits" ADD CONSTRAINT "beat_commits_beat_id_beats_id_fk" FOREIGN KEY ("beat_id") REFERENCES "public"."beats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "beat_commits" ADD CONSTRAINT "beat_commits_commit_id_commits_id_fk" FOREIGN KEY ("commit_id") REFERENCES "public"."commits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "beats" ADD CONSTRAINT "beats_scene_id_scenes_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scenes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commits" ADD CONSTRAINT "commits_repo_id_repos_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eras" ADD CONSTRAINT "eras_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "films" ADD CONSTRAINT "films_repo_id_repos_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenes" ADD CONSTRAINT "scenes_era_id_eras_id_fk" FOREIGN KEY ("era_id") REFERENCES "public"."eras"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "beat_commits_commit_id_index" ON "beat_commits" USING btree ("commit_id");