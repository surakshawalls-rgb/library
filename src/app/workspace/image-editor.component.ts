import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SqliteService, SqliteUtilityRow } from '../core/storage/sqlite.service';
import { AuthService } from '../services/auth.service';

type EditorTab = 'compress' | 'crop' | 'text' | 'transform';
type TextPlacement = 'strip_below' | 'bottom_overlay' | 'top_overlay' | 'center';
type ImgFormat = 'image/jpeg' | 'image/webp' | 'image/png';

@Component({
  standalone: true,
  selector: 'sl-image-editor',
  imports: [CommonModule, FormsModule],
  template: `
    <main class="img-page">
      <header class="img-top">
        <div class="title-row">
          <h1 class="page-title">
            <span class="material-icons">tune</span>
            Image Editor
          </h1>
          <span class="local-pill">
            <span class="material-icons">storage</span>
            Local SQLite · Private
          </span>
        </div>
        <p class="page-sub">
          Compress images, reduce to exact KB (SSC / UPSC / NEET forms), crop, resize, and add your name &amp; date — 100% offline.
        </p>
      </header>

      <!-- Upload Banner -->
      <section class="card upload-card" *ngIf="!loaded">
        <div class="drop-zone">
          <span class="material-icons">add_photo_alternate</span>
          <p>Choose a JPG, PNG, or WebP image (or take a photo) to edit completely on your device.</p>
          <label class="btn primary file-btn">
            <span class="material-icons">upload</span>Choose / Capture Image
            <input type="file" accept="image/*" (change)="onFileSelected($event)" hidden />
          </label>
        </div>
      </section>

      <ng-container *ngIf="loaded">
        <!-- Live Stats Bar -->
        <section class="stats-bar">
          <div class="stat-box">
            <small>Original</small>
            <strong>{{ origWidth }} × {{ origHeight }} px</strong>
            <span class="size-tag">{{ formatBytes(origBytes) }}</span>
          </div>
          <span class="arrow material-icons">arrow_forward</span>
          <div class="stat-box out">
            <small>Edited Output</small>
            <strong>{{ outWidth }} × {{ outHeight }} px</strong>
            <span class="size-tag" [class.smaller]="outBytes < origBytes">{{ formatBytes(outBytes) }}</span>
          </div>
          <label class="btn ghost sm file-btn-ghost">
            <span class="material-icons">swap_horiz</span>Change
            <input type="file" accept="image/*" (change)="onFileSelected($event)" hidden />
          </label>
        </section>

        <div class="workspace-grid">
          <!-- Preview Canvas -->
          <section class="card preview-card">
            <div class="canvas-stage">
              <canvas #previewCanvas></canvas>
              <div class="crop-overlay" *ngIf="tab === 'crop' && hasCropDiff">
                Crop preview active — click <strong>Apply Crop</strong> to trim
              </div>
            </div>
            <div class="btn-row center">
              <button type="button" class="btn secondary sm" (click)="saveHistory()">
                <span class="material-icons">save</span>Save Record
              </button>
              <button type="button" class="btn primary" (click)="downloadOutput()">
                <span class="material-icons">download</span>Download ({{ formatBytes(outBytes) }})
              </button>
            </div>
          </section>

          <!-- Controls Panel -->
          <section class="card ctrl-card">
            <nav class="ctrl-tabs" role="tablist">
              <button type="button" role="tab" [class.active]="tab === 'compress'" (click)="tab = 'compress'">
                <span class="material-icons">compress</span>Size
              </button>
              <button type="button" role="tab" [class.active]="tab === 'crop'" (click)="tab = 'crop'">
                <span class="material-icons">crop</span>Crop
              </button>
              <button type="button" role="tab" [class.active]="tab === 'text'" (click)="tab = 'text'">
                <span class="material-icons">title</span>Name
              </button>
              <button type="button" role="tab" [class.active]="tab === 'transform'" (click)="tab = 'transform'">
                <span class="material-icons">rotate_90_degrees_cw</span>Rotate
              </button>
            </nav>

            <!-- COMPRESS & REDUCE SIZE -->
            <div class="panel" *ngIf="tab === 'compress'">
              <label>
                Output Format
                <select [(ngModel)]="format" (ngModelChange)="scheduleRender()">
                  <option value="image/jpeg">JPEG (.jpg — smallest for photos)</option>
                  <option value="image/webp">WebP (.webp — crisp &amp; tiny)</option>
                  <option value="image/png">PNG (.png — lossless)</option>
                </select>
              </label>

              <label *ngIf="format !== 'image/png'">
                Quality: <strong>{{ quality }}%</strong>
                <input type="range" min="10" max="100" [(ngModel)]="quality" (ngModelChange)="scheduleRender()" />
              </label>

              <div class="dim-grid">
                <label>
                  Width (px)
                  <input type="number" min="50" max="4096" [(ngModel)]="targetW" (ngModelChange)="onWidthChange($event)" />
                </label>
                <label>
                  Height (px)
                  <input type="number" min="50" max="4096" [(ngModel)]="targetH" (ngModelChange)="onHeightChange($event)" />
                </label>
              </div>
              <label class="chk">
                <input type="checkbox" [(ngModel)]="lockAspect" /> Lock aspect ratio
              </label>

              <div class="kb-box">
                <small class="box-label">Reduce to Exact Target Size (Exam Forms)</small>
                <div class="chip-row">
                  <button type="button" class="chip" *ngFor="let kb of [20, 50, 100, 200, 500]" (click)="reduceToTargetKb(kb)" [disabled]="reducing">
                    ≤ {{ kb }} KB
                  </button>
                </div>
                <div class="kb-custom">
                  <input type="number" min="5" max="5000" [(ngModel)]="customTargetKb" placeholder="Target KB" />
                  <button type="button" class="btn primary sm" [disabled]="reducing || !customTargetKb" (click)="reduceToTargetKb(customTargetKb)">
                    {{ reducing ? 'Optimizing…' : 'Reduce' }}
                  </button>
                </div>
                <small class="status-note" *ngIf="reduceStatus">{{ reduceStatus }}</small>
              </div>
            </div>

            <!-- CROP -->
            <div class="panel" *ngIf="tab === 'crop'">
              <small class="box-label">Quick Aspect Presets</small>
              <div class="chip-row">
                <button type="button" class="chip" (click)="applyCropPreset('passport')">Passport 3.5:4.5</button>
                <button type="button" class="chip" (click)="applyCropPreset('square')">Square 1:1</button>
                <button type="button" class="chip" (click)="applyCropPreset('4:3')">4:3</button>
                <button type="button" class="chip" (click)="applyCropPreset('16:9')">16:9</button>
                <button type="button" class="chip" (click)="resetCropSliders()">Reset</button>
              </div>

              <label>Left trim: {{ cropLeft }}%
                <input type="range" min="0" max="45" [(ngModel)]="cropLeft" (ngModelChange)="scheduleRender()" />
              </label>
              <label>Right trim: {{ cropRight }}%
                <input type="range" min="0" max="45" [(ngModel)]="cropRight" (ngModelChange)="scheduleRender()" />
              </label>
              <label>Top trim: {{ cropTop }}%
                <input type="range" min="0" max="45" [(ngModel)]="cropTop" (ngModelChange)="scheduleRender()" />
              </label>
              <label>Bottom trim: {{ cropBottom }}%
                <input type="range" min="0" max="45" [(ngModel)]="cropBottom" (ngModelChange)="scheduleRender()" />
              </label>

              <div class="btn-row">
                <button type="button" class="btn primary sm" (click)="applyCropCommit()">
                  <span class="material-icons">check</span>Apply Crop
                </button>
                <button type="button" class="btn ghost sm" (click)="resetToOriginal()">
                  <span class="material-icons">restore</span>Restore Original
                </button>
              </div>
            </div>

            <!-- ADD NAME / DATE ON PHOTO -->
            <div class="panel" *ngIf="tab === 'text'">
              <label>
                Name / Line 1
                <input type="text" maxlength="80" [(ngModel)]="overlayLine1" (ngModelChange)="scheduleRender()" placeholder="e.g. RAM KUMAR" />
              </label>
              <label>
                Date / Line 2 (optional)
                <input type="text" maxlength="60" [(ngModel)]="overlayLine2" (ngModelChange)="scheduleRender()" placeholder="e.g. DOP: 27-12-2026" />
              </label>
              <label>
                Position Style
                <select [(ngModel)]="textPlacement" (ngModelChange)="scheduleRender()">
                  <option value="strip_below">White Strip Below Photo (Exam Style)</option>
                  <option value="bottom_overlay">Bottom Overlay on Image</option>
                  <option value="top_overlay">Top Overlay on Image</option>
                  <option value="center">Center Watermark</option>
                </select>
              </label>

              <div class="dim-grid">
                <label>
                  Font Size ({{ fontScale }}%)
                  <input type="range" min="50" max="200" [(ngModel)]="fontScale" (ngModelChange)="scheduleRender()" />
                </label>
                <label>
                  Text Color
                  <input type="color" [(ngModel)]="textColor" (ngModelChange)="scheduleRender()" />
                </label>
              </div>

              <div class="dim-grid" *ngIf="textPlacement !== 'center'">
                <label>
                  Background Strip Color
                  <input type="color" [(ngModel)]="stripColor" (ngModelChange)="scheduleRender()" />
                </label>
                <label class="chk" style="align-self:end; padding-bottom:8px;">
                  <input type="checkbox" [(ngModel)]="boldText" (ngModelChange)="scheduleRender()" /> Bold text
                </label>
              </div>

              <button type="button" class="btn ghost sm" (click)="clearOverlay()">Clear Text</button>
            </div>

            <!-- ROTATE & FLIP -->
            <div class="panel" *ngIf="tab === 'transform'">
              <div class="btn-row wrap">
                <button type="button" class="btn secondary" (click)="rotate(-90)">
                  <span class="material-icons">rotate_left</span>Rotate Left 90°
                </button>
                <button type="button" class="btn secondary" (click)="rotate(90)">
                  <span class="material-icons">rotate_right</span>Rotate Right 90°
                </button>
                <button type="button" class="btn ghost" (click)="flipH = !flipH; scheduleRender()">
                  <span class="material-icons">flip</span>Flip Horizontal
                </button>
                <button type="button" class="btn ghost" (click)="flipV = !flipV; scheduleRender()">
                  <span class="material-icons">flip</span>Flip Vertical
                </button>
              </div>
              <div class="btn-row" style="margin-top:12px;">
                <button type="button" class="btn ghost sm" (click)="resetToOriginal()">
                  <span class="material-icons">restore</span>Reset All Edits
                </button>
              </div>
            </div>
          </section>
        </div>
      </ng-container>

      <!-- Local History -->
      <section class="card hist-card" *ngIf="history.length">
        <div class="hist-head">
          <h3>Recent Image Exports (Local SQLite)</h3>
          <button type="button" class="link-btn" (click)="clearAllHistory()">Clear all</button>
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
      .img-page {
        max-width: 1080px;
        margin: 0 auto;
        padding: clamp(14px, 3vw, 28px);
        color: var(--ink, #0f172a);
        box-sizing: border-box;
      }
      .img-top { margin-bottom: 14px; }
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
        background: var(--surface, #fff);
        border: 1px solid var(--edge, #e2e8f0);
        border-radius: 18px;
        padding: clamp(14px, 2.5vw, 22px);
      }
      .drop-zone {
        padding: 36px 16px; border-radius: 14px; border: 1.5px dashed var(--edge, #cbd5e1);
        background: var(--bg, #f8fafc); text-align: center; display: grid; gap: 12px; justify-items: center;
      }
      .drop-zone > .material-icons { font-size: 44px; color: #4f46e5; }
      .drop-zone p { margin: 0; font-size: 14px; color: var(--muted, #475569); max-width: 48ch; }

      .stats-bar {
        display: flex; align-items: center; flex-wrap: wrap; gap: 10px;
        background: var(--surface, #fff); border: 1px solid var(--edge, #e2e8f0);
        border-radius: 14px; padding: 10px 14px; margin-bottom: 14px;
      }
      .stat-box { display: grid; gap: 1px; min-width: 110px; }
      .stat-box small { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted, #64748b); font-weight: 700; }
      .stat-box strong { font-size: 14px; }
      .size-tag { font-size: 12px; font-weight: 800; color: var(--muted, #475569); }
      .size-tag.smaller { color: #047857; }
      :host-context([data-theme='dark']) .size-tag.smaller { color: #6ee7b7; }
      .arrow { color: var(--accent, #4f46e5); }
      .stats-bar .file-btn-ghost { margin-left: auto; }

      .workspace-grid {
        display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.95fr); gap: 14px; align-items: start;
      }
      .preview-card { display: grid; gap: 12px; }
      .canvas-stage {
        position: relative; display: grid; place-items: center;
        background: var(--bg, #f1f5f9); border: 1px solid var(--edge, #e2e8f0);
        border-radius: 12px; padding: 12px; min-height: 260px; overflow: hidden;
      }
      .canvas-stage canvas { max-width: 100%; max-height: 460px; border-radius: 6px; box-shadow: 0 4px 18px rgba(0,0,0,0.12); display: block; }
      .crop-overlay {
        position: absolute; top: 8px; left: 50%; transform: translateX(-50%);
        background: rgba(15,23,42,0.82); color: #fff; padding: 4px 12px; border-radius: 999px; font-size: 11.5px; white-space: nowrap;
      }

      .ctrl-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: 14px; }
      .ctrl-tabs button {
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
        width: auto !important; margin: 0 !important; min-height: 52px; padding: 6px 4px;
        border-radius: 11px; border: 1px solid var(--edge, #e2e8f0); background: var(--bg, #f8fafc);
        color: var(--muted, #475569); font-size: 11.5px; font-weight: 700; cursor: pointer;
      }
      .ctrl-tabs button .material-icons { font-size: 19px; }
      .ctrl-tabs button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }

      .panel { display: grid; gap: 12px; }
      label { display: grid; gap: 5px; font-size: 12.5px; font-weight: 700; color: var(--muted, #475569); }
      label.chk { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink, #0f172a); cursor: pointer; }
      input[type='number'], input[type='text'], select {
        width: 100%; box-sizing: border-box; min-height: 42px; padding: 8px 11px;
        border-radius: 10px; border: 1px solid var(--edge, #cbd5e1);
        background: var(--bg, #f8fafc); color: var(--ink, #0f172a); font: 600 14px var(--sl-font, Inter, system-ui, sans-serif);
      }
      input[type='color'] { width: 100%; height: 42px; border-radius: 10px; border: 1px solid var(--edge, #cbd5e1); padding: 3px; background: var(--bg, #f8fafc); cursor: pointer; }
      input[type='range'] { width: 100%; accent-color: #4f46e5; }
      .dim-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .box-label { font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted, #64748b); }

      .kb-box { padding: 12px; border-radius: 12px; background: var(--tint, #eef2ff); border: 1px solid rgba(79,70,229,0.22); display: grid; gap: 8px; }
      .chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .chip {
        width: auto !important; margin: 0 !important; min-height: 32px; padding: 0 11px;
        border-radius: 999px; border: 1px solid var(--edge, #cbd5e1); background: var(--surface, #fff);
        color: var(--ink, #0f172a); font-size: 12px; font-weight: 700; cursor: pointer;
      }
      .chip:hover:not(:disabled) { border-color: #4f46e5; color: #4f46e5; }
      .kb-custom { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; }
      .status-note { font-size: 12px; font-weight: 700; color: var(--accent, #4f46e5); }

      .btn-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .btn-row.center { justify-content: center; }
      .btn-row.wrap { justify-content: flex-start; }
      .btn {
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        width: auto !important; min-height: 42px; margin: 0 !important; padding: 0 16px;
        border-radius: 11px; border: 1px solid transparent; font: 700 13.5px var(--sl-font, Inter, system-ui, sans-serif);
        cursor: pointer; text-decoration: none;
      }
      .btn.sm { min-height: 36px; padding: 0 12px; font-size: 12.5px; }
      .btn .material-icons { font-size: 18px; }
      .btn.primary { background: #4f46e5; color: #fff; }
      .btn.secondary { background: var(--tint, #eef2ff); color: var(--accent, #4f46e5); }
      .btn.ghost { background: var(--bg, #f8fafc); color: var(--ink, #0f172a); border-color: var(--edge, #cbd5e1); }
      .btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .file-btn { color: #fff !important; }
      .file-btn-ghost { color: var(--ink, #0f172a) !important; }

      .hist-card { margin-top: 14px; }
      .hist-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
      .hist-head h3 { margin: 0; font-size: 14.5px; }
      .hist-item {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 10px 12px; border-radius: 10px; border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc); margin-bottom: 6px;
      }
      .hist-item strong { display: block; font-size: 13.5px; }
      .hist-item small { font-size: 12px; color: var(--muted, #64748b); }
      .link-btn { width: auto !important; min-height: 28px !important; padding: 0 6px !important; margin: 0 !important; background: none !important; border: none !important; color: #4f46e5; font-size: 12px; font-weight: 700; cursor: pointer; }
      .icon-del { width: 32px !important; height: 32px; min-height: 32px !important; padding: 0 !important; margin: 0 !important; border-radius: 8px; border: none; background: rgba(225,29,72,0.1); color: #be123c; display: grid; place-items: center; cursor: pointer; }
      .icon-del .material-icons { font-size: 17px; }

      .toast-bar {
        position: fixed; bottom: 84px; left: 50%; transform: translateX(-50%);
        padding: 10px 18px; border-radius: 999px; background: #0f172a; color: #fff;
        font-size: 13px; font-weight: 700; z-index: 500; box-shadow: 0 8px 24px rgba(0,0,0,0.25);
      }

      @media (max-width: 820px) {
        .workspace-grid { grid-template-columns: 1fr; }
      }
    `,
  ],
})
export class ImageEditorComponent implements OnInit, OnDestroy {
  private sqlite = inject(SqliteService);
  private auth = inject(AuthService);

  @ViewChild('previewCanvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  private get scope(): string {
    const id = this.auth.currentUserValue?.id;
    return id ? `account:${id}` : 'public';
  }

  tab: EditorTab = 'compress';
  loaded = false;
  fileName = 'image';
  private masterImage: HTMLImageElement | null = null;
  private workImage: HTMLImageElement | null = null;

  origWidth = 0;
  origHeight = 0;
  origBytes = 0;
  outWidth = 0;
  outHeight = 0;
  outBytes = 0;
  private latestBlob: Blob | null = null;

  // Compress & resize
  format: ImgFormat = 'image/jpeg';
  quality = 82;
  targetW = 0;
  targetH = 0;
  lockAspect = true;
  customTargetKb = 50;
  reducing = false;
  reduceStatus = '';

  // Crop
  cropLeft = 0;
  cropRight = 0;
  cropTop = 0;
  cropBottom = 0;

  // Text / Name strip
  overlayLine1 = '';
  overlayLine2 = '';
  textPlacement: TextPlacement = 'strip_below';
  fontScale = 100;
  textColor = '#0f172a';
  stripColor = '#ffffff';
  boldText = true;

  // Transform
  rotation = 0;
  flipH = false;
  flipV = false;

  history: SqliteUtilityRow[] = [];
  toast = '';
  private toastTimer: number | null = null;
  private renderTimer: number | null = null;

  get hasCropDiff(): boolean {
    return this.cropLeft > 0 || this.cropRight > 0 || this.cropTop > 0 || this.cropBottom > 0;
  }

  async ngOnInit() {
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'image');
  }

  ngOnDestroy() {
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    if (this.renderTimer) window.clearTimeout(this.renderTimer);
  }

  private showToast(msg: string) {
    this.toast = msg;
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toast = ''), 2400);
  }

  onFileSelected(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.fileName = file.name.replace(/\.[^.]+$/, '') || 'image';
    this.origBytes = file.size;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        this.masterImage = img;
        this.workImage = img;
        this.origWidth = img.naturalWidth;
        this.origHeight = img.naturalHeight;
        this.resetStateForImage(img);
        this.loaded = true;
        this.scheduleRender();
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  private resetStateForImage(img: HTMLImageElement) {
    this.targetW = img.naturalWidth;
    this.targetH = img.naturalHeight;
    this.cropLeft = this.cropRight = this.cropTop = this.cropBottom = 0;
    this.rotation = 0;
    this.flipH = this.flipV = false;
    this.reduceStatus = '';
  }

  resetToOriginal() {
    if (!this.masterImage) return;
    this.workImage = this.masterImage;
    this.overlayLine1 = '';
    this.overlayLine2 = '';
    this.quality = 82;
    this.resetStateForImage(this.masterImage);
    this.scheduleRender();
    this.showToast('Restored original image');
  }

  onWidthChange(val: number) {
    const w = Math.max(50, Math.min(4096, Math.round(Number(val) || 50)));
    this.targetW = w;
    if (this.lockAspect && this.workImage) {
      const ratio = this.currentCroppedAspect();
      this.targetH = Math.max(50, Math.round(w / ratio));
    }
    this.scheduleRender();
  }

  onHeightChange(val: number) {
    const h = Math.max(50, Math.min(4096, Math.round(Number(val) || 50)));
    this.targetH = h;
    if (this.lockAspect && this.workImage) {
      const ratio = this.currentCroppedAspect();
      this.targetW = Math.max(50, Math.round(h * ratio));
    }
    this.scheduleRender();
  }

  private currentCroppedAspect(): number {
    if (!this.workImage) return 1;
    const sideways = this.rotation === 90 || this.rotation === 270;
    const bw = sideways ? this.workImage.naturalHeight : this.workImage.naturalWidth;
    const bh = sideways ? this.workImage.naturalWidth : this.workImage.naturalHeight;
    const cw = bw * Math.max(0.1, (100 - this.cropLeft - this.cropRight) / 100);
    const ch = bh * Math.max(0.1, (100 - this.cropTop - this.cropBottom) / 100);
    return cw / ch;
  }

  // ---------- Crop ----------
  applyCropPreset(preset: 'passport' | 'square' | '4:3' | '16:9') {
    if (!this.workImage) return;
    const targetRatio =
      preset === 'passport' ? 3.5 / 4.5 : preset === 'square' ? 1 : preset === '4:3' ? 4 / 3 : 16 / 9;
    const sideways = this.rotation === 90 || this.rotation === 270;
    const curW = sideways ? this.workImage.naturalHeight : this.workImage.naturalWidth;
    const curH = sideways ? this.workImage.naturalWidth : this.workImage.naturalHeight;
    const curRatio = curW / curH;
    this.cropLeft = this.cropRight = this.cropTop = this.cropBottom = 0;
    if (curRatio > targetRatio) {
      const keepPct = (targetRatio / curRatio) * 100;
      const trim = Math.round((100 - keepPct) / 2);
      this.cropLeft = trim;
      this.cropRight = trim;
    } else if (curRatio < targetRatio) {
      const keepPct = (curRatio / targetRatio) * 100;
      const trim = Math.round((100 - keepPct) / 2);
      this.cropTop = trim;
      this.cropBottom = trim;
    }
    this.scheduleRender();
  }

  resetCropSliders() {
    this.cropLeft = this.cropRight = this.cropTop = this.cropBottom = 0;
    this.scheduleRender();
  }

  applyCropCommit() {
    const canvas = this.buildOutputCanvas(false);
    if (!canvas) return;
    const img = new Image();
    img.onload = () => {
      this.workImage = img;
      this.resetStateForImage(img);
      this.scheduleRender();
      this.showToast('Crop applied');
    };
    img.src = canvas.toDataURL('image/png');
  }

  rotate(deg: number) {
    this.rotation = (this.rotation + deg + 360) % 360;
    const tmp = this.targetW;
    this.targetW = this.targetH;
    this.targetH = tmp;
    this.scheduleRender();
  }

  clearOverlay() {
    this.overlayLine1 = '';
    this.overlayLine2 = '';
    this.scheduleRender();
  }

  scheduleRender() {
    if (this.renderTimer) window.clearTimeout(this.renderTimer);
    this.renderTimer = window.setTimeout(() => void this.renderAndMeasure(), 60);
  }

  private buildOutputCanvas(includeText = true): HTMLCanvasElement | null {
    const img = this.workImage;
    if (!img) return null;

    // Step 1: rotated/flipped base canvas
    const sideways = this.rotation === 90 || this.rotation === 270;
    const rotW = sideways ? img.naturalHeight : img.naturalWidth;
    const rotH = sideways ? img.naturalWidth : img.naturalHeight;
    const rotCanvas = document.createElement('canvas');
    rotCanvas.width = rotW;
    rotCanvas.height = rotH;
    const rctx = rotCanvas.getContext('2d')!;
    rctx.translate(rotW / 2, rotH / 2);
    rctx.rotate((this.rotation * Math.PI) / 180);
    rctx.scale(this.flipH ? -1 : 1, this.flipV ? -1 : 1);
    rctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

    // Step 2: apply crop
    const sx = Math.round((this.cropLeft / 100) * rotW);
    const sy = Math.round((this.cropTop / 100) * rotH);
    const sw = Math.max(20, Math.round(rotW * ((100 - this.cropLeft - this.cropRight) / 100)));
    const sh = Math.max(20, Math.round(rotH * ((100 - this.cropTop - this.cropBottom) / 100)));

    const dw = Math.max(50, Math.round(this.targetW || sw));
    const dh = Math.max(50, Math.round(this.targetH || sh));

    const lines = [this.overlayLine1.trim(), this.overlayLine2.trim()].filter(Boolean);
    const hasText = includeText && lines.length > 0;
    const baseFont = Math.max(12, Math.round((dw / 20) * (this.fontScale / 100)));
    const lineH = Math.round(baseFont * 1.25);
    const stripH =
      hasText && this.textPlacement === 'strip_below' ? lineH * lines.length + Math.round(baseFont * 0.7) : 0;

    const out = document.createElement('canvas');
    out.width = dw;
    out.height = dh + stripH;
    const ctx = out.getContext('2d')!;

    if (this.format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
    }
    ctx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, dw, dh);

    if (hasText) {
      ctx.font = `${this.boldText ? '700' : '500'} ${baseFont}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (this.textPlacement === 'strip_below') {
        ctx.fillStyle = this.stripColor;
        ctx.fillRect(0, dh, dw, stripH);
        ctx.fillStyle = this.textColor;
        lines.forEach((line, i) => {
          const y = dh + Math.round(baseFont * 0.35) + lineH * i + lineH / 2;
          ctx.fillText(line, dw / 2, y, dw - 16);
        });
      } else if (this.textPlacement === 'bottom_overlay' || this.textPlacement === 'top_overlay') {
        const boxH = lineH * lines.length + Math.round(baseFont * 0.6);
        const y0 = this.textPlacement === 'top_overlay' ? 0 : dh - boxH;
        ctx.save();
        ctx.globalAlpha = 0.86;
        ctx.fillStyle = this.stripColor;
        ctx.fillRect(0, y0, dw, boxH);
        ctx.restore();
        ctx.fillStyle = this.textColor;
        lines.forEach((line, i) => {
          ctx.fillText(line, dw / 2, y0 + Math.round(baseFont * 0.3) + lineH * i + lineH / 2, dw - 16);
        });
      } else {
        ctx.save();
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = this.textColor;
        ctx.translate(dw / 2, dh / 2);
        ctx.rotate(-0.3);
        lines.forEach((line, i) => {
          const offset = (i - (lines.length - 1) / 2) * lineH;
          ctx.fillText(line, 0, offset, dw * 0.9);
        });
        ctx.restore();
      }
    }

    return out;
  }

  private async renderAndMeasure() {
    const outCanvas = this.buildOutputCanvas(true);
    const preview = this.canvasRef?.nativeElement;
    if (!outCanvas || !preview) return;
    preview.width = outCanvas.width;
    preview.height = outCanvas.height;
    preview.getContext('2d')!.drawImage(outCanvas, 0, 0);
    this.outWidth = outCanvas.width;
    this.outHeight = outCanvas.height;

    const blob = await new Promise<Blob | null>((res) =>
      outCanvas.toBlob(res, this.format, this.format === 'image/png' ? undefined : this.quality / 100)
    );
    if (blob) {
      this.latestBlob = blob;
      this.outBytes = blob.size;
    }
  }

  async reduceToTargetKb(kb: number) {
    if (!this.workImage || this.reducing) return;
    this.reducing = true;
    this.reduceStatus = `Optimizing to ≤ ${kb} KB…`;
    const targetBytes = kb * 1024;
    if (this.format === 'image/png') this.format = 'image/jpeg';

    try {
      let bestBlob: Blob | null = null;
      let scale = 1;
      for (let attempt = 0; attempt < 6; attempt++) {
        const w = Math.max(120, Math.round(this.targetW * scale));
        const h = Math.max(120, Math.round(this.targetH * scale));
        const origW = this.targetW;
        const origH = this.targetH;
        this.targetW = w;
        this.targetH = h;
        const c = this.buildOutputCanvas(true);
        if (!c) break;

        let lo = 0.1;
        let hi = 0.95;
        let found = false;
        for (let i = 0; i < 6; i++) {
          const mid = (lo + hi) / 2;
          const b = await new Promise<Blob | null>((res) => c.toBlob(res, this.format, mid));
          if (!b) break;
          if (b.size <= targetBytes) {
            bestBlob = b;
            this.quality = Math.round(mid * 100);
            lo = mid;
            found = true;
          } else {
            hi = mid;
          }
        }
        if (found) {
          this.reduceStatus = `Done! ${this.formatBytes(bestBlob!.size)} at ${this.quality}% quality (${w}×${h}px).`;
          break;
        }
        this.targetW = origW;
        this.targetH = origH;
        scale *= 0.78;
      }
      await this.renderAndMeasure();
      if (!bestBlob && this.outBytes > targetBytes) {
        this.reduceStatus = `Closest achieved: ${this.formatBytes(this.outBytes)}. Try cropping or smaller dimensions.`;
      }
    } finally {
      this.reducing = false;
    }
  }

  downloadOutput() {
    if (!this.latestBlob) return;
    const ext = this.format === 'image/png' ? 'png' : this.format === 'image/webp' ? 'webp' : 'jpg';
    const url = URL.createObjectURL(this.latestBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.fileName}-edited.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async saveHistory() {
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'image',
      title: `${this.fileName} (${this.outWidth}×${this.outHeight})`,
      content: `${this.formatBytes(this.origBytes)} → ${this.formatBytes(this.outBytes)}`,
      meta: this.format,
    });
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'image');
    this.showToast('Saved locally in SQLite');
  }

  async deleteHistory(id: string) {
    await this.sqlite.deleteUtilityHistory(this.scope, id);
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'image');
  }

  async clearAllHistory() {
    await this.sqlite.clearUtilityHistory(this.scope, 'image');
    this.history = [];
    this.showToast('History cleared');
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
}
