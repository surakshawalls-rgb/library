import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SqliteService, SqliteUtilityRow } from '../core/storage/sqlite.service';
import { AuthService } from '../services/auth.service';
import { DictCategory, DictEntry, OFFLINE_DICT } from './dictionary-data';

const DICT_CACHE_NAME = 'suraksha-dict-v1';

// Module-level memory caches (instant 0ms across route switches).
let enHiCache: Record<string, string> | null = null;
let enHiKeys: string[] = [];
let enHiPromise: Promise<Record<string, string>> | null = null;

let fullJsonCache: Record<string, string> | null = null;
let fullJsonKeys: string[] = [];
let fullJsonPromise: Promise<Record<string, string>> | null = null;

async function fetchCachedJson<T>(url: string, forceRefresh = false): Promise<T> {
  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(DICT_CACHE_NAME);
      if (!forceRefresh) {
        const hit = await cache.match(url);
        if (hit) {
          return (await hit.json()) as T;
        }
      }
      const res = await fetch(url, forceRefresh ? { cache: 'reload' } : undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      void cache.put(url, res.clone()).catch(() => {});
      return (await res.json()) as T;
    }
  } catch {
    // Fall through to direct fetch when Cache API is blocked/unavailable.
  }
  const res = await fetch(url, forceRefresh ? { cache: 'reload' } : undefined);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function loadEnHiIndex(forceRefresh = false): Promise<Record<string, string>> {
  if (enHiCache && !forceRefresh) return enHiCache;
  if (!enHiPromise || forceRefresh) {
    enHiPromise = fetchCachedJson<Record<string, string>>(
      '/disctionary/en-hi-index.json',
      forceRefresh
    )
      .then((data) => {
        enHiCache = data;
        enHiKeys = Object.keys(data);
        return data;
      })
      .catch((err) => {
        enHiPromise = null;
        throw err;
      });
  }
  return enHiPromise;
}

async function loadFullDictionaryJson(forceRefresh = false): Promise<Record<string, string>> {
  if (fullJsonCache && !forceRefresh) return fullJsonCache;
  if (!fullJsonPromise || forceRefresh) {
    fullJsonPromise = fetchCachedJson<Record<string, string>>(
      '/disctionary/dictionary.json',
      forceRefresh
    )
      .then((data) => {
        fullJsonCache = data;
        fullJsonKeys = Object.keys(data);
        return data;
      })
      .catch((err) => {
        fullJsonPromise = null;
        throw err;
      });
  }
  return fullJsonPromise;
}

function splitEnHi(packed: string): { hi: string; pos: string } {
  const bar = packed.lastIndexOf('|');
  if (bar === -1) return { hi: packed, pos: '' };
  return { hi: packed.slice(0, bar), pos: packed.slice(bar + 1) };
}

interface DisplayWord extends DictEntry {
  source: 'en-hi' | 'custom' | 'csv' | 'json';
  fullDef?: string;
}

@Component({
  standalone: true,
  selector: 'sl-dictionary',
  imports: [CommonModule, FormsModule],
  template: `
    <main class="dict-page">
      <header class="top">
        <div class="title-row">
          <h1 class="page-title"><span class="material-icons">translate</span>English–Hindi Dictionary</h1>
          <button
            type="button"
            class="refresh-btn"
            [disabled]="enHiLoading || jsonLoading"
            (click)="refreshDictionaries()"
            title="Refresh offline dictionary cache"
            aria-label="Refresh offline dictionary cache"
          >
            <span class="material-icons" [class.spin]="enHiLoading || jsonLoading">refresh</span>
          </button>
        </div>
      </header>

      <!-- Word of the Day -->
      <section class="wotd" *ngIf="!query.trim() && view === 'all' && wordOfDay">
        <small>Word of the Day</small>
        <div class="wotd-row">
          <div>
            <h2>{{ wordOfDay.en | titlecase }} <span class="pos">{{ wordOfDay.pos }}</span></h2>
            <strong class="hi">{{ wordOfDay.hi }} <small>({{ wordOfDay.tr }})</small></strong>
          </div>
          <button type="button" class="speak-btn" (click)="speak(wordOfDay.en)" aria-label="Pronounce">
            <span class="material-icons">volume_up</span>
          </button>
        </div>
        <p>{{ wordOfDay.def }}</p>
        <p class="ex">“{{ wordOfDay.ex }}”</p>
      </section>

      <!-- Search + Filters -->
      <section class="card search-card">
        <div class="search-row">
          <span class="material-icons s-icon">search</span>
          <input
            type="search"
            [(ngModel)]="query"
            (ngModelChange)="onSearchChange($event)"
            placeholder="Search English (102k+), हिंदी (64k+), or Hinglish…"
          />
          <button *ngIf="query" type="button" class="clr-btn" (click)="onSearchChange(''); query = ''" aria-label="Clear search">×</button>
        </div>

        <p class="json-status" *ngIf="enHiLoading || jsonLoading">
          <span class="material-icons spin">autorenew</span>
          {{
            enHiLoading && jsonLoading
              ? 'Caching English–Hindi (64k+) & Full Dictionary (102k+) locally…'
              : enHiLoading
                ? 'Loading & caching English–Hindi dictionary (64,886 words)…'
                : 'Loading & caching full English definitions (102,217 words)…'
          }}
        </p>
        <p class="json-status err" *ngIf="loadError">{{ loadError }}</p>

        <div class="view-tabs">
          <button type="button" [class.active]="view === 'all'" (click)="view = 'all'">All Words</button>
          <button type="button" [class.active]="view === 'saved'" (click)="view = 'saved'">
            Saved ({{ savedSet.size }})
          </button>
          <button type="button" [class.active]="view === 'add'" (click)="view = 'add'">+ Add Word</button>
        </div>

        <div class="chip-row" *ngIf="view === 'all' && !query.trim()">
          <button type="button" class="chip" [class.active]="cat === 'all'" (click)="cat = 'all'">All</button>
          <button type="button" class="chip" [class.active]="cat === 'exam'" (click)="cat = 'exam'">Exam</button>
          <button type="button" class="chip" [class.active]="cat === 'polity'" (click)="cat = 'polity'">Polity</button>
          <button type="button" class="chip" [class.active]="cat === 'science'" (click)="cat = 'science'">Science</button>
          <button type="button" class="chip" [class.active]="cat === 'daily'" (click)="cat = 'daily'">Daily</button>
          <button type="button" class="chip" [class.active]="cat === 'verb'" (click)="cat = 'verb'">Verbs</button>
          <button type="button" class="chip" [class.active]="cat === 'adj'" (click)="cat = 'adj'">Adjectives</button>
        </div>
      </section>

      <!-- Add Custom Word Form -->
      <section class="card" *ngIf="view === 'add'">
        <h3 class="form-h">Add Personal Word (Saved Offline in SQLite)</h3>
        <form class="add-form" (ngSubmit)="addCustomWord()">
          <div class="grid-2">
            <label>English Word *<input required [(ngModel)]="newEn" name="en" placeholder="e.g. tenacity" /></label>
            <label>Hindi Meaning *<input required [(ngModel)]="newHi" name="hi" placeholder="e.g. दृढ़ता / हठ" /></label>
          </div>
          <div class="grid-2">
            <label>Transliteration (optional)<input [(ngModel)]="newTr" name="tr" placeholder="e.g. dridhata" /></label>
            <label>Part of Speech
              <select [(ngModel)]="newPos" name="pos">
                <option value="n.">Noun (n.)</option>
                <option value="v.">Verb (v.)</option>
                <option value="adj.">Adjective (adj.)</option>
                <option value="adv.">Adverb (adv.)</option>
              </select>
            </label>
          </div>
          <label>English Definition<input [(ngModel)]="newDef" name="def" placeholder="Short meaning…" /></label>
          <label>Example Sentence<input [(ngModel)]="newEx" name="ex" placeholder="Use it in a sentence…" /></label>
          <button type="submit" class="btn primary" [disabled]="!newEn.trim() || !newHi.trim()">
            <span class="material-icons">save</span>Save Word Locally
          </button>
        </form>
      </section>

      <!-- Entries List -->
      <section class="entries" *ngIf="view !== 'add'">
        <p class="empty" *ngIf="!displayEntries.length && !enHiLoading && !jsonLoading">
          {{ view === 'saved' ? 'No bookmarked words yet. Tap the star icon on any word!' : 'No matching words found. Try adding it under “+ Add Word”!' }}
        </p>

        <article class="word-card" *ngFor="let w of displayEntries">
          <div class="word-head">
            <div>
              <h3>
                {{ w.en | titlecase }}
                <span class="pos-pill" *ngIf="w.pos">{{ w.pos }}</span>
                <span class="src-pill" [class.json]="w.source === 'json'" [class.csv]="w.source === 'csv'">
                  {{
                    w.source === 'json'
                      ? 'English Def'
                      : w.source === 'csv'
                        ? 'EN–HI Full'
                        : w.source === 'custom'
                          ? 'My Word'
                          : 'EN–HI'
                  }}
                </span>
              </h3>
              <strong class="hi-main" *ngIf="w.hi">
                {{ w.hi }} <span class="tr" *ngIf="w.tr">({{ w.tr }})</span>
              </strong>
            </div>
            <div class="word-acts">
              <button type="button" class="ico-btn" (click)="speak(w.en)" title="Listen" aria-label="Pronounce word">
                <span class="material-icons">volume_up</span>
              </button>
              <button type="button" class="ico-btn" [class.starred]="savedSet.has(w.en.toLowerCase())" (click)="toggleBookmark(w)" title="Bookmark" aria-label="Bookmark word">
                <span class="material-icons">{{ savedSet.has(w.en.toLowerCase()) ? 'star' : 'star_border' }}</span>
              </button>
            </div>
          </div>
          <p class="def" *ngIf="w.def">{{ w.def }}</p>
          <p class="ex-line" *ngIf="w.ex"><em>“{{ w.ex }}”</em></p>
          <details class="full-def" *ngIf="w.fullDef && w.source !== 'json'">
            <summary>Full English definition</summary>
            <p>{{ w.fullDef }}</p>
          </details>
          <p class="def json-def" *ngIf="w.source === 'json' && w.fullDef">{{ w.fullDef }}</p>
        </article>
      </section>

      <div class="toast-bar" *ngIf="toast">{{ toast }}</div>
    </main>
  `,
  styles: [
    `
      :host { display: block; }
      .dict-page { max-width: 880px; margin: 0 auto; padding: clamp(14px, 3vw, 28px); color: var(--ink, #0f172a); box-sizing: border-box; }
      .top { margin-bottom: 14px; }
      .title-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
      .page-title { display: flex; align-items: center; gap: 10px; margin: 0; font-size: clamp(22px, 3vw, 30px); font-weight: 800; letter-spacing: -0.02em; }
      .page-title .material-icons { color: #4f46e5; font-size: 28px; }
      .refresh-btn {
        width: 38px !important;
        height: 38px;
        min-height: 38px !important;
        padding: 0 !important;
        margin: 0 !important;
        border-radius: 50%;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--surface, #fff);
        color: var(--accent, #4f46e5);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
      }
      .refresh-btn:hover:not(:disabled) {
        background: var(--tint, #eef2ff);
        border-color: #4f46e5;
      }
      .refresh-btn:disabled {
        opacity: 0.6;
        cursor: wait;
      }
      .refresh-btn .material-icons {
        font-size: 20px;
      }

      .wotd {
        padding: 18px 20px; border-radius: 18px; margin-bottom: 14px; color: #fff;
        background: linear-gradient(135deg, #0f172a 0%, #312e81 60%, #4f46e5 100%);
      }
      .wotd > small { text-transform: uppercase; letter-spacing: 0.08em; font-size: 11px; font-weight: 700; color: #fde68a; }
      .wotd-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 6px; }
      .wotd h2 { margin: 0; font-size: 24px; color: #fff; }
      .wotd .pos { font-size: 13px; font-weight: 600; color: #c7d2fe; }
      .wotd .hi { display: block; font-size: 18px; color: #fde68a; margin-top: 2px; }
      .wotd .hi small { font-size: 13px; font-weight: 500; color: #e0e7ff; }
      .wotd p { margin: 8px 0 0; font-size: 14px; color: #e0e7ff; }
      .wotd .ex { font-style: italic; opacity: 0.9; font-size: 13.5px; }
      .speak-btn { width: 40px !important; height: 40px; min-height: 40px; padding: 0 !important; margin: 0 !important; border-radius: 50%; border: 1px solid rgba(255,255,255,0.25); background: rgba(255,255,255,0.14); color: #fff; display: grid; place-items: center; cursor: pointer; flex-shrink: 0; }

      .card { background: var(--surface, #fff); border: 1px solid var(--edge, #e2e8f0); border-radius: 16px; padding: 14px; margin-bottom: 14px; }
      .search-row { display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 12px; border: 1.5px solid var(--edge, #cbd5e1); background: var(--bg, #f8fafc); margin-bottom: 10px; }
      .search-row:focus-within { border-color: #4f46e5; }
      .s-icon { color: #4f46e5; font-size: 22px; }
      .search-row input { flex: 1; border: none !important; background: transparent !important; min-height: 46px; font: 600 14.5px var(--sl-font, Inter, system-ui, sans-serif); color: var(--ink, #0f172a); outline: none !important; box-shadow: none !important; }
      .clr-btn { width: 28px !important; height: 28px; min-height: 28px !important; padding: 0 !important; margin: 0 !important; border: none; background: transparent; color: var(--muted, #64748b); font-size: 20px; cursor: pointer; }

      .json-status { display: flex; align-items: center; gap: 6px; margin: 0 0 10px; font-size: 12.5px; font-weight: 600; color: var(--accent, #4f46e5); }
      .json-status.err { color: #be123c; }
      .json-status .material-icons { font-size: 16px; }
      .spin { animation: spin 1s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }

      .view-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
      .view-tabs button { width: auto !important; margin: 0 !important; min-height: 36px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--edge, #e2e8f0); background: var(--bg, #f8fafc); color: var(--ink, #0f172a); font-size: 12.5px; font-weight: 700; cursor: pointer; }
      .view-tabs button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
      .chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .chip { width: auto !important; margin: 0 !important; min-height: 30px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--edge, #e2e8f0); background: var(--bg, #f8fafc); color: var(--muted, #475569); font-size: 12px; font-weight: 700; cursor: pointer; }
      .chip.active { background: var(--tint, #eef2ff); border-color: #4f46e5; color: #4f46e5; }

      .form-h { margin: 0 0 12px; font-size: 15.5px; }
      .add-form { display: grid; gap: 10px; }
      .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      label { display: grid; gap: 4px; font-size: 12.5px; font-weight: 700; color: var(--muted, #475569); }
      .add-form input, .add-form select { width: 100%; box-sizing: border-box; min-height: 42px; padding: 8px 11px; border-radius: 10px; border: 1px solid var(--edge, #cbd5e1); background: var(--bg, #f8fafc); color: var(--ink, #0f172a); font: 600 14px var(--sl-font, Inter, system-ui, sans-serif); }
      .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: auto !important; margin: 0 !important; min-height: 42px; padding: 0 16px; border-radius: 10px; border: none; font: 700 13.5px var(--sl-font, Inter, system-ui, sans-serif); cursor: pointer; justify-self: start; }
      .btn.primary { background: #4f46e5; color: #fff; }

      .entries { display: grid; gap: 10px; }
      .word-card { background: var(--surface, #fff); border: 1px solid var(--edge, #e2e8f0); border-radius: 14px; padding: 14px 16px; }
      .word-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
      .word-head h3 { margin: 0; font-size: 17px; display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .pos-pill { font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: var(--tint, #eef2ff); color: #4f46e5; }
      .src-pill { font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: rgba(16,185,129,0.14); color: #047857; }
      .src-pill.csv { background: rgba(245,158,11,0.16); color: #b45309; }
      .src-pill.json { background: rgba(59,130,246,0.14); color: #1d4ed8; }
      :host-context([data-theme='dark']) .src-pill { color: #6ee7b7; }
      :host-context([data-theme='dark']) .src-pill.csv { color: #fcd34d; }
      :host-context([data-theme='dark']) .src-pill.json { color: #93c5fd; }
      .hi-main { display: block; font-size: 16px; color: #b45309; margin-top: 3px; }
      :host-context([data-theme='dark']) .hi-main { color: #fcd34d; }
      .tr { font-size: 12.5px; font-weight: 500; color: var(--muted, #64748b); }
      .word-acts { display: flex; gap: 4px; flex-shrink: 0; }
      .ico-btn { width: 34px !important; height: 34px; min-height: 34px !important; padding: 0 !important; margin: 0 !important; border-radius: 9px; border: 1px solid var(--edge, #e2e8f0); background: var(--bg, #f8fafc); color: var(--muted, #64748b); display: grid; place-items: center; cursor: pointer; }
      .ico-btn .material-icons { font-size: 18px; }
      .ico-btn.starred { color: #f59e0b; border-color: rgba(245,158,11,0.4); background: rgba(245,158,11,0.12); }
      .def { margin: 8px 0 3px; font-size: 13.5px; color: var(--ink, #0f172a); line-height: 1.5; }
      .json-def { white-space: pre-line; max-height: 260px; overflow-y: auto; }
      .full-def { margin-top: 8px; padding-top: 6px; border-top: 1px dashed var(--edge, #e2e8f0); }
      .full-def summary { cursor: pointer; font-size: 12px; font-weight: 700; color: var(--accent, #4f46e5); }
      .full-def p { margin: 6px 0 0; font-size: 13px; color: var(--muted, #475569); line-height: 1.5; white-space: pre-line; }
      .ex-line { margin: 0; font-size: 13px; color: var(--muted, #64748b); }
      .empty { text-align: center; padding: 24px; color: var(--muted, #64748b); font-size: 14px; }
      .toast-bar { position: fixed; bottom: 84px; left: 50%; transform: translateX(-50%); padding: 10px 18px; border-radius: 999px; background: #0f172a; color: #fff; font-size: 13px; font-weight: 700; z-index: 500; }

      @media (max-width: 600px) {
        .grid-2 { grid-template-columns: 1fr; }
      }
    `,
  ],
})
export class DictionaryComponent implements OnInit {
  private sqlite = inject(SqliteService);
  private auth = inject(AuthService);

  private get scope(): string {
    return this.auth.currentUserValue?.id ? `account:${this.auth.currentUserValue.id}` : 'public';
  }

  query = '';
  cat: 'all' | DictCategory = 'all';
  view: 'all' | 'saved' | 'add' = 'all';

  enHiLoaded = !!enHiCache;
  enHiLoading = false;

  jsonLoaded = !!fullJsonCache;
  jsonLoading = false;
  loadError = '';

  private csvMatches: DisplayWord[] = [];
  private jsonMatches: DisplayWord[] = [];

  customEntries: DictEntry[] = [];
  savedRows: SqliteUtilityRow[] = [];
  savedSet = new Set<string>();

  newEn = '';
  newHi = '';
  newTr = '';
  newPos = 'n.';
  newDef = '';
  newEx = '';
  toast = '';

  get allEntries(): DisplayWord[] {
    return [
      ...this.customEntries.map((e) => ({ ...e, source: 'custom' as const })),
      ...OFFLINE_DICT.map((e) => ({ ...e, source: 'en-hi' as const })),
    ];
  }

  get wordOfDay(): DictEntry {
    const rich = OFFLINE_DICT.filter((e) => !!e.def);
    const pool = rich.length ? rich : OFFLINE_DICT;
    const idx = Math.floor(Date.now() / 86400000) % pool.length;
    return pool[idx];
  }

  get displayEntries(): DisplayWord[] {
    const q = this.query.trim().toLowerCase();

    if (this.view === 'saved') {
      const builtMap = new Map(this.allEntries.map((e) => [e.en.toLowerCase(), e]));
      return this.savedRows
        .map((r) => {
          const k = r.title.toLowerCase();
          const hit = builtMap.get(k);
          const extraCsv = enHiCache?.[k] ? splitEnHi(enHiCache[k]) : null;
          if (hit) {
            return { ...hit, fullDef: fullJsonCache?.[k] };
          }
          return {
            en: r.title,
            hi: r.meta === 'bookmark-json' ? extraCsv?.hi || '' : r.content,
            tr: '',
            pos: extraCsv?.pos || '',
            cat: 'daily' as DictCategory,
            def: r.meta === 'bookmark-json' ? r.content : '',
            ex: '',
            source: (r.meta === 'bookmark-json' ? 'json' : 'csv') as DisplayWord['source'],
            fullDef: fullJsonCache?.[k] || (r.meta === 'bookmark-json' ? r.content : undefined),
          };
        })
        .filter((w) => !q || w.en.toLowerCase().includes(q) || w.hi.toLowerCase().includes(q));
    }

    const coreHits: DisplayWord[] = this.allEntries
      .filter((w) => {
        if (!q && this.cat !== 'all' && w.cat !== this.cat) return false;
        if (!q) return true;
        return (
          w.en.toLowerCase().includes(q) ||
          w.hi.toLowerCase().includes(q) ||
          w.tr.toLowerCase().includes(q) ||
          w.def.toLowerCase().includes(q)
        );
      })
      .slice(0, 25)
      .map((w) => ({
        ...w,
        fullDef: fullJsonCache?.[w.en.toLowerCase()],
      }));

    if (!q) return coreHits;

    const merged: DisplayWord[] = [...coreHits];
    const seen = new Set(coreHits.map((w) => w.en.toLowerCase()));

    for (const c of this.csvMatches) {
      const k = c.en.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(c);
      }
    }
    for (const j of this.jsonMatches) {
      const k = j.en.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(j);
      }
    }

    // Always pin an exact English match right at the top
    const exactIdx = merged.findIndex((m) => m.en.toLowerCase() === q);
    if (exactIdx > 0) {
      const [item] = merged.splice(exactIdx, 1);
      merged.unshift(item);
    }
    return merged.slice(0, 50);
  }

  async ngOnInit() {
    await this.loadLocal();
    // Always auto-load & persist both offline dictionaries automatically
    void this.ensureEnHiLoaded(false);
    void this.ensureJsonLoaded(false);
  }

  async refreshDictionaries() {
    this.loadError = '';
    await Promise.all([this.ensureEnHiLoaded(true), this.ensureJsonLoaded(true)]);
    if (!this.loadError) this.flash('Offline dictionary refreshed');
  }

  async ensureEnHiLoaded(forceRefresh = false) {
    if ((enHiCache && !forceRefresh) || this.enHiLoading) return;
    this.enHiLoading = true;
    try {
      await loadEnHiIndex(forceRefresh);
      this.enHiLoaded = true;
      if (this.query.trim()) this.runSearch(this.query);
    } catch {
      this.loadError = 'Could not load offline English–Hindi dictionary. Tap refresh to retry.';
    } finally {
      this.enHiLoading = false;
    }
  }

  async ensureJsonLoaded(forceRefresh = false) {
    if ((fullJsonCache && !forceRefresh) || this.jsonLoading) return;
    this.jsonLoading = true;
    try {
      await loadFullDictionaryJson(forceRefresh);
      this.jsonLoaded = true;
      if (this.query.trim()) this.runSearch(this.query);
    } catch {
      this.loadError = 'Could not load full English definitions. Tap refresh to retry.';
    } finally {
      this.jsonLoading = false;
    }
  }

  onSearchChange(raw: string) {
    const q = raw.trim();
    if (q.length >= 2) {
      if (!enHiCache && !this.enHiLoading) void this.ensureEnHiLoaded();
      if (!fullJsonCache && !this.jsonLoading) void this.ensureJsonLoaded();
    }
    this.runSearch(q);
  }

  private runSearch(raw: string) {
    const q = raw.trim().toLowerCase();
    if (!q) {
      this.csvMatches = [];
      this.jsonMatches = [];
      return;
    }

    // 1. Search 64,886 English-Hindi index (English AND Devanagari Hindi!)
    if (enHiCache) {
      const exact: DisplayWord[] = [];
      const prefix: DisplayWord[] = [];
      const hindiHits: DisplayWord[] = [];
      const isDevanagari = /[\u0900-\u097F]/.test(q);

      const makeCsvWord = (k: string): DisplayWord => {
        const { hi, pos } = splitEnHi(enHiCache![k]);
        return {
          en: k,
          hi,
          tr: '',
          pos,
          cat: 'daily',
          def: '',
          ex: '',
          source: 'csv',
          fullDef: fullJsonCache?.[k],
        };
      };

      if (!isDevanagari && Object.prototype.hasOwnProperty.call(enHiCache, q)) {
        exact.push(makeCsvWord(q));
      }

      for (let i = 0; i < enHiKeys.length; i++) {
        const k = enHiKeys[i];
        if (k === q) continue;
        if (isDevanagari) {
          if (enHiCache[k].includes(raw.trim())) {
            hindiHits.push(makeCsvWord(k));
            if (hindiHits.length >= 30) break;
          }
        } else if (k.startsWith(q)) {
          prefix.push(makeCsvWord(k));
          if (prefix.length >= 25) break;
        }
      }
      this.csvMatches = [...exact, ...prefix, ...hindiHits].slice(0, 30);
    }

    // 2. Search 102,217 full English definitions (dictionary.json)
    if (fullJsonCache) {
      const exact: DisplayWord[] = [];
      const prefix: DisplayWord[] = [];
      const makeJsonWord = (k: string): DisplayWord => {
        const csvPacked = enHiCache?.[k];
        const csv = csvPacked ? splitEnHi(csvPacked) : null;
        return {
          en: k,
          hi: csv?.hi || '',
          tr: '',
          pos: csv?.pos || '',
          cat: 'daily',
          def: '',
          ex: '',
          source: csv ? 'csv' : 'json',
          fullDef: fullJsonCache![k],
        };
      };

      if (Object.prototype.hasOwnProperty.call(fullJsonCache, q)) {
        exact.push(makeJsonWord(q));
      }
      for (let i = 0; i < fullJsonKeys.length; i++) {
        const k = fullJsonKeys[i];
        if (k === q) continue;
        if (k.startsWith(q)) {
          prefix.push(makeJsonWord(k));
          if (prefix.length >= 20) break;
        }
      }
      this.jsonMatches = [...exact, ...prefix].slice(0, 25);
    }
  }

  private async loadLocal() {
    const rows = await this.sqlite.getUtilityHistory(this.scope, 'dictionary');
    this.savedRows = rows.filter((r) => r.meta === 'bookmark' || r.meta === 'bookmark-json');
    this.savedSet = new Set(this.savedRows.map((r) => r.title.toLowerCase()));
    this.customEntries = rows
      .filter((r) => r.meta === 'custom')
      .map((r) => {
        try {
          return JSON.parse(r.content) as DictEntry;
        } catch {
          return null;
        }
      })
      .filter((x): x is DictEntry => !!x);
  }

  async toggleBookmark(w: DisplayWord) {
    const key = w.en.toLowerCase();
    if (this.savedSet.has(key)) {
      const existing = this.savedRows.find((r) => r.title.toLowerCase() === key);
      if (existing) await this.sqlite.deleteUtilityHistory(this.scope, existing.id);
      this.flash('Removed bookmark');
    } else {
      await this.sqlite.addUtilityHistory({
        scope: this.scope,
        tool: 'dictionary',
        title: w.en,
        content: w.hi || (w.fullDef || '').slice(0, 300),
        meta: w.source === 'json' ? 'bookmark-json' : 'bookmark',
      });
      this.flash('Bookmarked in SQLite');
    }
    await this.loadLocal();
  }

  async addCustomWord() {
    const en = this.newEn.trim();
    const hi = this.newHi.trim();
    if (!en || !hi) return;
    const entry: DictEntry = {
      en,
      hi,
      tr: this.newTr.trim(),
      pos: this.newPos,
      cat: 'daily',
      def: this.newDef.trim(),
      ex: this.newEx.trim(),
    };
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'dictionary',
      title: en,
      content: JSON.stringify(entry),
      meta: 'custom',
    });
    this.newEn = this.newHi = this.newTr = this.newDef = this.newEx = '';
    this.view = 'all';
    await this.loadLocal();
    this.flash('Custom word saved offline');
  }

  speak(word: string) {
    try {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(word);
      u.lang = 'en-IN';
      window.speechSynthesis.speak(u);
    } catch {
      // Ignore if speech unavailable
    }
  }

  private flash(msg: string) {
    this.toast = msg;
    setTimeout(() => (this.toast = ''), 2000);
  }
}
