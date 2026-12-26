import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { indiaDay } from '../student/calendar';
import { PersonalCloudService, TodoItem } from '../student/personal-cloud.service';

@Component({
  standalone: true,
  selector: 'sl-profile-todos',
  imports: [CommonModule, FormsModule],
  styleUrls: ['./pages.css'],
  template: `
    <section class="tile todo-card" id="todos">
      <div class="inbox-head">
        <div>
          <h2>My To-Do List</h2>
          <small>Private to your account · Saved with today's date automatically.</small>
        </div>
        <span class="status-pill" [ngClass]="doneCount === todos.length && todos.length ? 'active' : 'expiring'">
          {{ doneCount }} / {{ todos.length }} done
        </span>
      </div>

      <form class="todo-form" (ngSubmit)="add()">
        <input
          type="text"
          name="todoTitle"
          required
          maxlength="200"
          placeholder="Add a personal task (e.g. Revise Polity Ch. 4)…"
          [(ngModel)]="title"
        />
        <select name="todoPriority" aria-label="Priority" [(ngModel)]="priority">
          <option value="normal">Normal</option>
          <option value="high">High</option>
          <option value="low">Low</option>
        </select>
        <button type="submit" class="primary" [disabled]="!title.trim()">+ Add</button>
      </form>

      <div class="todo-filters" *ngIf="todos.length">
        <button type="button" [class.active]="filter === 'all'" (click)="filter = 'all'">All ({{ todos.length }})</button>
        <button type="button" [class.active]="filter === 'pending'" (click)="filter = 'pending'">Pending ({{ pendingCount }})</button>
        <button type="button" [class.active]="filter === 'done'" (click)="filter = 'done'">Done ({{ doneCount }})</button>
      </div>

      <p class="member-muted" *ngIf="!todos.length">No tasks yet. Add your first goal above!</p>
      <p class="member-muted" *ngIf="todos.length && !filteredTodos.length">No tasks match this filter.</p>

      <div class="todo-list" *ngIf="filteredTodos.length">
        <div class="todo-row" *ngFor="let t of filteredTodos" [class.done]="t.is_done">
          <input
            type="checkbox"
            [checked]="t.is_done"
            (change)="toggle(t)"
            [attr.aria-label]="'Mark ' + t.title + ' done'"
          />
          <div class="todo-main">
            <span class="todo-title">{{ t.title }}</span>
            <div class="todo-meta">
              <span class="prio-pill" [ngClass]="t.priority">{{ t.priority | titlecase }}</span>
              <small>Added {{ (t.due_date || t.created_at) | date : 'd MMM y' }}</small>
            </div>
          </div>
          <button
            type="button"
            class="todo-del"
            (click)="remove(t.id)"
            title="Delete task"
            aria-label="Delete task"
          >
            <span class="material-icons">delete_outline</span>
          </button>
        </div>
      </div>
    </section>
  `,
  styles: [
    `
      .todo-card small {
        margin: 2px 0 0;
        display: block;
      }
      .todo-form {
        display: grid;
        grid-template-columns: 1fr 120px auto;
        gap: 8px;
        margin: 14px 0;
        align-items: center;
      }
      .todo-form input,
      .todo-form select {
        min-height: 44px;
        padding: 9px 12px;
        border-radius: 10px;
        border: 1px solid var(--edge);
        background: var(--bg);
        color: var(--ink);
        width: 100%;
        box-sizing: border-box;
        font: inherit;
        font-size: 14px;
        margin: 0;
      }
      .todo-form button {
        margin: 0;
        min-height: 44px;
        padding: 0 16px;
        white-space: nowrap;
      }
      .todo-filters {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 10px;
      }
      .todo-filters button {
        margin: 0;
        min-height: 32px;
        padding: 4px 11px;
        font-size: 12px;
        background: var(--bg);
        color: var(--muted);
        border: 1px solid var(--edge);
      }
      .todo-filters button.active {
        background: #4f46e5;
        color: #fff;
        border-color: #4f46e5;
      }
      .todo-list {
        display: grid;
        gap: 8px;
      }
      .todo-row {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 12px;
        background: var(--bg);
        border: 1px solid var(--edge);
      }
      .todo-main {
        flex: 1;
        min-width: 0;
      }
      .todo-title {
        display: block;
        color: var(--ink);
        font-size: 14.5px;
        font-weight: 600;
        line-height: 1.4;
        word-break: break-word;
      }
      .todo-row.done .todo-title {
        text-decoration: line-through;
        color: var(--muted);
      }
      .todo-meta {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 4px;
      }
      .todo-meta small {
        margin: 0;
        font-size: 12px;
        color: var(--muted);
      }
      .prio-pill {
        font-size: 11px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--tint);
        color: var(--accent);
      }
      .prio-pill.high {
        background: rgba(225, 29, 72, 0.13);
        color: #be123c;
      }
      .prio-pill.low {
        background: rgba(16, 185, 129, 0.14);
        color: #047857;
      }
      .todo-del {
        margin: 0;
        width: 36px;
        height: 36px;
        min-height: 36px;
        padding: 0;
        display: grid;
        place-items: center;
        border-radius: 9px;
        background: rgba(225, 29, 72, 0.1);
        color: #be123c;
        flex-shrink: 0;
      }
      .todo-del .material-icons {
        font-size: 18px;
      }
      @media (max-width: 600px) {
        .todo-form {
          grid-template-columns: 1fr auto;
        }
        .todo-form input[name='todoTitle'] {
          grid-column: 1 / -1;
        }
      }
    `,
  ],
})
export class ProfileTodosComponent implements OnInit {
  private cloud = inject(PersonalCloudService);

  todos: TodoItem[] = [];
  title = '';
  priority: 'low' | 'normal' | 'high' = 'normal';
  filter: 'all' | 'pending' | 'done' = 'all';

  async ngOnInit() {
    this.todos = await this.cloud.getTodos();
  }

  get doneCount(): number {
    return this.todos.filter((t) => t.is_done).length;
  }

  get pendingCount(): number {
    return this.todos.length - this.doneCount;
  }

  get filteredTodos(): TodoItem[] {
    if (this.filter === 'pending') return this.todos.filter((t) => !t.is_done);
    if (this.filter === 'done') return this.todos.filter((t) => t.is_done);
    return this.todos;
  }

  async add() {
    const clean = this.title.trim();
    if (!clean) return;
    const item: TodoItem = {
      id: crypto.randomUUID(),
      title: clean,
      due_date: indiaDay(), // Automatically saved with date of creation (IST)
      priority: this.priority,
      is_done: false,
      created_at: new Date().toISOString(),
    };
    this.filter = 'all'; // Ensure newly added task is always visible right away
    this.todos = [item, ...this.todos];
    this.title = '';
    this.priority = 'normal';
    await this.cloud.saveTodo(item);
  }

  async toggle(item: TodoItem) {
    const updated: TodoItem = { ...item, is_done: !item.is_done };
    this.todos = this.todos.map((t) => (t.id === item.id ? updated : t));
    await this.cloud.saveTodo(updated);
  }

  async remove(id: string) {
    this.todos = this.todos.filter((t) => t.id !== id);
    await this.cloud.deleteTodo(id);
  }
}
