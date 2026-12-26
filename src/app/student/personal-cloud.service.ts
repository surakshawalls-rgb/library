import { Injectable, inject } from '@angular/core';
import { SqliteService } from '../core/storage/sqlite.service';
import { AuthService } from '../services/auth.service';
import { SupabaseService } from '../services/supabase.service';
import { Note, block } from './diary-store';

export interface TodoItem {
  id: string;
  title: string;
  due_date: string | null;
  priority: 'low' | 'normal' | 'high';
  is_done: boolean;
  created_at: string;
}

@Injectable({ providedIn: 'root' })
export class PersonalCloudService {
  private auth = inject(AuthService);
  private supabase = inject(SupabaseService);
  private sqlite = inject(SqliteService);

  private get uid(): string | null {
    return this.auth.currentUserValue?.id ?? null;
  }

  // ---------- Personal Diary & Events (strictly per user.id) ----------

  async loadNotesFromCloud(): Promise<Note[] | null> {
    const uid = this.uid;
    if (!uid) return null;
    try {
      const { data, error } = await this.supabase.supabase
        .from('user_diary_notes')
        .select('*')
        .eq('user_id', uid)
        .order('updated_ms', { ascending: false });
      if (error || !Array.isArray(data)) {
        const cached = await this.sqlite.getNotes(uid);
        return cached.length ? cached.map((r) => JSON.parse(r.payload) as Note) : null;
      }
      const mapped: Note[] = data.map((r: any) => ({
        id: r.id,
        mutation: r.id + ':' + r.version,
        version: r.version || 1,
        updated: Number(r.updated_ms) || Date.now(),
        content: {
          format: 1 as const,
          title: r.title || '',
          folder: r.folder || 'notes',
          tags: r.tags || '',
          color: r.color || '',
          pinned: !!r.pinned,
          blocks: Array.isArray(r.blocks) && r.blocks.length ? r.blocks : [block()],
          schedule: r.schedule || undefined,
        },
      }));
      for (const note of mapped) {
        void this.sqlite.upsertNote({
          id: note.id,
          user_id: uid,
          folder: note.content.folder,
          payload: JSON.stringify(note),
          updated_ms: note.updated,
        });
      }
      return mapped;
    } catch {
      const cached = await this.sqlite.getNotes(uid);
      return cached.length ? cached.map((r) => JSON.parse(r.payload) as Note) : null;
    }
  }

  async saveNoteToCloud(note: Note): Promise<boolean> {
    const uid = this.uid;
    if (!uid) return false;
    await this.sqlite.upsertNote({
      id: note.id,
      user_id: uid,
      folder: note.content.folder,
      payload: JSON.stringify(note),
      updated_ms: note.updated,
    });
    try {
      const { error } = await this.supabase.supabase.from('user_diary_notes').upsert(
        {
          id: note.id,
          user_id: uid,
          title: note.content.title,
          folder: note.content.folder,
          tags: note.content.tags || '',
          color: note.content.color || '',
          pinned: !!note.content.pinned,
          blocks: note.content.blocks,
          schedule: note.content.schedule ?? null,
          version: note.version,
          updated_ms: note.updated,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      return !error;
    } catch {
      return false;
    }
  }

  async deleteNoteFromCloud(noteId: string): Promise<boolean> {
    const uid = this.uid;
    if (!uid) return false;
    await this.sqlite.deleteNote(uid, noteId);
    try {
      const { error } = await this.supabase.supabase
        .from('user_diary_notes')
        .delete()
        .eq('id', noteId)
        .eq('user_id', uid);
      return !error;
    } catch {
      return false;
    }
  }

  // ---------- Personal To-Do List (SQLite on Android + Supabase sync) ----------

  async getTodos(): Promise<TodoItem[]> {
    const uid = this.uid;
    if (!uid) return [];
    const localRows = await this.sqlite.getTodos(uid);
    const local: TodoItem[] = localRows.map(({ user_id: _u, ...rest }) => rest);
    try {
      const { data, error } = await this.supabase.supabase
        .from('user_todos')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        const merged = new Map<string, TodoItem>();
        for (const r of data as TodoItem[]) merged.set(r.id, r);
        for (const l of local) {
          if (!merged.has(l.id)) merged.set(l.id, l);
        }
        const items = Array.from(merged.values()).sort((a, b) =>
          (b.created_at || '').localeCompare(a.created_at || '')
        );
        await this.sqlite.replaceTodos(
          uid,
          items.map((item) => ({ ...item, user_id: uid }))
        );
        return items;
      }
    } catch {
      // Offline: return SQLite / localStorage copy
    }
    return local;
  }

  async saveTodo(item: TodoItem): Promise<void> {
    const uid = this.uid;
    if (!uid) return;
    await this.sqlite.upsertTodo({ ...item, user_id: uid });
    try {
      await this.supabase.supabase.from('user_todos').upsert(
        {
          id: item.id,
          user_id: uid,
          title: item.title,
          due_date: item.due_date || null,
          priority: item.priority,
          is_done: item.is_done,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
    } catch {
      // Local SQLite copy persists immediately; retries when online.
    }
  }

  async deleteTodo(id: string): Promise<void> {
    const uid = this.uid;
    if (!uid) return;
    await this.sqlite.deleteTodo(uid, id);
    try {
      await this.supabase.supabase.from('user_todos').delete().eq('id', id).eq('user_id', uid);
    } catch {
      // Local deletion persists.
    }
  }
}
