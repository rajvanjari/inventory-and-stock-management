import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export type Row = Record<string, string | number | null>;

export class Store {
  readonly db: DatabaseSync;

  constructor(path: string) {
    if (path === ":memory:") throw new Error("A persistent database path is required.");
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA busy_timeout=8000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;");
    this.transaction(() => this.db.exec(readFileSync(resolve("src/server/schema.sql"), "utf8")));
  }

  one<T = Row>(sql: string, ...args: SQLInputValue[]) {
    const row = this.db.prepare(sql).get(...args);
    return row === undefined ? undefined : { ...(row as Row) } as T;
  }

  rows<T = Row>(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).all(...args).map(row => ({ ...(row as Row) }) as T);
  }

  run(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).run(...args);
  }

  transaction<T>(operation: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = operation();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

const runtime = globalThis as typeof globalThis & { partfleetStore?: Store };

export function store() {
  if (process.env.PARTFLEET_LOCAL !== "1") {
    throw new Error("Only the local persistence adapter is available. Set PARTFLEET_LOCAL=1 for a local evaluation.");
  }
  return runtime.partfleetStore ??= new Store(resolve(process.env.PARTFLEET_DB_PATH ?? "var/partfleet.sqlite"));
}

