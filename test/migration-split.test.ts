import { describe, expect, it } from "vitest";
import { parseFactory } from "../src/config.js";
import { missingObjects, splitChange, unsafeMigrations } from "../src/line/migration-split.js";

const config = (extra = "") =>
  parseFactory(`lines:\n  - { name: api, repo: /x, integrate: pull-request, migrations: { deliver: first${extra} } }\n`).lines[0]!.migrations!;

const added = (path: string) => ({ status: "A", path });
const modified = (path: string) => ({ status: "M", path });
const MIGRATION = "db/migrations/002_nick.sql";

/** Why zero would ask about one added migration with this SQL. */
const reasons = (sql: string) => unsafeMigrations([added(MIGRATION)], config(), () => sql).map((u) => u.why);

describe("when a change is split", () => {
  it("splits an added migration with code, sending alongside files with it", () => {
    const parts = splitChange([added(MIGRATION), modified("src/types.ts"), modified("src/profile.ts"), added("test/profile.test.ts")], config(", alongside: [src/types.ts]"));
    expect(parts?.first.map((f) => f.path)).toEqual([MIGRATION, "src/types.ts"]);
    expect(parts?.rest.map((f) => f.path)).toEqual(["src/profile.ts", "test/profile.test.ts"]);
  });

  it("splits when the code is deleted and when the migrations folder is at the root", () => {
    expect(splitChange([added("migrations/1_a.sql"), { status: "D", path: "src/old.ts" }], config())).toBeDefined();
  });

  it("does not split without code: tests, alongside, .md and openspec do not count", () => {
    const files = [added(MIGRATION), modified("src/types.ts"), added("test/nick.test.ts"), modified("README.md"), added("openspec/changes/a/design.yaml")];
    expect(splitChange(files, config(", alongside: [src/types.ts]"))).toBeUndefined();
  });

  it("does not split without an added migration", () => {
    expect(splitChange([modified(MIGRATION), modified("src/a.ts")], config())).toBeUndefined();
    expect(splitChange([modified("src/a.ts")], config())).toBeUndefined();
  });

  it("uses the line's own paths", () => {
    expect(splitChange([added("schema/002.sql"), modified("src/a.ts")], config(", paths: ['schema/*.sql']"))).toBeDefined();
    expect(splitChange([added(MIGRATION), modified("src/a.ts")], config(", paths: ['schema/*.sql']"))).toBeUndefined();
  });
});

describe("migrations that are not split on their own", () => {
  it("accepts additive statements, ignoring comments and literals", () => {
    for (const sql of [
      "-- we will not drop table users\nALTER TABLE users ADD COLUMN nickname text; /* drop table users; */",
      "ALTER TABLE public.users ADD COLUMN IF NOT EXISTS a text DEFAULT 'drop table x; update' NOT NULL, ADD COLUMN b numeric(10,2);",
      "CREATE TABLE nicks (id serial PRIMARY KEY, user_id int REFERENCES users(id) ON DELETE CASCADE);\nCREATE UNIQUE INDEX nicks_user ON public.nicks (user_id);\nALTER TABLE nicks ENABLE ROW LEVEL SECURITY;\nCREATE POLICY p ON \"nicks\" FOR DELETE USING (true);",
      "CREATE SCHEMA app; CREATE TYPE mood AS ENUM ('a;b'); CREATE SEQUENCE s; CREATE VIEW v AS SELECT 1; CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE INDEX CONCURRENTLY i ON users (name);",
      "COMMENT ON COLUMN users.a IS $$drop it$$; GRANT SELECT, INSERT, DELETE ON users TO anon;\n--> statement-breakpoint\n",
    ]) {
      expect(reasons(sql), sql).toEqual([]);
    }
  });

  it("asks about anything else", () => {
    for (const sql of [
      "ALTER TABLE users DROP COLUMN name;",
      "ALTER TABLE users ADD COLUMN a text NOT NULL;",
      "ALTER TABLE users ADD COLUMN a text DEFAULT NULL NOT NULL;",
      "ALTER TABLE users ADD COLUMN a int UNIQUE;",
      "ALTER TABLE users ADD COLUMN a int PRIMARY KEY;",
      "ALTER TABLE users ADD COLUMN a int REFERENCES x(id);",
      "ALTER TABLE users ADD COLUMN a int CHECK (a > 0);",
      "ALTER TABLE users ADD COLUMN a int, DROP COLUMN b;",
      "ALTER TABLE users ADD CONSTRAINT c UNIQUE (a);",
      "ALTER TABLE users RENAME TO people;",
      "ALTER TABLE users ENABLE ROW LEVEL SECURITY;",
      "CREATE UNIQUE INDEX i ON users (a);",
      "CREATE POLICY p ON users USING (true);",
      "CREATE OR REPLACE VIEW v AS SELECT 1;",
      "CREATE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;",
      "UPDATE users SET a = 1;",
      "CREATE TABLE a (id int)\nDROP TABLE users",
      "CREATE TABLE a (id int)\nUPDATE users SET a = 1",
      "DO $$ BEGIN DROP TABLE users; END $$;",
      "/*! DROP TABLE users */;",
      "/* /* */ DROP TABLE users; -- */",
      "GRANT SELECT ON a TO b; /* unterminated",
      "CREATE TYPE t AS ENUM ('a\\'); DROP TABLE users; --');",
    ]) {
      expect(reasons(sql), sql).toHaveLength(1);
    }
  });

  it("names the file for changed, deleted, non-SQL and unreadable migrations", () => {
    const cfg = config(", paths: ['db/migrations/**']");
    const files = [modified("db/migrations/001_a.sql"), { status: "D", path: "db/migrations/000_a.sql" }, added("db/migrations/002_b.ts"), added("db/migrations/003_c.sql"), modified("src/a.ts")];
    const found = unsafeMigrations(files, cfg, () => undefined);
    expect(found.map((u) => u.path)).toEqual(["db/migrations/001_a.sql", "db/migrations/000_a.sql", "db/migrations/002_b.ts", "db/migrations/003_c.sql"]);
  });
});

describe("a log about an object the migration adds", () => {
  const sql = ['ALTER TABLE users ADD COLUMN "nickname" text, ADD COLUMN age int;\nCREATE TABLE public.badges (id int, label text);'];

  it("names the added column or table that is missing", () => {
    expect(missingObjects("2026-01-01T00:00:00Z error: column users.nickname does not exist", sql)).toEqual(["nickname"]);
    expect(missingObjects('relation "public.badges" does not exist', sql)).toEqual(["badges"]);
    expect(missingObjects("SqliteError: no such column: age", sql)).toEqual(["age"]);
    expect(missingObjects("Could not find the 'nickname' column of 'users' in the schema cache", sql)).toEqual(["nickname"]);
    expect(missingObjects("Unknown column 'Nickname' in 'field list'", sql)).toEqual(["nickname"]);
  });

  it("needs both on the same line, and the whole name", () => {
    expect(missingObjects("expected nickname to be 'x'\ncolumn users.other does not exist", sql)).toEqual([]);
    expect(missingObjects("column users.nickname_old does not exist", sql)).toEqual([]);
    expect(missingObjects('relation "users" does not exist; label does not exist', sql)).toEqual([]);
  });
});
