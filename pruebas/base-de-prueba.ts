/**
 * Base D1 falsa para las pruebas: SQLite en memoria con todas las
 * migraciones aplicadas, envuelta para que se use igual que D1.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { BaseD1 } from "../worker/manejador";

const CARPETA = join(__dirname, "..", "basedatos", "migraciones");

export function sqliteConMigraciones(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("pragma foreign_keys = on");
  for (const m of readdirSync(CARPETA).filter((n) => n.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(CARPETA, m), "utf8"));
  }
  return db;
}

export function comoD1(db: DatabaseSync): BaseD1 {
  return {
    prepare: (sql) => ({
      all: async <T>() => ({ results: db.prepare(sql).all() as T[] }),
    }),
  };
}
