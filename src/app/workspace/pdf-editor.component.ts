import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SqliteService, SqliteUtilityRow } from '../core/storage/sqlite.service';
import { AuthService } from '../services/auth.service';

type PdfTool = 'text' | 'replace' | 'whiteout' | 'highlight' | 'draw' | 'stamp';

interface PdfAnnotation {
  id: string;
  pageIndex: number;
  type: PdfTool;
  x: number; // normalized 0..1
  y: number; // normalized 0..1 (top-left origin)
  w: number;
  h: number;
  text?: string;
  fontSize?: number; // in PDF points approx
  color: string;
  bgColor?: string;
  bold?: boolean;
  points?: { x: number; y: number }[];
  imageDataUrl?: string;
}

@Component({
  standalone: true,
  selector: 'sl-pdf-editor',
  imports: [CommonModule, FormsModule],
  template: `
    <main class="pdf-page">
      <header class="pdf-top">
        <div class="title-row">
          <h1 class="page-title">
            <span class="material-icons">edit_document</span>
            PDF Editor
          </h1>
          <span class="local-pill">
            <span class="material-icons">storage</span>
            Offline · Local SQLite
          </span>
        </div>
        <p class="page-sub">
          Add text, update/replace text (Whiteout + Replace), highlight, draw, redact, and sign PDFs directly on your device.
        </p>
      </header>

      <!-- Open PDF -->
      <section class="card" *ngIf="!pdfLoaded">
        <div class="drop-zone">
          <span class="material-icons">picture_as_pdf</span>
          <p>Choose any PDF file to view, annotate, update text, sign, and export cleanly — zero server upload.</p>
          <label class="btn primary file-btn">
            <span class="material-icons">upload_file</span>Open PDF File
            <input type="file" accept="application/pdf" (change)="onPdfSelected($event)" hidden />
          </label>
        </div>
        <p class="err-msg" *ngIf="loadError">{{ loadError }}</p>
      </section>

      <ng-container *ngIf="pdfLoaded">
        <!-- Toolbar -->
        <section class="card toolbar-card">
          <div class="tool-row">
            <button type="button" class="tool-btn" [class.active]="tool === 'text'" (click)="tool = 'text'" title="Add text">
              <span class="material-icons">title</span>Add Text
            </button>
            <button type="button" class="tool-btn" [class.active]="tool === 'replace'" (click)="tool = 'replace'" title="Cover old text & type new text">
              <span class="material-icons">find_replace</span>Replace Text
            </button>
            <button type="button" class="tool-btn" [class.active]="tool === 'whiteout'" (click)="tool = 'whiteout'" title="Cover / Redact area">
              <span class="material-icons">crop_square</span>Whiteout
            </button>
            <button type="button" class="tool-btn" [class.active]="tool === 'highlight'" (click)="tool = 'highlight'" title="Highlight box">
              <span class="material-icons">highlight</span>Highlight
            </button>
            <button type="button" class="tool-btn" [class.active]="tool === 'draw'" (click)="tool = 'draw'" title="Freehand pen">
              <span class="material-icons">draw</span>Draw
            </button>
            <button type="button" class="tool-btn" (click)="openSigModal()" title="Draw signature & stamp">
              <span class="material-icons">gesture</span>Sign
            </button>
            <label class="tool-btn file-label" title="Stamp image/logo">
              <span class="material-icons">image</span>Image
              <input type="file" accept="image/png,image/jpeg" (change)="onStampImage($event)" hidden />
            </label>
          </div>

          <div class="opts-row">
            <label class="mini-opt" *ngIf="tool === 'text' || tool === 'replace'">
              Text
              <input type="text" [(ngModel)]="draftText" placeholder="Type text to place…" />
            </label>
            <label class="mini-opt sm" *ngIf="tool === 'text' || tool === 'replace'">
              Size
              <input type="number" min="8" max="72" [(ngModel)]="draftSize" />
            </label>
            <label class="mini-opt xs" *ngIf="tool === 'text' || tool === 'replace' || tool === 'draw' || tool === 'highlight'">
              Color
              <input type="color" [(ngModel)]="draftColor" />
            </label>
            <label class="mini-opt xs" *ngIf="tool === 'replace' || tool === 'whiteout'">
              Cover
              <input type="color" [(ngModel)]="draftCoverColor" />
            </label>
            <label class="chk" *ngIf="tool === 'text' || tool === 'replace'">
              <input type="checkbox" [(ngModel)]="draftBold" /> Bold
            </label>
          </div>

          <div class="action-row">
            <div class="pager">
              <button type="button" class="btn ghost sm" [disabled]="pageIndex <= 0" (click)="goPage(-1)">
                <span class="material-icons">chevron_left</span>
              </button>
              <span class="page-ind">Page {{ pageIndex + 1 }} / {{ activePageOrder.length }}</span>
              <button type="button" class="btn ghost sm" [disabled]="pageIndex >= activePageOrder.length - 1" (click)="goPage(1)">
                <span class="material-icons">chevron_right</span>
              </button>
            </div>

            <div class="right-acts">
              <button type="button" class="btn ghost sm" (click)="rotateCurrentPage()" title="Rotate page 90°">
                <span class="material-icons">rotate_right</span>
              </button>
              <button type="button" class="btn ghost sm" [disabled]="activePageOrder.length <= 1" (click)="deleteCurrentPage()" title="Delete page">
                <span class="material-icons">delete_outline</span>
              </button>
              <button type="button" class="btn ghost sm" [disabled]="!pageAnnotations.length" (click)="undoLast()">
                <span class="material-icons">undo</span>Undo
              </button>
              <label class="btn ghost sm file-label-dark">
                <span class="material-icons">folder_open</span>Open
                <input type="file" accept="application/pdf" (change)="onPdfSelected($event)" hidden />
              </label>
              <button type="button" class="btn primary sm" [disabled]="exporting" (click)="exportPdf()">
                <span class="material-icons">download</span>{{ exporting ? 'Exporting…' : 'Export PDF' }}
              </button>
            </div>
          </div>

          <p class="hint-line">{{ toolHint }}</p>
        </section>

        <!-- Interactive Page Canvas -->
        <section class="canvas-shell">
          <div class="stage" #stageEl>
            <canvas #pdfCanvas></canvas>
            <canvas
              #overlayCanvas
              class="overlay-canvas"
              [class.crosshair]="tool !== 'stamp'"
              (pointerdown)="onPointerDown($event)"
              (pointermove)="onPointerMove($event)"
              (pointerup)="onPointerUp($event)"
              (pointercancel)="onPointerUp($event)"
            ></canvas>
          </div>
        </section>

        <!-- Annotations on current page (easy delete/edit) -->
        <section class="card ann-card" *ngIf="pageAnnotations.length">
          <div class="hist-head">
            <h3>Edits on Page {{ pageIndex + 1 }} ({{ pageAnnotations.length }})</h3>
            <button type="button" class="link-btn" (click)="clearPageAnnotations()">Clear page edits</button>
          </div>
          <div class="hist-item" *ngFor="let a of pageAnnotations; let i = index">
            <div class="ann-info">
              <strong>{{ i + 1 }}. {{ a.type | titlecase }}</strong>
              <input
                *ngIf="a.type === 'text' || a.type === 'replace'"
                type="text"
                class="inline-edit"
                [(ngModel)]="a.text"
                (ngModelChange)="redrawOverlay()"
              />
              <small *ngIf="a.type !== 'text' && a.type !== 'replace'">Applied at ({{ (a.x * 100) | number : '1.0-0' }}%, {{ (a.y * 100) | number : '1.0-0' }}%)</small>
            </div>
            <button type="button" class="icon-del" (click)="removeAnnotation(a.id)" aria-label="Remove edit">
              <span class="material-icons">delete_outline</span>
            </button>
          </div>
        </section>
      </ng-container>

      <!-- Signature Pad Modal -->
      <div class="modal-bg" *ngIf="sigModalOpen" (click)="sigModalOpen = false">
        <div class="modal-card" (click)="$event.stopPropagation()">
          <h3>Draw Your Signature</h3>
          <p class="muted">Draw below using your finger or mouse, then tap Place Signature on the PDF.</p>
          <canvas
            #sigCanvas
            width="420"
            height="170"
            class="sig-canvas"
            (pointerdown)="sigDown($event)"
            (pointermove)="sigMove($event)"
            (pointerup)="sigUp()"
            (pointerleave)="sigUp()"
          ></canvas>
          <div class="btn-row">
            <button type="button" class="btn ghost sm" (click)="clearSigPad()">Clear</button>
            <button type="button" class="btn ghost sm" (click)="sigModalOpen = false">Cancel</button>
            <button type="button" class="btn primary sm" (click)="confirmSignature()">Use Signature</button>
          </div>
        </div>
      </div>

      <!-- History -->
      <section class="card hist-card" *ngIf="history.length">
        <div class="hist-head">
          <h3>Recent Edited PDFs (Local SQLite)</h3>
          <button type="button" class="link-btn" (click)="clearHistory()">Clear all</button>
        </div>
        <div class="hist-item" *ngFor="let h of history">
          <div>
            <strong>{{ h.title }}</strong>
            <small>{{ h.content }} · {{ h.created_at | date : 'd MMM, h:mm a' }}</small>
          </div>
          <button type="button" class="icon-del" (click)="deleteHistory(h.id)" aria-label="Delete">
            <span class="material-icons">delete_outline</span>
          </button>
        </div>
      </section>

      <div class="toast-bar" *ngIf="toast">{{ toast }}</div>
    </main>
  `,
  styles: [
    `
      :host { display: block; }
      .pdf-page {
        max-width: 1100px; margin: 0 auto; padding: clamp(14px, 3vw, 28px);
        color: var(--ink, #0f172a); box-sizing: border-box;
      }
      .pdf-top { margin-bottom: 14px; }
      .title-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
      .page-title {
        display: flex; align-items: center; gap: 10px; margin: 0;
        font-size: clamp(22px, 3vw, 30px); font-weight: 800; letter-spacing: -0.02em;
      }
      .page-title .material-icons { color: var(--accent, #4f46e5); font-size: 28px; }
      .local-pill {
        display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px;
        border-radius: 999px; font-size: 11.5px; font-weight: 700;
        background: rgba(16, 185, 129, 0.14); color: #047857;
      }
      .local-pill .material-icons { font-size: 15px; }
      :host-context([data-theme='dark']) .local-pill { color: #6ee7b7; }
      .page-sub { margin: 4px 0 0; font-size: 14px; color: var(--muted, #475569); }

      .card {
        background: var(--surface, #fff); border: 1px solid var(--edge, #e2e8f0);
        border-radius: 18px; padding: clamp(12px, 2.5vw, 18px); margin-bottom: 14px;
      }
      .drop-zone {
        padding: 36px 16px; border-radius: 14px; border: 1.5px dashed var(--edge, #cbd5e1);
        background: var(--bg, #f8fafc); text-align: center; display: grid; gap: 12px; justify-items: center;
      }
      .drop-zone > .material-icons { font-size: 44px; color: #e11d48; }
      .drop-zone p { margin: 0; font-size: 14px; color: var(--muted, #475569); max-width: 50ch; }
      .err-msg { color: #be123c; font-size: 13px; font-weight: 600; margin: 10px 0 0; text-align: center; }

      .toolbar-card { display: grid; gap: 10px; }
      .tool-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .tool-btn {
        display: inline-flex; align-items: center; gap: 5px;
        width: auto !important; margin: 0 !important; min-height: 38px; padding: 0 12px;
        border-radius: 10px; border: 1px solid var(--edge, #e2e8f0); background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a); font: 700 12.5px var(--sl-font, Inter, system-ui, sans-serif);
        cursor: pointer; text-decoration: none; white-space: nowrap;
      }
      .tool-btn .material-icons { font-size: 18px; color: var(--accent, #4f46e5); }
      .tool-btn.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
      .tool-btn.active .material-icons { color: #fff; }

      .opts-row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; }
      .mini-opt { display: grid; gap: 3px; font-size: 11.5px; font-weight: 700; color: var(--muted, #475569); flex: 1; min-width: 150px; }
      .mini-opt.sm { flex: 0 0 80px; min-width: 72px; }
      .mini-opt.xs { flex: 0 0 60px; min-width: 56px; }
      .mini-opt input[type='text'], .mini-opt input[type='number'], .inline-edit {
        width: 100%; box-sizing: border-box; min-height: 38px; padding: 6px 10px;
        border-radius: 9px; border: 1px solid var(--edge, #cbd5e1);
        background: var(--bg, #f8fafc); color: var(--ink, #0f172a); font: 600 13.5px var(--sl-font, Inter, system-ui, sans-serif);
      }
      .mini-opt input[type='color'] { width: 100%; height: 38px; padding: 2px; border-radius: 9px; border: 1px solid var(--edge, #cbd5e1); background: var(--bg, #f8fafc); cursor: pointer; }
      label.chk { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; min-height: 38px; cursor: pointer; }

      .action-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding-top: 8px; border-top: 1px solid var(--edge, #e2e8f0); }
      .pager { display: flex; align-items: center; gap: 6px; }
      .page-ind { font-size: 13px; font-weight: 700; min-width: 96px; text-align: center; }
      .right-acts { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .hint-line { margin: 0; font-size: 12.5px; color: var(--accent, #4f46e5); font-weight: 600; }

      .canvas-shell {
        display: grid; place-items: center; padding: 12px; margin-bottom: 14px;
        border-radius: 16px; background: var(--bg, #e2e8f0); border: 1px solid var(--edge, #cbd5e1); overflow: auto;
      }
      .stage { position: relative; display: inline-block; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.16); background: #fff; touch-action: none; max-width: 100%; }
      .stage canvas { display: block; max-width: 100%; height: auto; }
      .overlay-canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; }
      .overlay-canvas.crosshair { cursor: crosshair; }

      .btn {
        display: inline-flex; align-items: center; justify-content: center; gap: 5px;
        width: auto !important; min-height: 40px; margin: 0 !important; padding: 0 14px;
        border-radius: 10px; border: 1px solid transparent; font: 700 13px var(--sl-font, Inter, system-ui, sans-serif);
        cursor: pointer; text-decoration: none;
      }
      .btn.sm { min-height: 36px; padding: 0 10px; font-size: 12.5px; }
      .btn .material-icons { font-size: 18px; }
      .btn.primary { background: #4f46e5; color: #fff; }
      .btn.ghost { background: var(--bg, #f8fafc); color: var(--ink, #0f172a); border-color: var(--edge, #cbd5e1); }
      .btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .file-btn { color: #fff !important; }
      .file-label-dark { color: var(--ink, #0f172a) !important; }
      .btn-row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }

      .hist-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
      .hist-head h3 { margin: 0; font-size: 14.5px; }
      .hist-item {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 9px 12px; border-radius: 10px; border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc); margin-bottom: 6px;
      }
      .ann-info { flex: 1; display: grid; gap: 4px; }
      .ann-info strong { font-size: 13px; }
      .hist-item small { font-size: 12px; color: var(--muted, #64748b); }
      .link-btn { width: auto !important; min-height: 28px !important; padding: 0 6px !important; margin: 0 !important; background: none !important; border: none !important; color: #4f46e5; font-size: 12px; font-weight: 700; cursor: pointer; }
      .icon-del { width: 32px !important; height: 32px; min-height: 32px !important; padding: 0 !important; margin: 0 !important; border-radius: 8px; border: none; background: rgba(225,29,72,0.1); color: #be123c; display: grid; place-items: center; cursor: pointer; }
      .icon-del .material-icons { font-size: 17px; }

      .modal-bg { position: fixed; inset: 0; background: rgba(15,23,42,0.6); z-index: 600; display: grid; place-items: center; padding: 16px; }
      .modal-card { background: var(--surface, #fff); border-radius: 16px; padding: 18px; width: min(460px, 100%); display: grid; gap: 10px; box-sizing: border-box; }
      .modal-card h3 { margin: 0; }
      .muted { margin: 0; font-size: 13px; color: var(--muted, #64748b); }
      .sig-canvas { width: 100%; height: 170px; border-radius: 10px; border: 1.5px dashed var(--edge, #cbd5e1); background: #fff; touch-action: none; cursor: crosshair; }

      .toast-bar {
        position: fixed; bottom: 84px; left: 50%; transform: translateX(-50%);
        padding: 10px 18px; border-radius: 999px; background: #0f172a; color: #fff;
        font-size: 13px; font-weight: 700; z-index: 700; box-shadow: 0 8px 24px rgba(0,0,0,0.25);
      }
    `,
  ],
})
export class PdfEditorComponent implements OnInit, OnDestroy {
  private sqlite = inject(SqliteService);
  private auth = inject(AuthService);

  @ViewChild('pdfCanvas') pdfCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('overlayCanvas') overlayCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('sigCanvas') sigCanvasRef?: ElementRef<HTMLCanvasElement>;

  private get scope(): string {
    const id = this.auth.currentUserValue?.id;
    return id ? `account:${id}` : 'public';
  }

  pdfLoaded = false;
  loadError = '';
  fileName = 'document';
  private pdfBytes: ArrayBuffer | null = null;
  private pdfjsDoc: any = null;
  activePageOrder: number[] = [];
  pageRotations: Record<number, number> = {};
  pageIndex = 0;

  tool: PdfTool = 'replace';
  draftText = 'Updated text';
  draftSize = 14;
  draftColor = '#0f172a';
  draftCoverColor = '#ffffff';
  draftBold = false;
  private pendingStampUrl: string | null = null;

  annotations: PdfAnnotation[] = [];
  private drawing = false;
  private startX = 0;
  private startY = 0;
  private curRect: { x: number; y: number; w: number; h: number } | null = null;
  private curPoints: { x: number; y: number }[] = [];
  private sigDrawing = false;
  sigModalOpen = false;

  exporting = false;
  history: SqliteUtilityRow[] = [];
  toast = '';
  private toastTimer: number | null = null;

  get currentOriginalPage(): number {
    return this.activePageOrder[this.pageIndex] ?? 0;
  }

  get pageAnnotations(): PdfAnnotation[] {
    return this.annotations.filter((a) => a.pageIndex === this.currentOriginalPage);
  }

  get toolHint(): string {
    switch (this.tool) {
      case 'text':
        return 'Tap anywhere on the page to place the new text.';
      case 'replace':
        return 'Drag a box over existing text to cover it and type replacement text on top.';
      case 'whiteout':
        return 'Drag a box to whiteout / redact any area on the page.';
      case 'highlight':
        return 'Drag a box to highlight text or a region.';
      case 'draw':
        return 'Draw freehand directly on the page with your mouse or finger.';
      case 'stamp':
        return 'Tap anywhere on the page to place your signature or image.';
    }
  }

  async ngOnInit() {
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'pdf');
  }

  ngOnDestroy() {
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
  }

  private showToast(msg: string) {
    this.toast = msg;
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toast = ''), 2400);
  }

  async onPdfSelected(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.loadError = '';
    this.fileName = file.name.replace(/\.pdf$/i, '') || 'document';
    try {
      const buf = await file.arrayBuffer();
      this.pdfBytes = buf.slice(0);
      const raw: any = await import('pdfjs-dist');
      const pdfjsLib: any = raw?.getDocument ? raw : raw?.default || raw;
      if (pdfjsLib?.GlobalWorkerOptions) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = `${window.location.origin}/assets/pdfjs/pdf.worker.min.js`;
      }
      try {
        const task = pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) });
        this.pdfjsDoc = await task.promise;
      } catch (workerErr: any) {
        if (workerErr?.name === 'PasswordException') throw workerErr;
        // Fallback without web worker (handles strict WebView / offline MIME quirks)
        const task = pdfjsLib.getDocument({
          data: new Uint8Array(buf.slice(0)),
          disableWorker: true,
        });
        this.pdfjsDoc = await task.promise;
      }
      this.activePageOrder = Array.from({ length: this.pdfjsDoc.numPages }, (_, i) => i);
      this.pageRotations = {};
      this.annotations = [];
      this.pageIndex = 0;
      this.pdfLoaded = true;
      setTimeout(() => void this.renderCurrentPage());
    } catch (err: any) {
      console.error('[PdfEditor] open failed:', err);
      this.loadError =
        err?.name === 'PasswordException'
          ? 'This PDF is password-protected. Please unlock it first and try again.'
          : `Could not open PDF (${err?.message || 'invalid or unsupported file'}).`;
    }
    (e.target as HTMLInputElement).value = '';
  }

  async renderCurrentPage() {
    if (!this.pdfjsDoc) return;
    const pdfCanvas = this.pdfCanvasRef?.nativeElement;
    const overlay = this.overlayCanvasRef?.nativeElement;
    if (!pdfCanvas || !overlay) return;

    const origIdx = this.currentOriginalPage;
    const page = await this.pdfjsDoc.getPage(origIdx + 1);
    const extraRot = this.pageRotations[origIdx] || 0;
    const baseVp = page.getViewport({ scale: 1, rotation: (page.rotate || 0) + extraRot });
    const targetWidth = Math.min(920, Math.max(600, baseVp.width * 1.4));
    const scale = targetWidth / baseVp.width;
    const vp = page.getViewport({ scale, rotation: (page.rotate || 0) + extraRot });

    pdfCanvas.width = Math.round(vp.width);
    pdfCanvas.height = Math.round(vp.height);
    overlay.width = pdfCanvas.width;
    overlay.height = pdfCanvas.height;

    await page.render({ canvasContext: pdfCanvas.getContext('2d')!, viewport: vp }).promise;
    this.redrawOverlay();
  }

  goPage(delta: number) {
    const next = this.pageIndex + delta;
    if (next < 0 || next >= this.activePageOrder.length) return;
    this.pageIndex = next;
    void this.renderCurrentPage();
  }

  rotateCurrentPage() {
    const orig = this.currentOriginalPage;
    this.pageRotations[orig] = ((this.pageRotations[orig] || 0) + 90) % 360;
    void this.renderCurrentPage();
  }

  deleteCurrentPage() {
    if (this.activePageOrder.length <= 1) return;
    const removed = this.activePageOrder[this.pageIndex];
    this.activePageOrder = this.activePageOrder.filter((_, i) => i !== this.pageIndex);
    this.annotations = this.annotations.filter((a) => a.pageIndex !== removed);
    if (this.pageIndex >= this.activePageOrder.length) this.pageIndex = this.activePageOrder.length - 1;
    void this.renderCurrentPage();
    this.showToast('Page removed from export');
  }

  undoLast() {
    const orig = this.currentOriginalPage;
    for (let i = this.annotations.length - 1; i >= 0; i--) {
      if (this.annotations[i].pageIndex === orig) {
        this.annotations.splice(i, 1);
        this.redrawOverlay();
        return;
      }
    }
  }

  removeAnnotation(id: string) {
    this.annotations = this.annotations.filter((a) => a.id !== id);
    this.redrawOverlay();
  }

  clearPageAnnotations() {
    this.annotations = this.annotations.filter((a) => a.pageIndex !== this.currentOriginalPage);
    this.redrawOverlay();
  }

  // ---------- Pointer Drawing ----------
  private normPos(e: PointerEvent): { x: number; y: number } {
    const canvas = this.overlayCanvasRef!.nativeElement;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  }

  onPointerDown(e: PointerEvent) {
    const p = this.normPos(e);
    if (this.tool === 'text') {
      const txt = this.draftText.trim() || 'Text';
      this.annotations.push({
        id: crypto.randomUUID(),
        pageIndex: this.currentOriginalPage,
        type: 'text',
        x: p.x,
        y: p.y,
        w: 0.25,
        h: 0.04,
        text: txt,
        fontSize: this.draftSize,
        color: this.draftColor,
        bold: this.draftBold,
      });
      this.redrawOverlay();
      return;
    }
    if (this.tool === 'stamp' && this.pendingStampUrl) {
      this.annotations.push({
        id: crypto.randomUUID(),
        pageIndex: this.currentOriginalPage,
        type: 'stamp',
        x: Math.max(0, p.x - 0.12),
        y: Math.max(0, p.y - 0.05),
        w: 0.24,
        h: 0.1,
        color: '#000000',
        imageDataUrl: this.pendingStampUrl,
      });
      this.redrawOverlay();
      this.showToast('Placed on page — tap again or switch tool');
      return;
    }

    this.drawing = true;
    this.startX = p.x;
    this.startY = p.y;
    if (this.tool === 'draw') {
      this.curPoints = [p];
    } else {
      this.curRect = { x: p.x, y: p.y, w: 0, h: 0 };
    }
  }

  onPointerMove(e: PointerEvent) {
    if (!this.drawing) return;
    const p = this.normPos(e);
    if (this.tool === 'draw') {
      this.curPoints.push(p);
    } else {
      this.curRect = {
        x: Math.min(this.startX, p.x),
        y: Math.min(this.startY, p.y),
        w: Math.abs(p.x - this.startX),
        h: Math.abs(p.y - this.startY),
      };
    }
    this.redrawOverlay();
  }

  onPointerUp(_e: PointerEvent) {
    if (!this.drawing) return;
    this.drawing = false;
    if (this.tool === 'draw' && this.curPoints.length > 1) {
      this.annotations.push({
        id: crypto.randomUUID(),
        pageIndex: this.currentOriginalPage,
        type: 'draw',
        x: this.curPoints[0].x,
        y: this.curPoints[0].y,
        w: 0,
        h: 0,
        color: this.draftColor,
        points: [...this.curPoints],
      });
    } else if (this.curRect && this.curRect.w > 0.01 && this.curRect.h > 0.008) {
      this.annotations.push({
        id: crypto.randomUUID(),
        pageIndex: this.currentOriginalPage,
        type: this.tool,
        ...this.curRect,
        text: this.tool === 'replace' ? this.draftText.trim() || 'Updated text' : undefined,
        fontSize: this.draftSize,
        color: this.tool === 'highlight' ? '#facc15' : this.draftColor,
        bgColor: this.draftCoverColor,
        bold: this.draftBold,
      });
    }
    this.curRect = null;
    this.curPoints = [];
    this.redrawOverlay();
  }

  redrawOverlay() {
    const canvas = this.overlayCanvasRef?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    for (const a of this.pageAnnotations) {
      this.drawAnnotation(ctx, a, W, H);
    }

    // Live drag preview
    if (this.curRect) {
      ctx.save();
      ctx.fillStyle =
        this.tool === 'highlight' ? 'rgba(250, 204, 21, 0.35)' : this.draftCoverColor;
      ctx.strokeStyle = '#4f46e5';
      ctx.lineWidth = 2;
      ctx.fillRect(this.curRect.x * W, this.curRect.y * H, this.curRect.w * W, this.curRect.h * H);
      ctx.strokeRect(this.curRect.x * W, this.curRect.y * H, this.curRect.w * W, this.curRect.h * H);
      ctx.restore();
    }
    if (this.curPoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = this.draftColor;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.curPoints[0].x * W, this.curPoints[0].y * H);
      for (const pt of this.curPoints.slice(1)) ctx.lineTo(pt.x * W, pt.y * H);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawAnnotation(ctx: CanvasRenderingContext2D, a: PdfAnnotation, W: number, H: number) {
    ctx.save();
    const x = a.x * W;
    const y = a.y * H;
    const w = a.w * W;
    const h = a.h * H;
    const scalePx = W / 600;
    const fs = Math.max(10, (a.fontSize || 14) * scalePx);

    if (a.type === 'whiteout' || a.type === 'replace') {
      ctx.fillStyle = a.bgColor || '#ffffff';
      ctx.fillRect(x, y, w, h);
    }
    if (a.type === 'highlight') {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.38)';
      ctx.fillRect(x, y, w, h);
    }
    if ((a.type === 'text' || a.type === 'replace') && a.text) {
      ctx.fillStyle = a.color || '#0f172a';
      ctx.font = `${a.bold ? '700' : '500'} ${fs}px Helvetica, Arial, sans-serif`;
      ctx.textBaseline = a.type === 'replace' ? 'middle' : 'top';
      ctx.fillText(a.text, x + (a.type === 'replace' ? 4 : 0), a.type === 'replace' ? y + h / 2 : y);
    }
    if (a.type === 'draw' && a.points?.length) {
      ctx.strokeStyle = a.color || '#0f172a';
      ctx.lineWidth = Math.max(2, 2.5 * scalePx);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.points[0].x * W, a.points[0].y * H);
      for (const pt of a.points.slice(1)) ctx.lineTo(pt.x * W, pt.y * H);
      ctx.stroke();
    }
    if (a.type === 'stamp' && a.imageDataUrl) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, x, y, w, h);
      img.src = a.imageDataUrl;
    }
    ctx.restore();
  }

  // ---------- Signature & Image Stamp ----------
  openSigModal() {
    this.sigModalOpen = true;
    setTimeout(() => this.clearSigPad());
  }

  clearSigPad() {
    const c = this.sigCanvasRef?.nativeElement;
    if (!c) return;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
  }

  sigDown(e: PointerEvent) {
    const c = this.sigCanvasRef?.nativeElement;
    if (!c) return;
    this.sigDrawing = true;
    const r = c.getBoundingClientRect();
    const ctx = c.getContext('2d')!;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
  }

  sigMove(e: PointerEvent) {
    if (!this.sigDrawing) return;
    const c = this.sigCanvasRef?.nativeElement;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const ctx = c.getContext('2d')!;
    ctx.lineTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
    ctx.stroke();
  }

  sigUp() {
    this.sigDrawing = false;
  }

  confirmSignature() {
    const c = this.sigCanvasRef?.nativeElement;
    if (!c) return;
    this.pendingStampUrl = c.toDataURL('image/png');
    this.sigModalOpen = false;
    this.tool = 'stamp';
    this.showToast('Tap anywhere on the PDF to place your signature');
  }

  onStampImage(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.pendingStampUrl = String(reader.result);
      this.tool = 'stamp';
      this.showToast('Tap anywhere on the PDF to stamp the image');
    };
    reader.readAsDataURL(file);
  }

  // ---------- Export PDF via pdf-lib ----------
  private hexToRgb(hex: string) {
    const clean = (hex || '#000000').replace('#', '');
    const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
    return {
      r: ((n >> 16) & 255) / 255,
      g: ((n >> 8) & 255) / 255,
      b: (n & 255) / 255,
    };
  }

  async exportPdf() {
    if (!this.pdfBytes || this.exporting) return;
    this.exporting = true;
    try {
      const { PDFDocument, StandardFonts, degrees, rgb } = await import('pdf-lib');
      const src = await PDFDocument.load(this.pdfBytes.slice(0));
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.Helvetica);
      const fontBold = await out.embedFont(StandardFonts.HelveticaBold);

      for (const origIdx of this.activePageOrder) {
        const [page] = await out.copyPages(src, [origIdx]);
        out.addPage(page);
        const extraRot = this.pageRotations[origIdx] || 0;
        if (extraRot) {
          page.setRotation(degrees((page.getRotation().angle + extraRot) % 360));
        }

        const { width: pW, height: pH } = page.getSize();
        const anns = this.annotations.filter((a) => a.pageIndex === origIdx);
        for (const a of anns) {
          if (a.type === 'whiteout' || a.type === 'replace') {
            const bg = this.hexToRgb(a.bgColor || '#ffffff');
            page.drawRectangle({
              x: a.x * pW,
              y: pH - (a.y + a.h) * pH,
              width: a.w * pW,
              height: a.h * pH,
              color: rgb(bg.r, bg.g, bg.b),
            });
          }
          if (a.type === 'highlight') {
            page.drawRectangle({
              x: a.x * pW,
              y: pH - (a.y + a.h) * pH,
              width: a.w * pW,
              height: a.h * pH,
              color: rgb(0.98, 0.8, 0.08),
              opacity: 0.35,
            });
          }
          if ((a.type === 'text' || a.type === 'replace') && a.text) {
            const col = this.hexToRgb(a.color || '#0f172a');
            const size = a.fontSize || 14;
            const yText =
              a.type === 'replace'
                ? pH - (a.y + a.h / 2) * pH - size * 0.35
                : pH - a.y * pH - size;
            page.drawText(a.text, {
              x: a.x * pW + (a.type === 'replace' ? 3 : 0),
              y: yText,
              size,
              font: a.bold ? fontBold : font,
              color: rgb(col.r, col.g, col.b),
            });
          }
          if (a.type === 'draw' && a.points && a.points.length > 1) {
            const col = this.hexToRgb(a.color || '#0f172a');
            for (let i = 1; i < a.points.length; i++) {
              const p1 = a.points[i - 1];
              const p2 = a.points[i];
              page.drawLine({
                start: { x: p1.x * pW, y: pH - p1.y * pH },
                end: { x: p2.x * pW, y: pH - p2.y * pH },
                thickness: 2,
                color: rgb(col.r, col.g, col.b),
              });
            }
          }
          if (a.type === 'stamp' && a.imageDataUrl) {
            const bytes = await (await fetch(a.imageDataUrl)).arrayBuffer();
            const isPng = a.imageDataUrl.startsWith('data:image/png');
            const embedded = isPng ? await out.embedPng(bytes) : await out.embedJpg(bytes);
            page.drawImage(embedded, {
              x: a.x * pW,
              y: pH - (a.y + a.h) * pH,
              width: a.w * pW,
              height: a.h * pH,
            });
          }
        }
      }

      const savedBytes = await out.save();
      const blob = new Blob(
        [savedBytes.buffer.slice(savedBytes.byteOffset, savedBytes.byteOffset + savedBytes.byteLength) as ArrayBuffer],
        { type: 'application/pdf' }
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${this.fileName}-edited.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2500);

      await this.sqlite.addUtilityHistory({
        scope: this.scope,
        tool: 'pdf',
        title: `${this.fileName}-edited.pdf`,
        content: `${this.activePageOrder.length} page(s) · ${this.annotations.length} edit(s)`,
        meta: 'editor',
      });
      this.history = await this.sqlite.getUtilityHistory(this.scope, 'pdf');
      this.showToast('Edited PDF exported locally');
    } catch {
      this.showToast('Export failed — check text characters or image format');
    } finally {
      this.exporting = false;
    }
  }

  async deleteHistory(id: string) {
    await this.sqlite.deleteUtilityHistory(this.scope, id);
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'pdf');
  }

  async clearHistory() {
    await this.sqlite.clearUtilityHistory(this.scope, 'pdf');
    this.history = [];
    this.showToast('History cleared');
  }
}
