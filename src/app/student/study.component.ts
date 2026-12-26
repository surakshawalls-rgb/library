import { CommonModule } from '@angular/common';
import { Component, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { Schedule, indiaDay, monthDays, occurs } from './calendar';
import { DiaryStore, Note, Content, block } from './diary-store';
import { Calculator, Tape } from './engine';
import { PersonalCloudService } from './personal-cloud.service';

@Component({
  standalone: true, imports: [CommonModule, FormsModule],
  templateUrl: './study.component.html', styleUrls: ['./study.component.css']
})
export class StudyComponent implements OnInit, OnDestroy {
  auth = inject(AuthService);
  page = inject(ActivatedRoute).snapshot.data['tool'] as string;
  isPublic = inject(ActivatedRoute).snapshot.data['public'] === true;
  folders: Content['folder'][] = ['notes','archive','trash'];
  repeats: Schedule['repeat'][] = ['none','daily','weekly','monthly','yearly'];
  weekdays = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  keys = ['MC','MR','M+','M-','AC','(',')','⌫','√','x²','%','/','7','8','9','*','4','5','6','-','1','2','3','+','±','0','00','.'];
  day = indiaDay();
  folder: Content['folder'] = 'notes';
  notes: Note[] = [];
  draft?: Note;
  search = '';
  message = '';
  partition = '';
  ready = false;
  busy = false;
  history = false;
  calc!: Calculator;
  private store = new DiaryStore();
  private cloud = inject(PersonalCloudService);
  private sub?: Subscription;
  private generation = 0;

  async ngOnInit() {
    if (this.isPublic) {
      this.activatePartition('guest:local');
      return;
    }
    await this.auth.waitForInitialization();
    if (this.generation) return;
    this.sub = this.auth.currentUser$.subscribe(user => {
      if (!user) { this.generation++; this.ready = false; this.notes = []; this.draft = undefined; return; }
      this.activatePartition('account:' + user.id);
    });
  }
  private activatePartition(scope: string) {
    if (scope === this.partition) return;
    this.partition = scope;
    this.generation++;
    this.draft = undefined;
    this.notes = [];
    this.search = this.message = '';
    this.busy = this.history = false;
    this.calc = new Calculator(new Tape('sl:calc:' + scope));
    this.ready = true;
    void this.refresh();
  }
  ngOnDestroy() {
    this.generation++;
    this.sub?.unsubscribe();
    void this.store.close().catch(() => {});
  }
  async refresh() {
    const generation = this.generation;
    try {
      const localRows = await this.store.read(this.partition);
      const merged = new Map<string, Note>();
      for (const row of localRows) merged.set(row.note.id, row.note);

      if (!this.isPublic && this.auth.currentUserValue) {
        const remote = await this.cloud.loadNotesFromCloud();
        if (remote) {
          for (const rn of remote) {
            const existing = merged.get(rn.id);
            if (!existing || rn.updated >= existing.updated) {
              merged.set(rn.id, rn);
              await this.store.write({ partition: this.partition, note: rn, pending: false }).catch(() => {});
            }
          }
        }
      }
      if (generation === this.generation) {
        this.notes = Array.from(merged.values());
      }
    } catch {
      if (generation === this.generation) this.message = 'Unable to load notes right now. Please check your device storage settings and try again.';
    }
  }
  get calendar() { return this.page === 'calendar'; }
  get days() { return monthDays(this.day); }
  get offset() { return new Date(this.days[0]).getUTCDay() + 1; }
  move(delta: number) { this.day = monthDays(this.day, delta)[0]; }
  today() { this.day = indiaDay(); }
  events(day: string) {
    return this.notes.filter(n => n.content.folder === this.folder && n.content.schedule &&
      occurs(n.content.schedule, day));
  }
  get list() {
    const text = this.search.trim().toLowerCase();
    const items = this.calendar ? this.events(this.day) : this.notes.filter(n =>
      n.content.folder === this.folder && !n.content.schedule);
    return items.filter(({content:c}) => [c.title,c.tags,...c.blocks.map(b=>b.text)].join(' ').toLowerCase().includes(text))
      .sort((a,b) => Number(b.content.pinned)-Number(a.content.pinned) ||
        (a.content.schedule?.time || '').localeCompare(b.content.schedule?.time || '') || b.updated-a.updated);
  }
  edit(note?: Note) {
    this.message = '';
    this.draft = note ? structuredClone(note) : {
      id: crypto.randomUUID(), mutation: '', updated: 0, version: 0,
      content: { format: 1, title: '', tags: '', color: '', pinned: false, folder: 'notes',
        blocks: [block()], schedule: this.calendar ? { day: this.day, time: '', repeat: 'none', state: 'scheduled' } : undefined }
    };
  }
  async save(note: Note, folder = note.content.folder) {
    if (this.busy || !note.content.title.trim()) return;
    const generation = this.generation;
    this.busy = true;
    this.message = '';
    const next: Note = { ...note, updated: Date.now(), version: note.version+1,
      content: {...note.content, folder}, mutation: crypto.randomUUID() };
    try {
      await this.store.write({partition:this.partition,note:next,pending:false}, note.mutation || undefined);
      let synced = false;
      if (!this.isPublic && this.auth.currentUserValue) {
        synced = await this.cloud.saveNoteToCloud(next);
      }
      if (generation !== this.generation) return;
      if (this.draft && next.content.schedule) this.day = next.content.schedule.day;
      this.draft = undefined;
      this.notes = [...this.notes.filter(n => n.id !== next.id), next];
      this.search = '';
      if (folder !== note.content.folder) {
        this.message = folder === 'archive' ? 'Moved to Archive.' : folder === 'trash' ? 'Moved to Trash.' : 'Restored to Notes.';
      } else {
        this.message = this.isPublic
          ? 'Saved privately on this device.'
          : synced
            ? 'Saved to your personal profile.'
            : 'Saved privately to your account on this device.';
      }
    } catch {
      if (generation === this.generation) {
        this.message = 'Could not save. Check storage or reopen the latest version before editing.';
        await this.refresh();
      }
    } finally { if (generation === this.generation) this.busy = false; }
  }
  async deleteForever(note: Note) {
    if (this.busy) return;
    const generation = this.generation;
    this.busy = true;
    try {
      await this.store.remove(this.partition, note.id).catch(() => {});
      if (!this.isPublic && this.auth.currentUserValue) {
        await this.cloud.deleteNoteFromCloud(note.id);
      }
      if (generation === this.generation) {
        this.notes = this.notes.filter(n => n.id !== note.id);
        this.message = 'Note deleted permanently.';
      }
    } finally {
      if (generation === this.generation) this.busy = false;
    }
  }
  @HostListener('window:keydown',['$event'])
  key(e: KeyboardEvent) {
    if (!this.calc || this.page !== 'calculator' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' && e.target instanceof HTMLButtonElement) return;
    const k = e.key === 'Backspace' ? '⌫' : e.key === 'Escape' ? 'AC' : e.key === 'Enter' ? '=' : e.key;
    if (this.keys.includes(k) || k === '=') { e.preventDefault(); this.calc.press(k); }
  }
  async copy() {
    try {
      await navigator.clipboard.writeText(this.calc.preview || this.calc.expression || '0');
      this.message = 'Copied';
    } catch { this.message = 'Clipboard unavailable'; }
  }
  async paste() {
    const calc = this.calc;
    try { calc.paste(await navigator.clipboard.readText()); }
    catch { this.message = 'Clipboard unavailable'; }
  }
}
