import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { Era } from "@/history/eras";

const id = () =>
  bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity();
const reference = (name: string) => bigint(name, { mode: "number" }).notNull();
const moment = (name: string) => timestamp(name, { withTimezone: true });
const microUsd = (name: string) =>
  bigint(name, { mode: "number" }).notNull().default(0);

export const filmStatus = pgEnum("film_status", [
  "queued",
  "fetching",
  "analysing",
  "narrating",
  "ready",
  "failed",
]);

export const narrationSource = pgEnum("narration_source", [
  "model",
  "fallback",
]);

export const repos = pgTable("repos", {
  id: id(),
  // Owner and name can change on GitHub. This ID cannot.
  githubId: bigint("github_id", { mode: "number" }).notNull().unique(),
  owner: text("owner").notNull(),
  name: text("name").notNull(),
  defaultBranch: text("default_branch").notNull(),
});

export const films = pgTable(
  "films",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    repoId: reference("repo_id").references(() => repos.id, {
      onDelete: "cascade",
    }),
    headSha: text("head_sha").notNull(),
    pipelineVersion: integer("pipeline_version").notNull(),
    // All commits up to the head, including any older than the film covers.
    totalCommits: integer("total_commits"),
    status: filmStatus("status").notNull().default("queued"),
    // Items finished in the current stage, such as commits fetched.
    progressDone: integer("progress_done").notNull().default(0),
    progressTotal: integer("progress_total"),
    title: text("title"),
    closingLine: text("closing_line"),
    error: text("error"),
    costMicroUsd: microUsd("cost_micro_usd"),
    createdAt: moment("created_at").notNull().defaultNow(),
    updatedAt: moment("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique().on(table.repoId, table.headSha, table.pipelineVersion),
    check(
      "films_failed_has_error",
      sql`${table.status} <> 'failed' or ${table.error} is not null`,
    ),
  ],
);

export const commits = pgTable(
  "commits",
  {
    id: id(),
    repoId: reference("repo_id").references(() => repos.id, {
      onDelete: "cascade",
    }),
    sha: text("sha").notNull(),
    committedAt: moment("committed_at").notNull(),
    subject: text("subject").notNull(),
    additions: integer("additions").notNull(),
    deletions: integer("deletions").notNull(),
    // GitHub does not always know this for very large commits.
    changedFiles: integer("changed_files"),
    isMerge: boolean("is_merge").notNull(),
    isBot: boolean("is_bot").notNull(),
    // Tells authors apart within this repository, without saying who they are.
    authorKey: text("author_key").notNull(),
  },
  (table) => [unique().on(table.repoId, table.sha)],
);

// The exact history a film tells, newest first. Commits alone are not enough:
// later films and force-pushes leave other commits in the same repository.
export const filmCommits = pgTable(
  "film_commits",
  {
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    commitId: reference("commit_id").references(() => commits.id),
  },
  (table) => [
    primaryKey({ columns: [table.filmId, table.position] }),
    unique().on(table.filmId, table.commitId),
  ],
);

export const releases = pgTable(
  "releases",
  {
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
    committedAt: moment("committed_at").notNull(),
    // Only known for tags that also have a GitHub release.
    title: text("title"),
    isPrerelease: boolean("is_prerelease"),
  },
  (table) => [primaryKey({ columns: [table.filmId, table.tag] })],
);

export const eras = pgTable(
  "eras",
  {
    id: id(),
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    startsAt: moment("starts_at").notNull(),
    endsAt: moment("ends_at").notNull(),
    kind: text("kind").$type<Era["kind"]>().notNull(),
    facts: jsonb("facts").$type<Era["facts"]>().notNull(),
  },
  (table) => [unique().on(table.filmId, table.position)],
);

export const scenes = pgTable("scenes", {
  id: id(),
  eraId: reference("era_id")
    .unique()
    .references(() => eras.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  source: narrationSource("source").notNull(),
});

export const beats = pgTable(
  "beats",
  {
    id: id(),
    sceneId: reference("scene_id").references(() => scenes.id, {
      onDelete: "cascade",
    }),
    position: integer("position").notNull(),
    text: text("text").notNull(),
  },
  (table) => [unique().on(table.sceneId, table.position)],
);

export const beatCommits = pgTable(
  "beat_commits",
  {
    beatId: reference("beat_id").references(() => beats.id, {
      onDelete: "cascade",
    }),
    // No cascade: a cited commit is evidence and cannot be deleted.
    commitId: reference("commit_id").references(() => commits.id),
  },
  (table) => [
    primaryKey({ columns: [table.beatId, table.commitId] }),
    index().on(table.commitId),
  ],
);

export const dailyUsage = pgTable(
  "daily_usage",
  {
    day: date("day").primaryKey(),
    reservedMicroUsd: microUsd("reserved_micro_usd"),
    actualMicroUsd: microUsd("actual_micro_usd"),
  },
  (table) => [
    check(
      "daily_usage_not_negative",
      sql`${table.reservedMicroUsd} >= 0 and ${table.actualMicroUsd} >= 0`,
    ),
  ],
);

export const visitorUsage = pgTable(
  "visitor_usage",
  {
    day: date("day").notNull(),
    visitorHash: text("visitor_hash").notNull(),
    filmsStarted: integer("films_started").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.day, table.visitorHash] })],
);
