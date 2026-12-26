import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { SqliteService } from '../core/storage/sqlite.service';
import { AuthService } from '../services/auth.service';

type GameTab = 'sudoku' | 'puzzle' | 'memory';

interface SudokuPuzzle {
  size: 4 | 9;
  solution: number[][];
  givens: number[][];
}

interface MemoryCard {
  id: number;
  icon: string;
  label: string;
  flipped: boolean;
  matched: boolean;
}

const SUDOKU_4_SOLUTIONS: number[][][] = [
  [
    [1, 2, 3, 4],
    [3, 4, 1, 2],
    [2, 1, 4, 3],
    [4, 3, 2, 1],
  ],
  [
    [2, 4, 1, 3],
    [3, 1, 4, 2],
    [1, 3, 2, 4],
    [4, 2, 3, 1],
  ],
];

const SUDOKU_9_SOLUTIONS: number[][][] = [
  [
    [5, 3, 4, 6, 7, 8, 9, 1, 2],
    [6, 7, 2, 1, 9, 5, 3, 4, 8],
    [1, 9, 8, 3, 4, 2, 5, 6, 7],
    [8, 5, 9, 7, 6, 1, 4, 2, 3],
    [4, 2, 6, 8, 5, 3, 7, 9, 1],
    [7, 1, 3, 9, 2, 4, 8, 5, 6],
    [9, 6, 1, 5, 3, 7, 2, 8, 4],
    [2, 8, 7, 4, 1, 9, 6, 3, 5],
    [3, 4, 5, 2, 8, 6, 1, 7, 9],
  ],
  [
    [4, 3, 5, 2, 6, 9, 7, 8, 1],
    [6, 8, 2, 5, 7, 1, 4, 9, 3],
    [1, 9, 7, 8, 3, 4, 5, 6, 2],
    [8, 2, 6, 1, 9, 5, 3, 4, 7],
    [3, 7, 4, 6, 8, 2, 9, 1, 5],
    [9, 5, 1, 7, 4, 3, 6, 2, 8],
    [5, 1, 9, 3, 2, 6, 8, 7, 4],
    [2, 4, 8, 9, 5, 7, 1, 3, 6],
    [7, 6, 3, 4, 1, 8, 2, 5, 9],
  ],
];

const MEMORY_ICONS: { icon: string; label: string }[] = [
  { icon: 'menu_book', label: 'Book' },
  { icon: 'psychology', label: 'Focus' },
  { icon: 'school', label: 'Grad' },
  { icon: 'lightbulb', label: 'Idea' },
  { icon: 'emoji_events', label: 'Award' },
  { icon: 'rocket_launch', label: 'Rocket' },
  { icon: 'palette', label: 'Art' },
  { icon: 'music_note', label: 'Music' },
];

@Component({
  standalone: true,
  selector: 'sl-mind-refresh',
  imports: [CommonModule],
  template: `
    <main class="games-page">
      <header class="games-top">
        <h1 class="games-title">
          <span class="material-icons">extension</span>
          Mind Refresh
        </h1>
        <p class="games-sub">Short brain breaks between study sessions — Sudoku, Number Puzzle, and Memory Match.</p>
      </header>

      <nav class="game-tabs" role="tablist" aria-label="Mind refresh games">
        <button type="button" role="tab" [attr.aria-selected]="tab === 'sudoku'" [class.active]="tab === 'sudoku'" (click)="tab = 'sudoku'">
          <span class="material-icons">grid_on</span><span>Sudoku</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'puzzle'" [class.active]="tab === 'puzzle'" (click)="tab = 'puzzle'">
          <span class="material-icons">dialpad</span><span>Number Puzzle</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'memory'" [class.active]="tab === 'memory'" (click)="tab = 'memory'">
          <span class="material-icons">style</span><span>Memory Game</span>
        </button>
      </nav>

      <!-- SUDOKU -->
      <section class="card" *ngIf="tab === 'sudoku'">
        <div class="bar">
          <div class="seg">
            <button type="button" [class.active]="sudokuSize === 4" (click)="newSudoku(4)">4×4 Quick</button>
            <button type="button" [class.active]="sudokuSize === 9" (click)="newSudoku(9)">9×9 Classic</button>
          </div>
          <div class="stats">
            <span class="pill">⏱ {{ formatTime(sudokuSec) }}</span>
            <span class="pill" *ngIf="sudokuBestSec !== null">Best {{ formatTime(sudokuBestSec) }}</span>
          </div>
        </div>

        <div class="win-banner" *ngIf="sudokuWon">
          <span class="material-icons">emoji_events</span>
          Sudoku solved in {{ formatTime(sudokuSec) }}! Great focus.
        </div>

        <div class="sudoku-grid" [class.s4]="sudokuSize === 4" [class.s9]="sudokuSize === 9">
          <ng-container *ngFor="let row of sudokuBoard; let r = index">
            <button
              type="button"
              class="s-cell"
              *ngFor="let val of row; let c = index"
              [class.given]="isGiven(r, c)"
              [class.selected]="selR === r && selC === c"
              [class.peer]="isPeer(r, c)"
              [class.same]="val !== 0 && selVal === val"
              [class.err]="isError(r, c)"
              [class.box-right]="isBoxRight(c)"
              [class.box-bottom]="isBoxBottom(r)"
              (click)="selectCell(r, c)"
            >
              {{ val || '' }}
            </button>
          </ng-container>
        </div>

        <div class="num-pad" [class.p4]="sudokuSize === 4">
          <button type="button" *ngFor="let n of sudokuDigits" (click)="enterDigit(n)">{{ n }}</button>
          <button type="button" class="clear-btn" (click)="enterDigit(0)" aria-label="Erase cell">
            <span class="material-icons">backspace</span>
          </button>
        </div>

        <div class="btn-row">
          <button type="button" class="btn secondary" (click)="giveHint()" [disabled]="sudokuWon">
            <span class="material-icons">lightbulb</span>Hint
          </button>
          <button type="button" class="btn ghost" (click)="resetSudoku()">
            <span class="material-icons">replay</span>Reset
          </button>
          <button type="button" class="btn primary" (click)="newSudoku(sudokuSize)">
            <span class="material-icons">shuffle</span>New Puzzle
          </button>
        </div>
      </section>

      <!-- 15-PUZZLE NUMBER SLIDING GAME -->
      <section class="card" *ngIf="tab === 'puzzle'">
        <div class="bar">
          <div>
            <strong>15-Puzzle</strong>
            <small class="sub-inline">Tap tiles next to the empty space to arrange 1–15.</small>
          </div>
          <div class="stats">
            <span class="pill">Moves {{ puzzleMoves }}</span>
            <span class="pill">⏱ {{ formatTime(puzzleSec) }}</span>
            <span class="pill" *ngIf="puzzleBestMoves !== null">Best {{ puzzleBestMoves }}</span>
          </div>
        </div>

        <div class="win-banner" *ngIf="puzzleWon">
          <span class="material-icons">emoji_events</span>
          Completed in {{ puzzleMoves }} moves ({{ formatTime(puzzleSec) }})!
        </div>

        <div class="puzzle-grid">
          <button
            type="button"
            class="tile"
            *ngFor="let val of puzzleTiles; let i = index"
            [class.empty]="val === 0"
            [class.correct]="val !== 0 && val === i + 1"
            [disabled]="val === 0"
            (click)="moveTile(i)"
          >
            {{ val || '' }}
          </button>
        </div>

        <div class="btn-row">
          <button type="button" class="btn primary" (click)="startPuzzle()">
            <span class="material-icons">shuffle</span>Shuffle &amp; Restart
          </button>
        </div>
      </section>

      <!-- MEMORY MATCH -->
      <section class="card" *ngIf="tab === 'memory'">
        <div class="bar">
          <div class="seg">
            <button type="button" [class.active]="memPairs === 6" (click)="startMemory(6)">4×3 (6 pairs)</button>
            <button type="button" [class.active]="memPairs === 8" (click)="startMemory(8)">4×4 (8 pairs)</button>
          </div>
          <div class="stats">
            <span class="pill">Flips {{ memFlips }}</span>
            <span class="pill">{{ memMatched }}/{{ memPairs }}</span>
            <span class="pill" *ngIf="memBestFlips !== null">Best {{ memBestFlips }}</span>
          </div>
        </div>

        <div class="win-banner" *ngIf="memWon">
          <span class="material-icons">emoji_events</span>
          All {{ memPairs }} pairs matched in {{ memFlips }} flips ({{ formatTime(memSec) }})!
        </div>

        <div class="memory-grid" [class.m6]="memPairs === 6" [class.m8]="memPairs === 8">
          <button
            type="button"
            class="mem-card"
            *ngFor="let card of memCards"
            [class.open]="card.flipped || card.matched"
            [class.matched]="card.matched"
            (click)="flipCard(card)"
            [attr.aria-label]="card.flipped || card.matched ? card.label : 'Hidden card'"
          >
            <span class="material-icons" *ngIf="card.flipped || card.matched">{{ card.icon }}</span>
            <span class="qmark" *ngIf="!card.flipped && !card.matched">?</span>
          </button>
        </div>

        <div class="btn-row">
          <button type="button" class="btn primary" (click)="startMemory(memPairs)">
            <span class="material-icons">shuffle</span>New Game
          </button>
        </div>
      </section>
    </main>
  `,
  styles: [
    `
      :host { display: block; }
      .games-page {
        max-width: 820px;
        margin: 0 auto;
        padding: clamp(14px, 3vw, 32px);
        color: var(--ink, #0f172a);
        box-sizing: border-box;
      }
      .games-top { margin-bottom: 14px; }
      .games-title {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 0;
        font-size: clamp(22px, 3vw, 30px);
        font-weight: 800;
        letter-spacing: -0.02em;
      }
      .games-title .material-icons { color: var(--accent, #4f46e5); font-size: 28px; }
      .games-sub { margin: 4px 0 0; font-size: 14px; color: var(--muted, #475569); }

      .game-tabs {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
        margin-bottom: 16px;
      }
      .game-tabs button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 44px;
        padding: 8px 10px;
        border-radius: 12px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--surface, #fff);
        color: var(--muted, #475569);
        font: 700 13px var(--sl-font, Inter, system-ui, sans-serif);
        cursor: pointer;
      }
      .game-tabs button .material-icons { font-size: 18px; }
      .game-tabs button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }

      .card {
        background: var(--surface, #fff);
        border: 1px solid var(--edge, #e2e8f0);
        border-radius: 18px;
        padding: clamp(14px, 3vw, 24px);
      }
      .bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        margin-bottom: 14px;
      }
      .sub-inline { display: block; font-size: 12.5px; color: var(--muted, #64748b); }
      .seg { display: flex; gap: 6px; flex-wrap: wrap; }
      .seg button {
        width: auto !important;
        margin: 0 !important;
        min-height: 36px;
        padding: 0 12px;
        border-radius: 10px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a);
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
      }
      .seg button.active { background: #4f46e5; color: #fff; border-color: #4f46e5; }
      .stats { display: flex; gap: 6px; flex-wrap: wrap; }
      .pill {
        font-size: 12px;
        font-weight: 700;
        padding: 4px 10px;
        border-radius: 999px;
        background: var(--tint, #eef2ff);
        color: var(--accent, #4f46e5);
      }
      .win-banner {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 12px 14px;
        border-radius: 12px;
        margin-bottom: 14px;
        background: rgba(16, 185, 129, 0.14);
        border: 1px solid rgba(16, 185, 129, 0.35);
        color: #047857;
        font-weight: 700;
        font-size: 14px;
      }
      :host-context([data-theme='dark']) .win-banner { color: #6ee7b7; }
      @media (prefers-color-scheme: dark) {
        :host-context([data-theme='system']) .win-banner { color: #6ee7b7; }
      }

      /* Sudoku */
      .sudoku-grid {
        display: grid;
        margin: 0 auto 14px;
        border: 2px solid var(--ink, #0f172a);
        border-radius: 10px;
        overflow: hidden;
        width: 100%;
        max-width: 420px;
        background: var(--surface, #fff);
        gap: 0;
      }
      .sudoku-grid.s4 { grid-template-columns: repeat(4, minmax(0, 1fr)); max-width: 288px; }
      .sudoku-grid.s9 { grid-template-columns: repeat(9, minmax(0, 1fr)); }
      .s-cell {
        aspect-ratio: 1 / 1;
        width: 100%;
        min-height: 0 !important;
        min-width: 0 !important;
        margin: 0 !important;
        border-radius: 0 !important;
        border: 1px solid var(--edge, #cbd5e1);
        border-top: none;
        border-left: none;
        background: var(--surface, #fff);
        color: #4f46e5;
        font: 700 clamp(15px, 4vw, 22px) ui-monospace, monospace;
        padding: 0 !important;
        cursor: pointer;
        display: grid;
        place-items: center;
        box-shadow: none !important;
      }
      .s-cell.given { color: var(--ink, #0f172a); font-weight: 800; background: var(--bg, #f8fafc); }
      .s-cell.peer { background: var(--tint, #eef2ff); }
      .s-cell.same { background: rgba(79, 70, 229, 0.22); }
      .s-cell.selected { background: rgba(79, 70, 229, 0.34); outline: 2px solid #4f46e5; outline-offset: -2px; }
      .s-cell.err { background: rgba(225, 29, 72, 0.2); color: #be123c; }
      .s-cell.box-right { border-right: 2px solid var(--ink, #0f172a); }
      .s-cell.box-bottom { border-bottom: 2px solid var(--ink, #0f172a); }

      .num-pad {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 6px;
        max-width: 420px;
        margin: 0 auto 14px;
      }
      .num-pad.p4 { max-width: 290px; grid-template-columns: repeat(5, 1fr); }
      .puzzle-grid .tile {
        border-radius: 12px;
        min-height: 0 !important;
        padding: 0 !important;
        margin: 0 !important;
      }
      .mem-card {
        min-height: 0 !important;
        padding: 0 !important;
        margin: 0 !important;
      }
      .num-pad button {
        min-height: 44px;
        margin: 0;
        border-radius: 10px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a);
        font: 800 16px ui-monospace, monospace;
        cursor: pointer;
        display: grid;
        place-items: center;
      }
      .num-pad button:hover { border-color: #4f46e5; color: #4f46e5; }

      /* 15-Puzzle */
      .puzzle-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 8px;
        max-width: 340px;
        margin: 8px auto 16px;
      }
      .tile {
        aspect-ratio: 1 / 1;
        border-radius: 12px;
        border: 1px solid var(--edge, #cbd5e1);
        background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a);
        font: 800 clamp(18px, 5vw, 26px) ui-monospace, monospace;
        cursor: pointer;
        transition: transform 120ms ease, background 120ms ease;
      }
      .tile:active:not(:disabled) { transform: scale(0.96); }
      .tile.correct {
        border-color: rgba(16, 185, 129, 0.5);
        background: rgba(16, 185, 129, 0.14);
        color: #047857;
      }
      :host-context([data-theme='dark']) .tile.correct { color: #6ee7b7; }
      .tile.empty {
        background: transparent;
        border: 1px dashed var(--edge, #cbd5e1);
        cursor: default;
      }

      /* Memory Game */
      .memory-grid {
        display: grid;
        gap: 8px;
        max-width: 400px;
        margin: 8px auto 16px;
        grid-template-columns: repeat(4, 1fr);
      }
      .mem-card {
        aspect-ratio: 1 / 1;
        border-radius: 14px;
        border: 1px solid var(--edge, #cbd5e1);
        background: linear-gradient(135deg, #312e81 0%, #4f46e5 100%);
        color: #fff;
        display: grid;
        place-items: center;
        cursor: pointer;
        transition: transform 140ms ease, background 140ms ease;
      }
      .mem-card .qmark { font-size: 24px; font-weight: 800; opacity: 0.9; }
      .mem-card .material-icons { font-size: 30px; }
      .mem-card.open {
        background: var(--tint, #eef2ff);
        color: #4f46e5;
        border-color: #4f46e5;
      }
      .mem-card.matched {
        background: rgba(16, 185, 129, 0.15);
        color: #047857;
        border-color: rgba(16, 185, 129, 0.45);
      }
      :host-context([data-theme='dark']) .mem-card.matched { color: #6ee7b7; }

      .btn-row {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
      }
      .btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: auto !important;
        min-height: 42px;
        margin: 0 !important;
        padding: 0 16px;
        border-radius: 11px;
        border: 1px solid transparent;
        font: 700 13.5px var(--sl-font, Inter, system-ui, sans-serif);
        cursor: pointer;
      }
      .btn .material-icons { font-size: 18px; }
      .btn.primary { background: #4f46e5; color: #fff; }
      .btn.secondary { background: var(--tint, #eef2ff); color: var(--accent, #4f46e5); }
      .btn.ghost { background: var(--bg, #f8fafc); color: var(--ink, #0f172a); border-color: var(--edge, #e2e8f0); }
      .btn:disabled { opacity: 0.45; cursor: not-allowed; }

      @media (max-width: 480px) {
        .game-tabs button { flex-direction: column; gap: 2px; font-size: 11.5px; padding: 6px 4px; }
      }
    `,
  ],
})
export class MindRefreshComponent implements OnInit, OnDestroy {
  private sqlite = inject(SqliteService);
  private auth = inject(AuthService);

  tab: GameTab = 'sudoku';

  private get scoreScope(): string {
    const id = this.auth.currentUserValue?.id;
    return id ? `account:${id}` : 'public';
  }

  // Sudoku
  sudokuSize: 4 | 9 = 4;
  private puzzle!: SudokuPuzzle;
  sudokuBoard: number[][] = [];
  selR = -1;
  selC = -1;
  sudokuSec = 0;
  sudokuWon = false;
  sudokuBestSec: number | null = null;
  private sudokuTimer: number | null = null;

  // 15-Puzzle
  puzzleTiles: number[] = [];
  puzzleMoves = 0;
  puzzleSec = 0;
  puzzleWon = false;
  puzzleBestMoves: number | null = null;
  private puzzleTimer: number | null = null;

  // Memory Match
  memPairs: 6 | 8 = 6;
  memCards: MemoryCard[] = [];
  memFlips = 0;
  memMatched = 0;
  memSec = 0;
  memWon = false;
  memBestFlips: number | null = null;
  private memOpen: MemoryCard[] = [];
  private memLock = false;
  private memTimer: number | null = null;

  async ngOnInit() {
    this.newSudoku(4);
    this.startPuzzle();
    this.startMemory(6);
    this.sudokuBestSec = await this.sqlite.getBestScore(this.scoreScope, 'sudoku_4');
    this.puzzleBestMoves = await this.sqlite.getBestScore(this.scoreScope, 'puzzle_15');
    this.memBestFlips = await this.sqlite.getBestScore(this.scoreScope, 'memory_6');
  }

  ngOnDestroy() {
    if (this.sudokuTimer) window.clearInterval(this.sudokuTimer);
    if (this.puzzleTimer) window.clearInterval(this.puzzleTimer);
    if (this.memTimer) window.clearInterval(this.memTimer);
  }

  get sudokuDigits(): number[] {
    return this.sudokuSize === 4 ? [1, 2, 3, 4] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
  }

  get selVal(): number {
    if (this.selR < 0 || this.selC < 0) return 0;
    return this.sudokuBoard[this.selR]?.[this.selC] ?? 0;
  }

  // ---------- Sudoku ----------
  async newSudoku(size: 4 | 9) {
    this.sudokuSize = size;
    const pool = size === 4 ? SUDOKU_4_SOLUTIONS : SUDOKU_9_SOLUTIONS;
    const sol = pool[Math.floor(Math.random() * pool.length)];
    const keepRatio = size === 4 ? 0.52 : 0.45;
    const givens = sol.map((row) => row.map((v) => (Math.random() < keepRatio ? v : 0)));
    this.puzzle = { size, solution: sol, givens };
    this.resetSudoku();
    this.sudokuBestSec = await this.sqlite.getBestScore(this.scoreScope, `sudoku_${size}`);
  }

  resetSudoku() {
    this.sudokuBoard = this.puzzle.givens.map((r) => [...r]);
    this.selR = -1;
    this.selC = -1;
    this.sudokuSec = 0;
    this.sudokuWon = false;
    if (this.sudokuTimer) window.clearInterval(this.sudokuTimer);
    this.sudokuTimer = window.setInterval(() => {
      if (this.tab === 'sudoku' && !this.sudokuWon) this.sudokuSec += 1;
    }, 1000);
  }

  isGiven(r: number, c: number): boolean {
    return this.puzzle.givens[r][c] !== 0;
  }

  isPeer(r: number, c: number): boolean {
    if (this.selR < 0 || this.selC < 0) return false;
    const box = this.sudokuSize === 4 ? 2 : 3;
    return (
      r === this.selR ||
      c === this.selC ||
      (Math.floor(r / box) === Math.floor(this.selR / box) &&
        Math.floor(c / box) === Math.floor(this.selC / box))
    );
  }

  isBoxRight(c: number): boolean {
    const box = this.sudokuSize === 4 ? 2 : 3;
    return (c + 1) % box === 0 && c + 1 < this.sudokuSize;
  }

  isBoxBottom(r: number): boolean {
    const box = this.sudokuSize === 4 ? 2 : 3;
    return (r + 1) % box === 0 && r + 1 < this.sudokuSize;
  }

  isError(r: number, c: number): boolean {
    const v = this.sudokuBoard[r][c];
    return v !== 0 && !this.isGiven(r, c) && v !== this.puzzle.solution[r][c];
  }

  selectCell(r: number, c: number) {
    this.selR = r;
    this.selC = c;
  }

  async enterDigit(d: number) {
    if (this.sudokuWon || this.selR < 0 || this.selC < 0 || this.isGiven(this.selR, this.selC)) return;
    this.sudokuBoard[this.selR][this.selC] = d;
    if (this.checkSudokuWin()) {
      this.sudokuWon = true;
      this.sudokuBestSec = await this.sqlite.recordScore(
        this.scoreScope,
        `sudoku_${this.sudokuSize}`,
        this.sudokuSec,
        true
      );
    }
  }

  async giveHint() {
    if (this.sudokuWon) return;
    const empties: [number, number][] = [];
    for (let r = 0; r < this.sudokuSize; r++) {
      for (let c = 0; c < this.sudokuSize; c++) {
        if (this.sudokuBoard[r][c] !== this.puzzle.solution[r][c]) empties.push([r, c]);
      }
    }
    if (!empties.length) return;
    const [r, c] = empties[Math.floor(Math.random() * empties.length)];
    this.selR = r;
    this.selC = c;
    await this.enterDigit(this.puzzle.solution[r][c]);
  }

  private checkSudokuWin(): boolean {
    for (let r = 0; r < this.sudokuSize; r++) {
      for (let c = 0; c < this.sudokuSize; c++) {
        if (this.sudokuBoard[r][c] !== this.puzzle.solution[r][c]) return false;
      }
    }
    return true;
  }

  // ---------- 15-Puzzle ----------
  startPuzzle() {
    const tiles = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0];
    let emptyIdx = 15;
    let prev = -1;
    // Guaranteed solvable shuffle using 80 valid random slides
    for (let step = 0; step < 80; step++) {
      const neighbors = this.getNeighbors(emptyIdx).filter((n) => n !== prev);
      const next = neighbors[Math.floor(Math.random() * neighbors.length)];
      tiles[emptyIdx] = tiles[next];
      tiles[next] = 0;
      prev = emptyIdx;
      emptyIdx = next;
    }
    this.puzzleTiles = tiles;
    this.puzzleMoves = 0;
    this.puzzleSec = 0;
    this.puzzleWon = false;
    if (this.puzzleTimer) window.clearInterval(this.puzzleTimer);
    this.puzzleTimer = window.setInterval(() => {
      if (this.tab === 'puzzle' && !this.puzzleWon && this.puzzleMoves > 0) this.puzzleSec += 1;
    }, 1000);
  }

  private getNeighbors(idx: number): number[] {
    const r = Math.floor(idx / 4);
    const c = idx % 4;
    const list: number[] = [];
    if (r > 0) list.push(idx - 4);
    if (r < 3) list.push(idx + 4);
    if (c > 0) list.push(idx - 1);
    if (c < 3) list.push(idx + 1);
    return list;
  }

  async moveTile(idx: number) {
    if (this.puzzleWon) return;
    const emptyIdx = this.puzzleTiles.indexOf(0);
    if (!this.getNeighbors(emptyIdx).includes(idx)) return;
    const next = [...this.puzzleTiles];
    next[emptyIdx] = next[idx];
    next[idx] = 0;
    this.puzzleTiles = next;
    this.puzzleMoves += 1;
    if (next.slice(0, 15).every((v, i) => v === i + 1)) {
      this.puzzleWon = true;
      this.puzzleBestMoves = await this.sqlite.recordScore(
        this.scoreScope,
        'puzzle_15',
        this.puzzleMoves,
        true
      );
    }
  }

  // ---------- Memory Game ----------
  async startMemory(pairs: 6 | 8) {
    this.memPairs = pairs;
    const chosen = MEMORY_ICONS.slice(0, pairs);
    const deck: MemoryCard[] = [...chosen, ...chosen]
      .map((item, idx) => ({ id: idx, icon: item.icon, label: item.label, flipped: false, matched: false }))
      .sort(() => Math.random() - 0.5);
    this.memCards = deck;
    this.memOpen = [];
    this.memLock = false;
    this.memFlips = 0;
    this.memMatched = 0;
    this.memSec = 0;
    this.memWon = false;
    if (this.memTimer) window.clearInterval(this.memTimer);
    this.memTimer = window.setInterval(() => {
      if (this.tab === 'memory' && !this.memWon && this.memFlips > 0) this.memSec += 1;
    }, 1000);
    this.memBestFlips = await this.sqlite.getBestScore(this.scoreScope, `memory_${pairs}`);
  }

  flipCard(card: MemoryCard) {
    if (this.memLock || card.flipped || card.matched || this.memWon) return;
    card.flipped = true;
    this.memFlips += 1;
    this.memOpen.push(card);
    if (this.memOpen.length === 2) {
      const [a, b] = this.memOpen;
      if (a.icon === b.icon) {
        a.matched = true;
        b.matched = true;
        this.memMatched += 1;
        this.memOpen = [];
        if (this.memMatched === this.memPairs) {
          this.memWon = true;
          void this.sqlite
            .recordScore(this.scoreScope, `memory_${this.memPairs}`, this.memFlips, true)
            .then((best) => (this.memBestFlips = best));
        }
      } else {
        this.memLock = true;
        window.setTimeout(() => {
          a.flipped = false;
          b.flipped = false;
          this.memOpen = [];
          this.memLock = false;
        }, 650);
      }
    }
  }

  formatTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
}
