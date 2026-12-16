/**
 * Base D1 falsa para las pruebas: SQLite en memoria con todas las
 * migraciones aplicadas, envuelta para que se use igual que D1.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { BucketR2 } from "../worker/fotos";
import type { BaseD1, Sentencia } from "../worker/manejador";

const CARPETA = join(__dirname, "..", "basedatos", "migraciones");

export function sqliteConMigraciones(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("pragma foreign_keys = on");
  for (const m of readdirSync(CARPETA).filter((n) => n.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(CARPETA, m), "utf8"));
  }
  return db;
}

/** Sentencia falsa: guarda el SQL y los valores; corre al pedir resultados. */
class SentenciaFalsa implements Sentencia {
  constructor(
    private readonly db: DatabaseSync,
    readonly sql: string,
    readonly valores: unknown[] = [],
  ) {}
  bind(...valores: unknown[]): Sentencia {
    return new SentenciaFalsa(this.db, this.sql, valores);
  }
  async all<T>() {
    return { results: this.db.prepare(this.sql).all(...(this.valores as never[])) as T[] };
  }
  correr() {
    return this.db.prepare(this.sql).run(...(this.valores as never[]));
  }
}

export function comoD1(db: DatabaseSync): BaseD1 {
  return {
    prepare: (sql) => new SentenciaFalsa(db, sql),
    // igual que D1: todo en una transacción; si una falla, no queda nada
    batch: async (sentencias) => {
      db.exec("begin");
      try {
        const r = sentencias.map((s) => (s as SentenciaFalsa).correr());
        db.exec("commit");
        return r;
      } catch (e) {
        db.exec("rollback");
        throw e;
      }
    },
  };
}

/** Una base que falla en todo (para probar qué ve el usuario cuando D1 se cae). */
export function baseQueFalla(mensaje = "D1_ERROR: falla simulada"): BaseD1 {
  const sentencia: Sentencia = {
    bind: () => sentencia,
    all: async () => {
      throw new Error(mensaje);
    },
  };
  return {
    prepare: () => sentencia,
    batch: async () => {
      throw new Error(mensaje);
    },
  };
}

/** Bucket R2 falso, en memoria. */
export function bucketFalso() {
  const objetos = new Map<string, { bytes: Uint8Array; tipo?: string }>();
  const bucket: BucketR2 = {
    async get(clave) {
      const o = objetos.get(clave);
      if (!o) return null;
      return { body: new Blob([o.bytes]).stream(), httpEtag: `"${clave}"`, httpMetadata: { contentType: o.tipo } };
    },
    async put(clave, valor, opciones) {
      objetos.set(clave, { bytes: new Uint8Array(valor), tipo: opciones?.httpMetadata?.contentType });
    },
    async delete(clave) {
      objetos.delete(clave);
    },
  };
  return { bucket, objetos };
}
