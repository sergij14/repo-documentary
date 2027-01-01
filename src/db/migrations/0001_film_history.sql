CREATE TABLE "film_commits" (
	"film_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"commit_id" bigint NOT NULL,
	CONSTRAINT "film_commits_film_id_position_pk" PRIMARY KEY("film_id","position"),
	CONSTRAINT "film_commits_film_id_commit_id_unique" UNIQUE("film_id","commit_id")
);
--> statement-breakpoint
CREATE TABLE "releases" (
	"film_id" uuid NOT NULL,
	"tag" text NOT NULL,
	"committed_at" timestamp with time zone NOT NULL,
	"title" text,
	"is_prerelease" boolean,
	CONSTRAINT "releases_film_id_tag_pk" PRIMARY KEY("film_id","tag")
);
--> statement-breakpoint
ALTER TABLE "commits" ADD COLUMN "author_key" text NOT NULL;--> statement-breakpoint
ALTER TABLE "films" ADD COLUMN "total_commits" integer;--> statement-breakpoint
ALTER TABLE "film_commits" ADD CONSTRAINT "film_commits_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "film_commits" ADD CONSTRAINT "film_commits_commit_id_commits_id_fk" FOREIGN KEY ("commit_id") REFERENCES "public"."commits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;