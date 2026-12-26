import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import {
  CapacitorSQLite,
  SQLiteConnection,
  SQLiteDBConnection,
} from '@capacitor-community/sqlite';

export interface SqliteTodoRow {
  id: string;
  user_id: string;
  title: string;
  due_date: string | null;
  priority: 'low' | 'normal' | 'high';
  is_done: boolean;
  created_at: string;
}

export interface SqliteNoteRow {
  id: string;
  user_id: string;
  folder: string;
  payload: string;
  updated_ms: number;
}

export interface SqliteUtilityRow {
  id: string;
  scope: string;
  tool:
    | 'converter'
    | 'scanner'
    | 'pdf'
    | 'qr'
    | 'ocr'
    | 'image'
    | 'age'
    | 'datediff'
    | 'dictionary'
    | 'resume';
  title: string;
  content: string;
  meta: string | null;
  created_at: number;
}

const DB_NAME = 'suraksha_library_local';
const DB_VERSION = 1;

@Injectable({ providedIn: 'root' })
export class SqliteService {
  private readonly isNative = Capacitor.isNativePlatform();
  private connection: SQLiteConnection | null = null;
  private db: SQLiteDBConnection | null = null;
  private initPromise: Promise<SQLiteDBConnection | null> | null = null;

  get usingNativeSqlite(): boolean {
    return this.isNative && !!this.db;
  }

  private async getDb(): Promise<SQLiteDBConnection | null> {
    if (!this.isNative) return null;
    if (this.db) return this.db;
    if (!this.initPromise) {
      this.initPromise = this.openNativeDb().catch(() => {
        this.initPromise = null;
        return null;
      });
    }
    return this.initPromise;
  }

  private async openNativeDb(): Promise<SQLiteDBConnection> {
    this.connection = new SQLiteConnection(CapacitorSQLite);
    const consistency = await this.connection.checkConnectionsConsistency();
    const isConn = (await this.connection.isConnection(DB_NAME, false)).result;
    const db =
      consistency.result && isConn
        ? await this.connection.retrieveConnection(DB_NAME, false)
        : await this.connection.createConnection(DB_NAME, false, 'no-encryption', DB_VERSION, false);

    await db.open();
    await db.execute(`
      CREATE TABLE IF NOT EXISTS kv_store (
        scope TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (scope, key)
      );
      CREATE TABLE IF NOT EXISTS todos (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        due_date TEXT,
        priority TEXT NOT NULL,
        is_done INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_todos_user ON todos(user_id);
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        folder TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notes_user ON notes(user_id);
      CREATE TABLE IF NOT EXISTS game_scores (
        scope TEXT NOT NULL,
        game TEXT NOT NULL,
        best_score INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (scope, game)
      );
      CREATE TABLE IF NOT EXISTS utility_history (
        id TEXT PRIMARY KEY,
        scope TEXT NOT NULL,
        tool TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        meta TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_util_scope_tool ON utility_history(scope, tool);
    `);
    this.db = db;
    return db;
  }

  private webKey(prefix: string, scope: string, key?: string): string {
    return key ? `sl:sql:${prefix}:${scope}:${key}` : `sl:sql:${prefix}:${scope}`;
  }

  // ---------- Key-Value Store (scoped) ----------

  async getKv(scope: string, key: string): Promise<string | null> {
    const db = await this.getDb();
    if (db) {
      try {
        const res = await db.query(
          'SELECT value FROM kv_store WHERE scope = ? AND key = ? LIMIT 1',
          [scope, key]
        );
        return res.values?.length ? String(res.values[0].value) : null;
      } catch {
        // Fallback below
      }
    }
    try {
      return localStorage.getItem(this.webKey('kv', scope, key));
    } catch {
      return null;
    }
  }

  async setKv(scope: string, key: string, value: string): Promise<void> {
    const db = await this.getDb();
    if (db) {
      try {
        await db.run(
          'INSERT OR REPLACE INTO kv_store (scope, key, value, updated_at) VALUES (?, ?, ?, ?)',
          [scope, key, value, Date.now()]
        );
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      localStorage.setItem(this.webKey('kv', scope, key), value);
    } catch {
      // Ignore quota errors
    }
  }

  // ---------- Account-Partitioned Todos ----------

  async getTodos(userId: string): Promise<SqliteTodoRow[]> {
    if (!userId) return [];
    const db = await this.getDb();
    if (db) {
      try {
        const res = await db.query(
          'SELECT id, user_id, title, due_date, priority, is_done, created_at FROM todos WHERE user_id = ? ORDER BY created_at DESC',
          [userId]
        );
        return (res.values || []).map((r: any) => ({
          id: String(r.id),
          user_id: String(r.user_id),
          title: String(r.title),
          due_date: r.due_date ? String(r.due_date) : null,
          priority: r.priority === 'high' || r.priority === 'low' ? r.priority : 'normal',
          is_done: Number(r.is_done) === 1 || r.is_done === true,
          created_at: String(r.created_at),
        }));
      } catch {
        // Fallback below
      }
    }
    try {
      const raw =
        localStorage.getItem(this.webKey('todos', userId)) ??
        localStorage.getItem(`sl:todos:${userId}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.map((t: any) => ({ ...t, user_id: userId, is_done: !!t.is_done }))
        : [];
    } catch {
      return [];
    }
  }

  async replaceTodos(userId: string, rows: SqliteTodoRow[]): Promise<void> {
    if (!userId) return;
    const db = await this.getDb();
    if (db) {
      try {
        await db.run('DELETE FROM todos WHERE user_id = ?', [userId]);
        for (const r of rows) {
          await db.run(
            'INSERT OR REPLACE INTO todos (id, user_id, title, due_date, priority, is_done, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [r.id, userId, r.title, r.due_date, r.priority, r.is_done ? 1 : 0, r.created_at]
          );
        }
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      const json = JSON.stringify(rows);
      localStorage.setItem(this.webKey('todos', userId), json);
      localStorage.setItem(`sl:todos:${userId}`, json);
    } catch {
      // Ignore quota errors
    }
  }

  async upsertTodo(row: SqliteTodoRow): Promise<void> {
    if (!row.user_id) return;
    const db = await this.getDb();
    if (db) {
      try {
        await db.run(
          'INSERT OR REPLACE INTO todos (id, user_id, title, due_date, priority, is_done, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [row.id, row.user_id, row.title, row.due_date, row.priority, row.is_done ? 1 : 0, row.created_at]
        );
        return;
      } catch {
        // Fallback below
      }
    }
    const existing = (await this.getTodos(row.user_id)).filter((t) => t.id !== row.id);
    await this.replaceTodos(row.user_id, [row, ...existing]);
  }

  async deleteTodo(userId: string, id: string): Promise<void> {
    if (!userId) return;
    const db = await this.getDb();
    if (db) {
      try {
        await db.run('DELETE FROM todos WHERE user_id = ? AND id = ?', [userId, id]);
        return;
      } catch {
        // Fallback below
      }
    }
    const next = (await this.getTodos(userId)).filter((t) => t.id !== id);
    await this.replaceTodos(userId, next);
  }

  // ---------- Account-Partitioned Notes Cache ----------

  async getNotes(userId: string): Promise<SqliteNoteRow[]> {
    if (!userId) return [];
    const db = await this.getDb();
    if (db) {
      try {
        const res = await db.query(
          'SELECT id, user_id, folder, payload, updated_ms FROM notes WHERE user_id = ? ORDER BY updated_ms DESC',
          [userId]
        );
        return (res.values || []).map((r: any) => ({
          id: String(r.id),
          user_id: String(r.user_id),
          folder: String(r.folder),
          payload: String(r.payload),
          updated_ms: Number(r.updated_ms) || 0,
        }));
      } catch {
        // Fallback below
      }
    }
    try {
      const raw = localStorage.getItem(this.webKey('notes', userId));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async upsertNote(row: SqliteNoteRow): Promise<void> {
    if (!row.user_id) return;
    const db = await this.getDb();
    if (db) {
      try {
        await db.run(
          'INSERT OR REPLACE INTO notes (id, user_id, folder, payload, updated_ms) VALUES (?, ?, ?, ?, ?)',
          [row.id, row.user_id, row.folder, row.payload, row.updated_ms]
        );
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      const next = (await this.getNotes(row.user_id)).filter((n) => n.id !== row.id);
      localStorage.setItem(this.webKey('notes', row.user_id), JSON.stringify([row, ...next]));
    } catch {
      // Ignore quota errors
    }
  }

  async deleteNote(userId: string, noteId: string): Promise<void> {
    if (!userId) return;
    const db = await this.getDb();
    if (db) {
      try {
        await db.run('DELETE FROM notes WHERE user_id = ? AND id = ?', [userId, noteId]);
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      const next = (await this.getNotes(userId)).filter((n) => n.id !== noteId);
      localStorage.setItem(this.webKey('notes', userId), JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }

  // ---------- Game Best Scores (Mind Refresh) ----------

  async getBestScore(scope: string, game: string): Promise<number | null> {
    const db = await this.getDb();
    if (db) {
      try {
        const res = await db.query(
          'SELECT best_score FROM game_scores WHERE scope = ? AND game = ? LIMIT 1',
          [scope, game]
        );
        return res.values?.length ? Number(res.values[0].best_score) : null;
      } catch {
        // Fallback below
      }
    }
    try {
      const raw = localStorage.getItem(this.webKey('score', scope, game));
      if (raw === null) return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    } catch {
      return null;
    }
  }

  async recordScore(
    scope: string,
    game: string,
    score: number,
    lowerIsBetter = true
  ): Promise<number> {
    const current = await this.getBestScore(scope, game);
    const isBetter =
      current === null || (lowerIsBetter ? score < current : score > current);
    const best = isBetter ? score : current;
    if (isBetter) {
      const db = await this.getDb();
      if (db) {
        try {
          await db.run(
            'INSERT OR REPLACE INTO game_scores (scope, game, best_score, updated_at) VALUES (?, ?, ?, ?)',
            [scope, game, best, Date.now()]
          );
          return best;
        } catch {
          // Fallback below
        }
      }
      try {
        localStorage.setItem(this.webKey('score', scope, game), String(best));
      } catch {
        // Ignore quota errors
      }
    }
    return best;
  }

  // ---------- Utility Hub History (local SQLite only, never Supabase) ----------

  async getUtilityHistory(
    scope: string,
    tool?: SqliteUtilityRow['tool']
  ): Promise<SqliteUtilityRow[]> {
    const db = await this.getDb();
    if (db) {
      try {
        const res = tool
          ? await db.query(
              'SELECT id, scope, tool, title, content, meta, created_at FROM utility_history WHERE scope = ? AND tool = ? ORDER BY created_at DESC LIMIT 50',
              [scope, tool]
            )
          : await db.query(
              'SELECT id, scope, tool, title, content, meta, created_at FROM utility_history WHERE scope = ? ORDER BY created_at DESC LIMIT 100',
              [scope]
            );
        return (res.values || []).map((r: any) => ({
          id: String(r.id),
          scope: String(r.scope),
          tool: r.tool as SqliteUtilityRow['tool'],
          title: String(r.title),
          content: String(r.content),
          meta: r.meta ? String(r.meta) : null,
          created_at: Number(r.created_at) || 0,
        }));
      } catch {
        // Fallback below
      }
    }
    try {
      const raw = localStorage.getItem(this.webKey('util', scope));
      const parsed: SqliteUtilityRow[] = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(parsed) ? parsed : [];
      return (tool ? list.filter((r) => r.tool === tool) : list).slice(0, 50);
    } catch {
      return [];
    }
  }

  async addUtilityHistory(row: Omit<SqliteUtilityRow, 'id' | 'created_at'>): Promise<SqliteUtilityRow> {
    const full: SqliteUtilityRow = {
      ...row,
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      created_at: Date.now(),
    };
    const db = await this.getDb();
    if (db) {
      try {
        await db.run(
          'INSERT INTO utility_history (id, scope, tool, title, content, meta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [full.id, full.scope, full.tool, full.title, full.content, full.meta, full.created_at]
        );
        return full;
      } catch {
        // Fallback below
      }
    }
    try {
      const existing = await this.getUtilityHistory(row.scope);
      localStorage.setItem(
        this.webKey('util', row.scope),
        JSON.stringify([full, ...existing].slice(0, 80))
      );
    } catch {
      // Ignore quota errors
    }
    return full;
  }

  async deleteUtilityHistory(scope: string, id: string): Promise<void> {
    const db = await this.getDb();
    if (db) {
      try {
        await db.run('DELETE FROM utility_history WHERE scope = ? AND id = ?', [scope, id]);
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      const next = (await this.getUtilityHistory(scope)).filter((r) => r.id !== id);
      localStorage.setItem(this.webKey('util', scope), JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  async clearUtilityHistory(scope: string, tool?: SqliteUtilityRow['tool']): Promise<void> {
    const db = await this.getDb();
    if (db) {
      try {
        if (tool) {
          await db.run('DELETE FROM utility_history WHERE scope = ? AND tool = ?', [scope, tool]);
        } else {
          await db.run('DELETE FROM utility_history WHERE scope = ?', [scope]);
        }
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      if (tool) {
        const next = (await this.getUtilityHistory(scope)).filter((r) => r.tool !== tool);
        localStorage.setItem(this.webKey('util', scope), JSON.stringify(next));
      } else {
        localStorage.removeItem(this.webKey('util', scope));
      }
    } catch {
      // Ignore storage errors
    }
  }

  // ---------- Strict Account Cleanup on Logout ----------

  async clearUserData(userId: string): Promise<void> {
    if (!userId) return;
    const scope = `account:${userId}`;
    const db = await this.getDb();
    if (db) {
      try {
        await db.run('DELETE FROM todos WHERE user_id = ?', [userId]);
        await db.run('DELETE FROM notes WHERE user_id = ?', [userId]);
        await db.run('DELETE FROM kv_store WHERE scope = ?', [scope]);
        await db.run('DELETE FROM game_scores WHERE scope = ?', [scope]);
        await db.run('DELETE FROM utility_history WHERE scope = ?', [scope]);
      } catch {
        // Proceed to web cleanup
      }
    }
    try {
      const prefixes = [
        this.webKey('todos', userId),
        this.webKey('notes', userId),
        this.webKey('util', scope),
        `sl:todos:${userId}`,
        `sl:sql:kv:${scope}:`,
        `sl:sql:score:${scope}:`,
      ];
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (prefixes.some((p) => k === p || k.startsWith(p))) toRemove.push(k);
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // Ignore storage errors
    }
  }
}
