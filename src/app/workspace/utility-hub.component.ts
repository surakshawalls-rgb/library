import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { SqliteService, SqliteUtilityRow } from '../core/storage/sqlite.service';
import { AuthService } from '../services/auth.service';

type UtilTab = 'converter' | 'scanner' | 'pdf' | 'qr' | 'ocr';
type ScanFilter = 'original' | 'grayscale' | 'bw' | 'contrast';
type PdfMode = 'img2pdf' | 'merge' | 'split';

interface UnitDef {
  id: string;
  label: string;
  factor: number; // to base unit (ignored for temp)
}

interface UnitCategory {
  id: string;
  label: string;
  units: UnitDef[];
}

const UNIT_CATEGORIES: UnitCategory[] = [
  {
    id: 'length',
    label: 'Length',
    units: [
      { id: 'm', label: 'Meter (m)', factor: 1 },
      { id: 'km', label: 'Kilometer (km)', factor: 1000 },
      { id: 'cm', label: 'Centimeter (cm)', factor: 0.01 },
      { id: 'mm', label: 'Millimeter (mm)', factor: 0.001 },
      { id: 'mi', label: 'Mile (mi)', factor: 1609.344 },
      { id: 'yd', label: 'Yard (yd)', factor: 0.9144 },
      { id: 'ft', label: 'Foot (ft)', factor: 0.3048 },
      { id: 'in', label: 'Inch (in)', factor: 0.0254 },
    ],
  },
  {
    id: 'weight',
    label: 'Weight',
    units: [
      { id: 'kg', label: 'Kilogram (kg)', factor: 1 },
      { id: 'g', label: 'Gram (g)', factor: 0.001 },
      { id: 'mg', label: 'Milligram (mg)', factor: 0.000001 },
      { id: 'lb', label: 'Pound (lb)', factor: 0.45359237 },
      { id: 'oz', label: 'Ounce (oz)', factor: 0.0283495231 },
      { id: 't', label: 'Metric Ton (t)', factor: 1000 },
    ],
  },
  {
    id: 'temp',
    label: 'Temperature',
    units: [
      { id: 'c', label: 'Celsius (°C)', factor: 1 },
      { id: 'f', label: 'Fahrenheit (°F)', factor: 1 },
      { id: 'k', label: 'Kelvin (K)', factor: 1 },
    ],
  },
  {
    id: 'area',
    label: 'Area',
    units: [
      { id: 'sqm', label: 'Sq Meter (m²)', factor: 1 },
      { id: 'sqkm', label: 'Sq Kilometer (km²)', factor: 1e6 },
      { id: 'sqft', label: 'Sq Foot (ft²)', factor: 0.09290304 },
      { id: 'sqyd', label: 'Sq Yard / Gaj (yd²)', factor: 0.83612736 },
      { id: 'acre', label: 'Acre', factor: 4046.85642 },
      { id: 'ha', label: 'Hectare', factor: 10000 },
    ],
  },
  {
    id: 'data',
    label: 'Data',
    units: [
      { id: 'b', label: 'Byte (B)', factor: 1 },
      { id: 'kb', label: 'Kilobyte (KB)', factor: 1024 },
      { id: 'mb', label: 'Megabyte (MB)', factor: 1024 ** 2 },
      { id: 'gb', label: 'Gigabyte (GB)', factor: 1024 ** 3 },
      { id: 'tb', label: 'Terabyte (TB)', factor: 1024 ** 4 },
    ],
  },
  {
    id: 'speed',
    label: 'Speed',
    units: [
      { id: 'ms', label: 'm/s', factor: 1 },
      { id: 'kmh', label: 'km/h', factor: 1 / 3.6 },
      { id: 'mph', label: 'mph', factor: 0.44704 },
    ],
  },
  {
    id: 'time',
    label: 'Time',
    units: [
      { id: 's', label: 'Second (s)', factor: 1 },
      { id: 'min', label: 'Minute (min)', factor: 60 },
      { id: 'hr', label: 'Hour (hr)', factor: 3600 },
      { id: 'day', label: 'Day (d)', factor: 86400 },
    ],
  },
];

@Component({
  standalone: true,
  selector: 'sl-utility-hub',
  imports: [CommonModule, FormsModule],
  template: `
    <main class="hub-page">
      <header class="hub-top">
        <div class="hub-title-row">
          <h1 class="hub-title">
            <span class="material-icons">build_circle</span>
            Utility Hub
          </h1>
          <span class="local-pill">
            <span class="material-icons">storage</span>
            Local SQLite · Private
          </span>
        </div>
        <p class="hub-sub">
          Unit converters, document scanner, PDF tools, QR codes, and OCR — processed and saved locally on your device.
        </p>
      </header>

      <nav class="hub-tabs" role="tablist" aria-label="Utility tools">
        <button type="button" role="tab" [attr.aria-selected]="tab === 'converter'" [class.active]="tab === 'converter'" (click)="setTab('converter')">
          <span class="material-icons">swap_horiz</span><span>Converter</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'scanner'" [class.active]="tab === 'scanner'" (click)="setTab('scanner')">
          <span class="material-icons">document_scanner</span><span>Scanner</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'pdf'" [class.active]="tab === 'pdf'" (click)="setTab('pdf')">
          <span class="material-icons">picture_as_pdf</span><span>PDF Tools</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'qr'" [class.active]="tab === 'qr'" (click)="setTab('qr')">
          <span class="material-icons">qr_code_2</span><span>QR Codes</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'ocr'" [class.active]="tab === 'ocr'" (click)="setTab('ocr')">
          <span class="material-icons">text_snippet</span><span>OCR</span>
        </button>
      </nav>

      <!-- ================= 1. UNIT CONVERTER ================= -->
      <section class="card" *ngIf="tab === 'converter'">
        <div class="chip-row">
          <button
            type="button"
            class="chip"
            *ngFor="let c of categories"
            [class.active]="convCatId === c.id"
            (click)="selectCategory(c.id)"
          >
            {{ c.label }}
          </button>
        </div>

        <div class="conv-grid">
          <label>
            From
            <input type="number" [(ngModel)]="convInput" (ngModelChange)="computeConversion()" />
            <select [(ngModel)]="convFrom" (ngModelChange)="computeConversion()">
              <option *ngFor="let u of currentCategory.units" [value]="u.id">{{ u.label }}</option>
            </select>
          </label>

          <button type="button" class="swap-btn" (click)="swapUnits()" title="Swap units" aria-label="Swap units">
            <span class="material-icons">swap_horiz</span>
          </button>

          <label>
            To
            <input type="text" readonly [value]="convOutput" class="result-input" />
            <select [(ngModel)]="convTo" (ngModelChange)="computeConversion()">
              <option *ngFor="let u of currentCategory.units" [value]="u.id">{{ u.label }}</option>
            </select>
          </label>
        </div>

        <div class="conv-summary">
          <strong>{{ convInput }} {{ unitLabel(convFrom) }} = {{ convOutput }} {{ unitLabel(convTo) }}</strong>
          <div class="btn-row">
            <button type="button" class="btn secondary sm" (click)="copyText(convOutput)">
              <span class="material-icons">content_copy</span>Copy
            </button>
            <button type="button" class="btn primary sm" (click)="saveConversion()">
              <span class="material-icons">save</span>Save to History
            </button>
          </div>
        </div>

        <div class="history-box" *ngIf="convHistory.length">
          <div class="hist-head">
            <h3>Saved Conversions ({{ convHistory.length }})</h3>
            <button type="button" class="link-btn" (click)="clearToolHistory('converter')">Clear all</button>
          </div>
          <div class="hist-item" *ngFor="let h of convHistory">
            <div>
              <strong>{{ h.title }}</strong>
              <small>{{ h.meta }} · {{ h.created_at | date : 'd MMM, h:mm a' }}</small>
            </div>
            <button type="button" class="icon-del" (click)="deleteHistoryItem(h.id, 'converter')" aria-label="Delete">
              <span class="material-icons">delete_outline</span>
            </button>
          </div>
        </div>
      </section>

      <!-- ================= 2. DOCUMENT SCANNER ================= -->
      <section class="card" *ngIf="tab === 'scanner'">
        <div class="drop-zone">
          <span class="material-icons">photo_camera</span>
          <p>Capture a document with your camera or choose an image from your device.</p>
          <label class="btn primary file-btn">
            <span class="material-icons">upload</span>Choose / Capture Document
            <input type="file" accept="image/*" capture="environment" (change)="onScanFile($event)" hidden />
          </label>
        </div>

        <ng-container *ngIf="scanSourceLoaded">
          <div class="scan-controls">
            <div class="chip-row">
              <button type="button" class="chip" [class.active]="scanFilter === 'original'" (click)="setScanFilter('original')">Original</button>
              <button type="button" class="chip" [class.active]="scanFilter === 'grayscale'" (click)="setScanFilter('grayscale')">Grayscale</button>
              <button type="button" class="chip" [class.active]="scanFilter === 'bw'" (click)="setScanFilter('bw')">B&amp;W Scan</button>
              <button type="button" class="chip" [class.active]="scanFilter === 'contrast'" (click)="setScanFilter('contrast')">High Contrast</button>
            </div>

            <div class="slider-row">
              <label>Brightness ({{ scanBrightness }}%)
                <input type="range" min="60" max="150" [(ngModel)]="scanBrightness" (ngModelChange)="renderScanCanvas()" />
              </label>
              <label>Contrast ({{ scanContrast }}%)
                <input type="range" min="60" max="220" [(ngModel)]="scanContrast" (ngModelChange)="renderScanCanvas()" />
              </label>
            </div>
          </div>

          <div class="canvas-wrap">
            <canvas #scanCanvas></canvas>
          </div>

          <div class="btn-row wrap">
            <button type="button" class="btn ghost sm" (click)="rotateScan(-90)">
              <span class="material-icons">rotate_left</span>Rotate L
            </button>
            <button type="button" class="btn ghost sm" (click)="rotateScan(90)">
              <span class="material-icons">rotate_right</span>Rotate R
            </button>
            <button type="button" class="btn secondary sm" (click)="downloadScanPng()">
              <span class="material-icons">download</span>PNG
            </button>
            <button type="button" class="btn secondary sm" (click)="downloadScanPdf()">
              <span class="material-icons">picture_as_pdf</span>PDF
            </button>
            <button type="button" class="btn secondary sm" (click)="sendScanToOcr()">
              <span class="material-icons">text_snippet</span>Extract Text
            </button>
            <button type="button" class="btn primary sm" (click)="saveScanLocal()">
              <span class="material-icons">save</span>Save Scan
            </button>
          </div>
        </ng-container>

        <div class="history-box" *ngIf="scanHistory.length">
          <div class="hist-head">
            <h3>Saved Scans (Local SQLite)</h3>
            <button type="button" class="link-btn" (click)="clearToolHistory('scanner')">Clear all</button>
          </div>
          <div class="scan-grid">
            <article class="scan-thumb" *ngFor="let s of scanHistory">
              <img [src]="s.content" [alt]="s.title" />
              <div class="scan-meta">
                <strong>{{ s.title }}</strong>
                <small>{{ s.created_at | date : 'd MMM, h:mm a' }}</small>
              </div>
              <div class="scan-actions">
                <a class="mini-act" [href]="s.content" [download]="s.title + '.jpg'">Download</a>
                <button type="button" class="icon-del" (click)="deleteHistoryItem(s.id, 'scanner')" aria-label="Delete">
                  <span class="material-icons">delete_outline</span>
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>

      <!-- ================= 3. PDF TOOLS ================= -->
      <section class="card" *ngIf="tab === 'pdf'">
        <div class="seg">
          <button type="button" [class.active]="pdfMode === 'img2pdf'" (click)="pdfMode = 'img2pdf'">Images → PDF</button>
          <button type="button" [class.active]="pdfMode === 'merge'" (click)="pdfMode = 'merge'">Merge PDFs</button>
          <button type="button" [class.active]="pdfMode === 'split'" (click)="pdfMode = 'split'">Split / Extract</button>
        </div>

        <!-- Images to PDF -->
        <div *ngIf="pdfMode === 'img2pdf'" class="pdf-pane">
          <div class="row-opts">
            <label class="inline-opt">
              Page size
              <select [(ngModel)]="pdfPageSize">
                <option value="a4">A4 (210 × 297 mm)</option>
                <option value="letter">Letter (8.5 × 11 in)</option>
              </select>
            </label>
            <label class="btn primary file-btn">
              <span class="material-icons">add_photo_alternate</span>Add Images
              <input type="file" accept="image/png,image/jpeg,image/webp" multiple (change)="onPdfImagesSelected($event)" hidden />
            </label>
          </div>

          <p class="muted" *ngIf="!pdfImages.length">Select one or more JPG/PNG/WebP images to bundle into a PDF completely offline.</p>
          <div class="file-list" *ngIf="pdfImages.length">
            <div class="file-row" *ngFor="let f of pdfImages; let i = index">
              <span class="file-idx">{{ i + 1 }}</span>
              <span class="file-name">{{ f.name }}</span>
              <div class="file-acts">
                <button type="button" [disabled]="i === 0" (click)="movePdfImage(i, -1)" aria-label="Move up">↑</button>
                <button type="button" [disabled]="i === pdfImages.length - 1" (click)="movePdfImage(i, 1)" aria-label="Move down">↓</button>
                <button type="button" (click)="pdfImages.splice(i, 1)" aria-label="Remove">×</button>
              </div>
            </div>
          </div>

          <button type="button" class="btn primary" [disabled]="!pdfImages.length || pdfBusy" (click)="createPdfFromImages()">
            <span class="material-icons">picture_as_pdf</span>
            {{ pdfBusy ? 'Generating PDF…' : 'Create & Download PDF' }}
          </button>
        </div>

        <!-- Merge PDFs -->
        <div *ngIf="pdfMode === 'merge'" class="pdf-pane">
          <label class="btn primary file-btn">
            <span class="material-icons">note_add</span>Add PDF Files
            <input type="file" accept="application/pdf" multiple (change)="onMergePdfsSelected($event)" hidden />
          </label>
          <p class="muted" *ngIf="!mergePdfs.length">Add 2 or more PDF files to combine them into a single file on your device.</p>
          <div class="file-list" *ngIf="mergePdfs.length">
            <div class="file-row" *ngFor="let f of mergePdfs; let i = index">
              <span class="file-idx">{{ i + 1 }}</span>
              <span class="file-name">{{ f.name }}</span>
              <div class="file-acts">
                <button type="button" [disabled]="i === 0" (click)="moveMergePdf(i, -1)" aria-label="Move up">↑</button>
                <button type="button" [disabled]="i === mergePdfs.length - 1" (click)="moveMergePdf(i, 1)" aria-label="Move down">↓</button>
                <button type="button" (click)="mergePdfs.splice(i, 1)" aria-label="Remove">×</button>
              </div>
            </div>
          </div>
          <button type="button" class="btn primary" [disabled]="mergePdfs.length < 2 || pdfBusy" (click)="mergeSelectedPdfs()">
            <span class="material-icons">merge_type</span>
            {{ pdfBusy ? 'Merging…' : 'Merge & Download PDF' }}
          </button>
        </div>

        <!-- Split / Extract -->
        <div *ngIf="pdfMode === 'split'" class="pdf-pane">
          <label class="btn primary file-btn">
            <span class="material-icons">upload_file</span>Choose PDF
            <input type="file" accept="application/pdf" (change)="onSplitPdfSelected($event)" hidden />
          </label>
          <div *ngIf="splitPdfFile" class="split-box">
            <strong>{{ splitPdfFile.name }}</strong>
            <small>{{ splitPageCount }} page{{ splitPageCount === 1 ? '' : 's' }} detected</small>
            <label>
              Pages to extract (e.g. 1-3, 5)
              <input type="text" [(ngModel)]="splitRange" placeholder="1-2, 4" />
            </label>
            <button type="button" class="btn primary" [disabled]="!splitRange.trim() || pdfBusy" (click)="extractPdfPages()">
              <span class="material-icons">content_cut</span>
              {{ pdfBusy ? 'Extracting…' : 'Extract & Download PDF' }}
            </button>
          </div>
        </div>

        <p class="status-msg" *ngIf="pdfStatus">{{ pdfStatus }}</p>

        <div class="history-box" *ngIf="pdfHistory.length">
          <div class="hist-head">
            <h3>Recent PDF Operations</h3>
            <button type="button" class="link-btn" (click)="clearToolHistory('pdf')">Clear all</button>
          </div>
          <div class="hist-item" *ngFor="let h of pdfHistory">
            <div>
              <strong>{{ h.title }}</strong>
              <small>{{ h.content }} · {{ h.created_at | date : 'd MMM, h:mm a' }}</small>
            </div>
            <button type="button" class="icon-del" (click)="deleteHistoryItem(h.id, 'pdf')" aria-label="Delete">
              <span class="material-icons">delete_outline</span>
            </button>
          </div>
        </div>
      </section>

      <!-- ================= 4. QR CODES ================= -->
      <section class="card" *ngIf="tab === 'qr'">
        <div class="seg">
          <button type="button" [class.active]="qrMode === 'generate'" (click)="qrMode = 'generate'; refreshQr()">Generate QR</button>
          <button type="button" [class.active]="qrMode === 'scan'" (click)="qrMode = 'scan'">Scan QR Image</button>
        </div>

        <div *ngIf="qrMode === 'generate'" class="qr-gen">
          <label>
            Text, URL, Phone, Email or UPI Link
            <textarea rows="3" [(ngModel)]="qrText" (ngModelChange)="refreshQr()" placeholder="https://example.com or upi://pay?pa=..."></textarea>
          </label>
          <div class="row-opts">
            <label class="inline-opt">
              Size
              <select [(ngModel)]="qrSize" (ngModelChange)="refreshQr()">
                <option [ngValue]="240">240 px</option>
                <option [ngValue]="360">360 px</option>
                <option [ngValue]="512">512 px</option>
              </select>
            </label>
            <label class="inline-opt">
              Color
              <select [(ngModel)]="qrColor" (ngModelChange)="refreshQr()">
                <option value="#0f172a">Midnight Black</option>
                <option value="#4f46e5">Suraksha Indigo</option>
                <option value="#047857">Emerald Green</option>
              </select>
            </label>
          </div>

          <div class="qr-preview">
            <canvas #qrCanvas></canvas>
          </div>

          <div class="btn-row">
            <button type="button" class="btn secondary sm" [disabled]="!qrText.trim()" (click)="downloadQr()">
              <span class="material-icons">download</span>Download PNG
            </button>
            <button type="button" class="btn primary sm" [disabled]="!qrText.trim()" (click)="saveQrHistory()">
              <span class="material-icons">save</span>Save to History
            </button>
          </div>
        </div>

        <div *ngIf="qrMode === 'scan'" class="qr-scan">
          <div class="drop-zone">
            <span class="material-icons">qr_code_scanner</span>
            <p>Upload a screenshot or take a photo of a QR code to decode it offline.</p>
            <label class="btn primary file-btn">
              <span class="material-icons">upload</span>Choose / Scan QR Image
              <input type="file" accept="image/*" capture="environment" (change)="onQrScanFile($event)" hidden />
            </label>
          </div>

          <div class="decoded-box" *ngIf="qrDecoded">
            <small>Decoded Result</small>
            <p class="decoded-text">{{ qrDecoded }}</p>
            <div class="btn-row">
              <button type="button" class="btn secondary sm" (click)="copyText(qrDecoded)">
                <span class="material-icons">content_copy</span>Copy
              </button>
              <a *ngIf="isSafeUrl(qrDecoded)" class="btn primary sm" [href]="qrDecoded" target="_blank" rel="noopener noreferrer">
                <span class="material-icons">open_in_new</span>Open Link
              </a>
            </div>
          </div>
          <p class="status-msg" *ngIf="qrScanStatus">{{ qrScanStatus }}</p>
        </div>

        <div class="history-box" *ngIf="qrHistory.length">
          <div class="hist-head">
            <h3>Saved QR History</h3>
            <button type="button" class="link-btn" (click)="clearToolHistory('qr')">Clear all</button>
          </div>
          <div class="hist-item" *ngFor="let h of qrHistory">
            <div>
              <strong>{{ h.title }}</strong>
              <small class="wrap-text">{{ h.content }}</small>
            </div>
            <div class="row-mini">
              <button type="button" class="link-btn" (click)="useSavedQr(h.content)">Use</button>
              <button type="button" class="icon-del" (click)="deleteHistoryItem(h.id, 'qr')" aria-label="Delete">
                <span class="material-icons">delete_outline</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- ================= 5. OCR (IMAGE → TEXT) ================= -->
      <section class="card" *ngIf="tab === 'ocr'">
        <div class="drop-zone">
          <span class="material-icons">document_scanner</span>
          <p>Extract printed text from notes, books, or scanned pages directly on your device.</p>
          <div class="row-opts center">
            <label class="inline-opt">
              Language
              <select [(ngModel)]="ocrLang">
                <option value="eng">English</option>
                <option value="hin">Hindi</option>
                <option value="eng+hin">English + Hindi</option>
              </select>
            </label>
            <label class="btn primary file-btn">
              <span class="material-icons">upload</span>Choose / Capture Image
              <input type="file" accept="image/*" capture="environment" (change)="onOcrFile($event)" hidden />
            </label>
          </div>
        </div>

        <div class="ocr-preview" *ngIf="ocrPreviewUrl">
          <img [src]="ocrPreviewUrl" alt="Selected document for OCR" />
        </div>

        <div class="btn-row" *ngIf="ocrPreviewUrl">
          <button type="button" class="btn primary" [disabled]="ocrBusy" (click)="runOcr()">
            <span class="material-icons">auto_fix_high</span>
            {{ ocrBusy ? 'Reading text…' : 'Extract Text' }}
          </button>
        </div>

        <div class="progress-wrap" *ngIf="ocrBusy || ocrStatus">
          <div class="progress-track" *ngIf="ocrBusy">
            <div class="progress-fill" [style.width.%]="ocrProgress"></div>
          </div>
          <small>{{ ocrStatus }} <span *ngIf="ocrBusy">({{ ocrProgress }}%)</span></small>
        </div>

        <div class="ocr-out" *ngIf="ocrText">
          <label>
            Extracted Text
            <textarea rows="8" [(ngModel)]="ocrText"></textarea>
          </label>
          <div class="btn-row">
            <button type="button" class="btn secondary sm" (click)="copyText(ocrText)">
              <span class="material-icons">content_copy</span>Copy Text
            </button>
            <button type="button" class="btn ghost sm" (click)="downloadOcrTxt()">
              <span class="material-icons">download</span>Download .txt
            </button>
            <button type="button" class="btn primary sm" (click)="saveOcrHistory()">
              <span class="material-icons">save</span>Save Locally
            </button>
          </div>
        </div>

        <div class="history-box" *ngIf="ocrHistory.length">
          <div class="hist-head">
            <h3>Saved OCR Notes (Local SQLite)</h3>
            <button type="button" class="link-btn" (click)="clearToolHistory('ocr')">Clear all</button>
          </div>
          <div class="hist-item" *ngFor="let h of ocrHistory">
            <div>
              <strong>{{ h.title }}</strong>
              <small class="wrap-text">{{ h.content | slice : 0 : 120 }}{{ h.content.length > 120 ? '…' : '' }}</small>
            </div>
            <div class="row-mini">
              <button type="button" class="link-btn" (click)="ocrText = h.content">Open</button>
              <button type="button" class="icon-del" (click)="deleteHistoryItem(h.id, 'ocr')" aria-label="Delete">
                <span class="material-icons">delete_outline</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <div class="toast-bar" *ngIf="toast">{{ toast }}</div>
    </main>
  `,
  styles: [
    `
      :host { display: block; }
      .hub-page {
        max-width: 960px;
        margin: 0 auto;
        padding: clamp(14px, 3vw, 32px);
        color: var(--ink, #0f172a);
        box-sizing: border-box;
      }
      .hub-top { margin-bottom: 14px; }
      .hub-title-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
      }
      .hub-title {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 0;
        font-size: clamp(22px, 3vw, 30px);
        font-weight: 800;
        letter-spacing: -0.02em;
      }
      .hub-title .material-icons { color: var(--accent, #4f46e5); font-size: 28px; }
      .local-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 11.5px;
        font-weight: 700;
        background: rgba(16, 185, 129, 0.14);
        color: #047857;
      }
      .local-pill .material-icons { font-size: 15px; }
      :host-context([data-theme='dark']) .local-pill { color: #6ee7b7; }
      @media (prefers-color-scheme: dark) {
        :host-context([data-theme='system']) .local-pill { color: #6ee7b7; }
      }
      .hub-sub { margin: 4px 0 0; font-size: 14px; color: var(--muted, #475569); }

      .hub-tabs {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 8px;
        margin-bottom: 16px;
      }
      .hub-tabs button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: auto !important;
        margin: 0 !important;
        min-height: 44px;
        padding: 8px 10px;
        border-radius: 12px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--surface, #fff);
        color: var(--muted, #475569);
        font: 700 13px var(--sl-font, Inter, system-ui, sans-serif);
        cursor: pointer;
        white-space: nowrap;
      }
      .hub-tabs button .material-icons { font-size: 18px; }
      .hub-tabs button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }

      .card {
        background: var(--surface, #fff);
        border: 1px solid var(--edge, #e2e8f0);
        border-radius: 18px;
        padding: clamp(14px, 3vw, 24px);
      }
      .chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 14px;
      }
      .chip {
        width: auto !important;
        margin: 0 !important;
        min-height: 36px;
        padding: 0 13px;
        border-radius: 999px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a);
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
      }
      .chip.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }

      .seg { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 16px; }
      .seg button {
        width: auto !important;
        margin: 0 !important;
        min-height: 38px;
        padding: 0 14px;
        border-radius: 10px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a);
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
      }
      .seg button.active { background: #4f46e5; color: #fff; border-color: #4f46e5; }

      label {
        display: grid;
        gap: 6px;
        font-size: 12.5px;
        font-weight: 700;
        color: var(--muted, #475569);
      }
      input[type='number'], input[type='text'], select, textarea {
        width: 100%;
        box-sizing: border-box;
        min-height: 44px;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid var(--edge, #cbd5e1);
        background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a);
        font: 600 14px var(--sl-font, Inter, system-ui, sans-serif);
      }
      textarea { font-weight: 500; resize: vertical; }
      .result-input { font-family: ui-monospace, monospace; font-weight: 800; color: #4f46e5 !important; }

      .conv-grid {
        display: grid;
        grid-template-columns: 1fr auto 1fr;
        gap: 12px;
        align-items: center;
      }
      .swap-btn {
        width: 44px !important;
        height: 44px;
        min-height: 44px;
        padding: 0 !important;
        margin: 0 !important;
        border-radius: 50%;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--tint, #eef2ff);
        color: #4f46e5;
        display: grid;
        place-items: center;
        cursor: pointer;
      }
      .conv-summary {
        margin-top: 16px;
        padding: 14px 16px;
        border-radius: 14px;
        background: var(--tint, #eef2ff);
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
      }
      .conv-summary strong { font-size: 15px; color: var(--ink, #0f172a); word-break: break-word; }

      .drop-zone {
        padding: 24px 16px;
        border-radius: 14px;
        border: 1.5px dashed var(--edge, #cbd5e1);
        background: var(--bg, #f8fafc);
        text-align: center;
        display: grid;
        gap: 10px;
        justify-items: center;
        margin-bottom: 14px;
      }
      .drop-zone > .material-icons { font-size: 36px; color: #4f46e5; }
      .drop-zone p { margin: 0; font-size: 13.5px; color: var(--muted, #475569); max-width: 46ch; }

      .scan-controls { margin-bottom: 12px; }
      .slider-row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
      .canvas-wrap {
        display: grid;
        place-items: center;
        background: var(--bg, #f1f5f9);
        border: 1px solid var(--edge, #e2e8f0);
        border-radius: 12px;
        padding: 10px;
        margin-bottom: 12px;
        overflow: hidden;
      }
      .canvas-wrap canvas, .ocr-preview img {
        max-width: 100%;
        max-height: 440px;
        border-radius: 8px;
        display: block;
      }
      .ocr-preview { display: grid; place-items: center; margin-bottom: 12px; }
      .qr-preview {
        display: grid;
        place-items: center;
        padding: 16px;
        margin: 12px 0;
        border-radius: 12px;
        background: #ffffff;
        border: 1px solid var(--edge, #e2e8f0);
      }

      .row-opts {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: 12px;
        margin-bottom: 12px;
      }
      .row-opts.center { justify-content: center; }
      .inline-opt { min-width: 160px; }

      .pdf-pane { display: grid; gap: 12px; }
      .file-list { display: grid; gap: 6px; }
      .file-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 9px 12px;
        border-radius: 10px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
      }
      .file-idx {
        width: 24px;
        height: 24px;
        border-radius: 6px;
        display: grid;
        place-items: center;
        background: var(--tint, #eef2ff);
        color: #4f46e5;
        font-size: 12px;
        font-weight: 800;
        flex-shrink: 0;
      }
      .file-name { flex: 1; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .file-acts { display: flex; gap: 4px; }
      .file-acts button {
        width: 30px !important;
        height: 30px;
        min-height: 30px;
        padding: 0 !important;
        margin: 0 !important;
        border-radius: 7px;
        border: 1px solid var(--edge, #cbd5e1);
        background: var(--surface, #fff);
        color: var(--ink, #0f172a);
        cursor: pointer;
      }
      .split-box { display: grid; gap: 8px; padding: 14px; border-radius: 12px; background: var(--bg, #f8fafc); border: 1px solid var(--edge, #e2e8f0); }
      .decoded-box { padding: 14px; border-radius: 12px; background: var(--tint, #eef2ff); border: 1px solid rgba(79, 70, 229, 0.3); display: grid; gap: 8px; }
      .decoded-text { margin: 0; font-family: ui-monospace, monospace; font-size: 14px; word-break: break-all; color: var(--ink, #0f172a); }

      .progress-wrap { margin: 12px 0; text-align: center; }
      .progress-track { height: 8px; border-radius: 999px; background: var(--bg, #e2e8f0); overflow: hidden; margin-bottom: 6px; }
      .progress-fill { height: 100%; background: #4f46e5; transition: width 180ms ease; }
      .ocr-out { display: grid; gap: 10px; margin-top: 12px; }

      .btn-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .btn-row.wrap { justify-content: center; }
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
        text-decoration: none;
      }
      .btn.sm { min-height: 36px; padding: 0 12px; font-size: 12.5px; }
      .btn .material-icons { font-size: 18px; }
      .btn.primary { background: #4f46e5; color: #fff; }
      .btn.secondary { background: var(--tint, #eef2ff); color: var(--accent, #4f46e5); }
      .btn.ghost { background: var(--bg, #f8fafc); color: var(--ink, #0f172a); border-color: var(--edge, #cbd5e1); }
      .btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .file-btn { color: #fff !important; }

      .history-box {
        margin-top: 20px;
        padding-top: 14px;
        border-top: 1px solid var(--edge, #e2e8f0);
      }
      .hist-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
      }
      .hist-head h3 { margin: 0; font-size: 14.5px; color: var(--ink, #0f172a); }
      .hist-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
        margin-bottom: 6px;
      }
      .hist-item strong { display: block; font-size: 13.5px; }
      .hist-item small { color: var(--muted, #64748b); font-size: 12px; }
      .wrap-text { word-break: break-word; }
      .row-mini { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
      .link-btn {
        width: auto !important;
        min-height: 28px !important;
        padding: 0 6px !important;
        margin: 0 !important;
        background: none !important;
        border: none !important;
        color: #4f46e5;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .icon-del {
        width: 32px !important;
        height: 32px;
        min-height: 32px !important;
        padding: 0 !important;
        margin: 0 !important;
        border-radius: 8px;
        border: none;
        background: rgba(225, 29, 72, 0.1);
        color: #be123c;
        display: grid;
        place-items: center;
        cursor: pointer;
      }
      .icon-del .material-icons { font-size: 17px; }

      .scan-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 10px;
      }
      .scan-thumb {
        border: 1px solid var(--edge, #e2e8f0);
        border-radius: 12px;
        overflow: hidden;
        background: var(--bg, #f8fafc);
        display: grid;
      }
      .scan-thumb img { width: 100%; height: 110px; object-fit: cover; display: block; }
      .scan-meta { padding: 6px 8px; }
      .scan-meta strong { display: block; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .scan-meta small { font-size: 11px; color: var(--muted, #64748b); }
      .scan-actions { display: flex; align-items: center; justify-content: space-between; padding: 0 8px 8px; }
      .mini-act { font-size: 12px; font-weight: 700; color: #4f46e5; text-decoration: none; }

      .muted { margin: 0; font-size: 13px; color: var(--muted, #64748b); }
      .status-msg { margin: 8px 0 0; font-size: 13px; font-weight: 600; color: var(--accent, #4f46e5); }
      .toast-bar {
        position: fixed;
        bottom: 84px;
        left: 50%;
        transform: translateX(-50%);
        padding: 10px 18px;
        border-radius: 999px;
        background: #0f172a;
        color: #fff;
        font-size: 13px;
        font-weight: 700;
        z-index: 500;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
      }

      @media (max-width: 680px) {
        .hub-tabs { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .hub-tabs button { flex-direction: column; gap: 2px; font-size: 11.5px; padding: 6px 4px; }
        .conv-grid { grid-template-columns: 1fr; }
        .swap-btn { justify-self: center; transform: rotate(90deg); }
        .slider-row { grid-template-columns: 1fr; }
      }
    `,
  ],
})
export class UtilityHubComponent implements OnInit, OnDestroy {
  private sqlite = inject(SqliteService);
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private routeSub?: Subscription;

  @ViewChild('scanCanvas') scanCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('qrCanvas') qrCanvasRef?: ElementRef<HTMLCanvasElement>;

  tab: UtilTab = 'converter';
  toast = '';
  private toastTimer: number | null = null;

  private get scope(): string {
    const id = this.auth.currentUserValue?.id;
    return id ? `account:${id}` : 'public';
  }

  // History lists (SQLite only)
  convHistory: SqliteUtilityRow[] = [];
  scanHistory: SqliteUtilityRow[] = [];
  pdfHistory: SqliteUtilityRow[] = [];
  qrHistory: SqliteUtilityRow[] = [];
  ocrHistory: SqliteUtilityRow[] = [];

  // 1. Unit Converter
  categories = UNIT_CATEGORIES;
  convCatId = 'length';
  convInput = 1;
  convFrom = 'km';
  convTo = 'm';
  convOutput = '1000';

  // 2. Document Scanner
  scanSourceLoaded = false;
  private scanImage: HTMLImageElement | null = null;
  scanFilter: ScanFilter = 'bw';
  scanBrightness = 105;
  scanContrast = 140;
  scanRotation = 0;

  // 3. PDF Tools
  pdfMode: PdfMode = 'img2pdf';
  pdfPageSize: 'a4' | 'letter' = 'a4';
  pdfImages: File[] = [];
  mergePdfs: File[] = [];
  splitPdfFile: File | null = null;
  splitPageCount = 0;
  splitRange = '1';
  pdfBusy = false;
  pdfStatus = '';

  // 4. QR Codes
  qrMode: 'generate' | 'scan' = 'generate';
  qrText = 'https://surakshalibrary.in';
  qrSize = 240;
  qrColor = '#0f172a';
  qrDecoded = '';
  qrScanStatus = '';

  // 5. OCR
  ocrLang: 'eng' | 'hin' | 'eng+hin' = 'eng';
  ocrFile: File | Blob | null = null;
  ocrPreviewUrl = '';
  ocrText = '';
  ocrBusy = false;
  ocrProgress = 0;
  ocrStatus = '';

  async ngOnInit() {
    this.computeConversion();
    this.routeSub = this.route.queryParamMap.subscribe((params) => {
      const requested = params.get('tool') as UtilTab | null;
      if (requested && ['converter', 'scanner', 'pdf', 'qr', 'ocr'].includes(requested)) {
        this.setTab(requested);
      }
    });
    await this.loadAllHistory();
  }

  ngOnDestroy() {
    this.routeSub?.unsubscribe();
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
  }

  setTab(t: UtilTab) {
    this.tab = t;
    if (t === 'qr' && this.qrMode === 'generate') {
      setTimeout(() => void this.refreshQr());
    }
    if (t === 'scanner' && this.scanSourceLoaded) {
      setTimeout(() => this.renderScanCanvas());
    }
  }

  private showToast(msg: string) {
    this.toast = msg;
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toast = ''), 2400);
  }

  async copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast('Copied to clipboard');
    } catch {
      this.showToast('Copy failed — select text manually');
    }
  }

  private async loadAllHistory() {
    const [c, s, p, q, o] = await Promise.all([
      this.sqlite.getUtilityHistory(this.scope, 'converter'),
      this.sqlite.getUtilityHistory(this.scope, 'scanner'),
      this.sqlite.getUtilityHistory(this.scope, 'pdf'),
      this.sqlite.getUtilityHistory(this.scope, 'qr'),
      this.sqlite.getUtilityHistory(this.scope, 'ocr'),
    ]);
    this.convHistory = c;
    this.scanHistory = s;
    this.pdfHistory = p;
    this.qrHistory = q;
    this.ocrHistory = o;
  }

  private async reloadTool(tool: SqliteUtilityRow['tool']) {
    const rows = await this.sqlite.getUtilityHistory(this.scope, tool);
    if (tool === 'converter') this.convHistory = rows;
    if (tool === 'scanner') this.scanHistory = rows;
    if (tool === 'pdf') this.pdfHistory = rows;
    if (tool === 'qr') this.qrHistory = rows;
    if (tool === 'ocr') this.ocrHistory = rows;
  }

  async deleteHistoryItem(id: string, tool: SqliteUtilityRow['tool']) {
    await this.sqlite.deleteUtilityHistory(this.scope, id);
    await this.reloadTool(tool);
  }

  async clearToolHistory(tool: SqliteUtilityRow['tool']) {
    await this.sqlite.clearUtilityHistory(this.scope, tool);
    await this.reloadTool(tool);
    this.showToast('Local history cleared');
  }

  // ---------- 1. Unit Converter ----------
  get currentCategory(): UnitCategory {
    return this.categories.find((c) => c.id === this.convCatId) || this.categories[0];
  }

  unitLabel(id: string): string {
    return this.currentCategory.units.find((u) => u.id === id)?.label || id;
  }

  selectCategory(id: string) {
    this.convCatId = id;
    const units = this.currentCategory.units;
    this.convFrom = units[0].id;
    this.convTo = units[1]?.id || units[0].id;
    this.computeConversion();
  }

  swapUnits() {
    const tmp = this.convFrom;
    this.convFrom = this.convTo;
    this.convTo = tmp;
    this.computeConversion();
  }

  computeConversion() {
    const val = Number(this.convInput);
    if (!Number.isFinite(val)) {
      this.convOutput = '0';
      return;
    }
    let result = val;
    if (this.convCatId === 'temp') {
      const toC = (v: number, u: string) =>
        u === 'f' ? ((v - 32) * 5) / 9 : u === 'k' ? v - 273.15 : v;
      const fromC = (c: number, u: string) =>
        u === 'f' ? (c * 9) / 5 + 32 : u === 'k' ? c + 273.15 : c;
      result = fromC(toC(val, this.convFrom), this.convTo);
    } else {
      const from = this.currentCategory.units.find((u) => u.id === this.convFrom);
      const to = this.currentCategory.units.find((u) => u.id === this.convTo);
      if (from && to) result = (val * from.factor) / to.factor;
    }
    this.convOutput = Number.isInteger(result)
      ? String(result)
      : Number(result.toPrecision(8)).toString();
  }

  async saveConversion() {
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'converter',
      title: `${this.convInput} ${this.convFrom.toUpperCase()} → ${this.convOutput} ${this.convTo.toUpperCase()}`,
      content: `${this.convInput} ${this.unitLabel(this.convFrom)} = ${this.convOutput} ${this.unitLabel(this.convTo)}`,
      meta: this.currentCategory.label,
    });
    await this.reloadTool('converter');
    this.showToast('Saved locally in SQLite');
  }

  // ---------- 2. Document Scanner ----------
  onScanFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        this.scanImage = img;
        this.scanRotation = 0;
        this.scanSourceLoaded = true;
        setTimeout(() => this.renderScanCanvas());
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  setScanFilter(f: ScanFilter) {
    this.scanFilter = f;
    if (f === 'bw') {
      this.scanBrightness = 110;
      this.scanContrast = 165;
    } else if (f === 'contrast') {
      this.scanBrightness = 105;
      this.scanContrast = 150;
    } else {
      this.scanBrightness = 100;
      this.scanContrast = 100;
    }
    this.renderScanCanvas();
  }

  rotateScan(deg: number) {
    this.scanRotation = (this.scanRotation + deg + 360) % 360;
    this.renderScanCanvas();
  }

  renderScanCanvas() {
    const canvas = this.scanCanvasRef?.nativeElement;
    const img = this.scanImage;
    if (!canvas || !img) return;
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const sw = Math.round(img.naturalWidth * scale);
    const sh = Math.round(img.naturalHeight * scale);
    const sideways = this.scanRotation === 90 || this.scanRotation === 270;
    canvas.width = sideways ? sh : sw;
    canvas.height = sideways ? sw : sh;
    const ctx = canvas.getContext('2d')!;
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((this.scanRotation * Math.PI) / 180);
    const grey = this.scanFilter === 'grayscale' || this.scanFilter === 'bw' ? 'grayscale(100%)' : '';
    ctx.filter = `${grey} brightness(${this.scanBrightness}%) contrast(${this.scanContrast}%)`.trim();
    ctx.drawImage(img, -sw / 2, -sh / 2, sw, sh);
    ctx.restore();

    if (this.scanFilter === 'bw') {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const px = data.data;
      for (let i = 0; i < px.length; i += 4) {
        const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        const v = lum > 152 ? 255 : 0;
        px[i] = px[i + 1] = px[i + 2] = v;
      }
      ctx.putImageData(data, 0, 0);
    }
  }

  downloadScanPng() {
    const canvas = this.scanCanvasRef?.nativeElement;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `suraksha-scan-${Date.now()}.png`;
    a.click();
  }

  async downloadScanPdf() {
    const canvas = this.scanCanvasRef?.nativeElement;
    if (!canvas) return;
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const bytes = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
    if (!bytes) return;
    const img = await doc.embedJpg(await bytes.arrayBuffer());
    const page = doc.addPage([595.28, 841.89]);
    const fit = img.scaleToFit(555, 800);
    page.drawImage(img, {
      x: (595.28 - fit.width) / 2,
      y: (841.89 - fit.height) / 2,
      width: fit.width,
      height: fit.height,
    });
    this.triggerDownload(await doc.save(), `suraksha-scan-${Date.now()}.pdf`, 'application/pdf');
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'pdf',
      title: 'Scanned Document → PDF',
      content: '1 page · A4',
      meta: 'scanner',
    });
    await this.reloadTool('pdf');
  }

  sendScanToOcr() {
    const canvas = this.scanCanvasRef?.nativeElement;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      this.ocrFile = blob;
      this.ocrPreviewUrl = canvas.toDataURL('image/jpeg', 0.88);
      this.tab = 'ocr';
      this.showToast('Scan ready — tap Extract Text');
    }, 'image/jpeg', 0.9);
  }

  async saveScanLocal() {
    const canvas = this.scanCanvasRef?.nativeElement;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.58);
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'scanner',
      title: `Scan ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
      content: dataUrl,
      meta: this.scanFilter,
    });
    await this.reloadTool('scanner');
    this.showToast('Scan saved locally in SQLite');
  }

  // ---------- 3. PDF Tools ----------
  onPdfImagesSelected(e: Event) {
    const files = Array.from((e.target as HTMLInputElement).files || []);
    this.pdfImages = [...this.pdfImages, ...files];
    (e.target as HTMLInputElement).value = '';
  }

  movePdfImage(i: number, delta: number) {
    const j = i + delta;
    if (j < 0 || j >= this.pdfImages.length) return;
    const copy = [...this.pdfImages];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    this.pdfImages = copy;
  }

  async createPdfFromImages() {
    if (!this.pdfImages.length || this.pdfBusy) return;
    this.pdfBusy = true;
    this.pdfStatus = 'Building PDF locally…';
    try {
      const { PDFDocument } = await import('pdf-lib');
      const doc = await PDFDocument.create();
      const [pw, ph] = this.pdfPageSize === 'a4' ? [595.28, 841.89] : [612, 792];
      for (const file of this.pdfImages) {
        const buf = await file.arrayBuffer();
        const embedded =
          file.type === 'image/png' ? await doc.embedPng(buf) : await doc.embedJpg(await this.ensureJpg(file));
        const page = doc.addPage([pw, ph]);
        const fit = embedded.scaleToFit(pw - 36, ph - 36);
        page.drawImage(embedded, {
          x: (pw - fit.width) / 2,
          y: (ph - fit.height) / 2,
          width: fit.width,
          height: fit.height,
        });
      }
      this.triggerDownload(await doc.save(), `suraksha-images-${Date.now()}.pdf`, 'application/pdf');
      await this.sqlite.addUtilityHistory({
        scope: this.scope,
        tool: 'pdf',
        title: `Images → PDF (${this.pdfImages.length} pages)`,
        content: this.pdfPageSize.toUpperCase(),
        meta: 'img2pdf',
      });
      await this.reloadTool('pdf');
      this.pdfStatus = `Created PDF with ${this.pdfImages.length} page(s).`;
    } catch {
      this.pdfStatus = 'Could not create PDF. Check that images are valid JPG/PNG/WebP files.';
    } finally {
      this.pdfBusy = false;
    }
  }

  private async ensureJpg(file: File): Promise<ArrayBuffer> {
    if (file.type === 'image/jpeg') return file.arrayBuffer();
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = rej;
        el.src = url;
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')!.drawImage(img, 0, 0);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.9));
      return await blob!.arrayBuffer();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  onMergePdfsSelected(e: Event) {
    const files = Array.from((e.target as HTMLInputElement).files || []);
    this.mergePdfs = [...this.mergePdfs, ...files];
    (e.target as HTMLInputElement).value = '';
  }

  moveMergePdf(i: number, delta: number) {
    const j = i + delta;
    if (j < 0 || j >= this.mergePdfs.length) return;
    const copy = [...this.mergePdfs];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    this.mergePdfs = copy;
  }

  async mergeSelectedPdfs() {
    if (this.mergePdfs.length < 2 || this.pdfBusy) return;
    this.pdfBusy = true;
    this.pdfStatus = 'Merging PDFs locally…';
    try {
      const { PDFDocument } = await import('pdf-lib');
      const merged = await PDFDocument.create();
      let total = 0;
      for (const f of this.mergePdfs) {
        const src = await PDFDocument.load(await f.arrayBuffer());
        const pages = await merged.copyPages(src, src.getPageIndices());
        pages.forEach((p) => merged.addPage(p));
        total += pages.length;
      }
      this.triggerDownload(await merged.save(), `suraksha-merged-${Date.now()}.pdf`, 'application/pdf');
      await this.sqlite.addUtilityHistory({
        scope: this.scope,
        tool: 'pdf',
        title: `Merged ${this.mergePdfs.length} PDFs`,
        content: `${total} total pages`,
        meta: 'merge',
      });
      await this.reloadTool('pdf');
      this.pdfStatus = `Merged ${this.mergePdfs.length} PDFs (${total} pages).`;
    } catch {
      this.pdfStatus = 'Could not merge PDFs. Ensure none are password-protected.';
    } finally {
      this.pdfBusy = false;
    }
  }

  async onSplitPdfSelected(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.splitPdfFile = file;
    try {
      const { PDFDocument } = await import('pdf-lib');
      const src = await PDFDocument.load(await file.arrayBuffer());
      this.splitPageCount = src.getPageCount();
      this.splitRange = this.splitPageCount > 1 ? `1-${Math.min(2, this.splitPageCount)}` : '1';
      this.pdfStatus = '';
    } catch {
      this.splitPdfFile = null;
      this.splitPageCount = 0;
      this.pdfStatus = 'Could not read PDF file.';
    }
  }

  async extractPdfPages() {
    if (!this.splitPdfFile || this.pdfBusy) return;
    const indices = this.parsePageRange(this.splitRange, this.splitPageCount);
    if (!indices.length) {
      this.pdfStatus = `Enter valid pages between 1 and ${this.splitPageCount}.`;
      return;
    }
    this.pdfBusy = true;
    try {
      const { PDFDocument } = await import('pdf-lib');
      const src = await PDFDocument.load(await this.splitPdfFile.arrayBuffer());
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, indices);
      copied.forEach((p) => out.addPage(p));
      this.triggerDownload(await out.save(), `suraksha-split-${Date.now()}.pdf`, 'application/pdf');
      await this.sqlite.addUtilityHistory({
        scope: this.scope,
        tool: 'pdf',
        title: `Split ${this.splitPdfFile.name}`,
        content: `Pages ${this.splitRange} (${indices.length} extracted)`,
        meta: 'split',
      });
      await this.reloadTool('pdf');
      this.pdfStatus = `Extracted ${indices.length} page(s).`;
    } catch {
      this.pdfStatus = 'Could not extract pages.';
    } finally {
      this.pdfBusy = false;
    }
  }

  private parsePageRange(input: string, max: number): number[] {
    const out = new Set<number>();
    for (const part of input.split(',')) {
      const clean = part.trim();
      if (!clean) continue;
      if (clean.includes('-')) {
        const [a, b] = clean.split('-').map((n) => parseInt(n.trim(), 10));
        if (Number.isFinite(a) && Number.isFinite(b)) {
          for (let i = Math.max(1, a); i <= Math.min(max, b); i++) out.add(i - 1);
        }
      } else {
        const n = parseInt(clean, 10);
        if (Number.isFinite(n) && n >= 1 && n <= max) out.add(n - 1);
      }
    }
    return Array.from(out).sort((a, b) => a - b);
  }

  private triggerDownload(bytes: Uint8Array, filename: string, mime: string) {
    const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // ---------- 4. QR Codes ----------
  async refreshQr() {
    const canvas = this.qrCanvasRef?.nativeElement;
    if (!canvas || !this.qrText.trim()) return;
    try {
      const QRCode = await import('qrcode');
      await QRCode.toCanvas(canvas, this.qrText.trim(), {
        width: this.qrSize,
        margin: 2,
        color: { dark: this.qrColor, light: '#ffffff' },
      });
    } catch {
      // Ignore transient empty input errors
    }
  }

  downloadQr() {
    const canvas = this.qrCanvasRef?.nativeElement;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `suraksha-qr-${Date.now()}.png`;
    a.click();
  }

  async saveQrHistory() {
    if (!this.qrText.trim()) return;
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'qr',
      title: 'Generated QR',
      content: this.qrText.trim(),
      meta: this.qrColor,
    });
    await this.reloadTool('qr');
    this.showToast('QR saved locally in SQLite');
  }

  useSavedQr(text: string) {
    this.qrMode = 'generate';
    this.qrText = text;
    setTimeout(() => void this.refreshQr());
  }

  isSafeUrl(s: string): boolean {
    return /^https?:\/\//i.test(s.trim());
  }

  onQrScanFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.qrScanStatus = 'Scanning QR code…';
    this.qrDecoded = '';
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        try {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
          canvas.width = Math.round(img.naturalWidth * scale);
          canvas.height = Math.round(img.naturalHeight * scale);
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const jsQR = (await import('jsqr')).default;
          const result = jsQR(data.data, data.width, data.height);
          if (result?.data) {
            this.qrDecoded = result.data;
            this.qrScanStatus = '';
            await this.sqlite.addUtilityHistory({
              scope: this.scope,
              tool: 'qr',
              title: 'Scanned QR',
              content: result.data,
              meta: 'scan',
            });
            await this.reloadTool('qr');
          } else {
            this.qrScanStatus = 'No QR code found in this image. Try a clearer, closer photo.';
          }
        } catch {
          this.qrScanStatus = 'Could not scan this image.';
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  // ---------- 5. OCR ----------
  onOcrFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.ocrFile = file;
    this.ocrText = '';
    this.ocrStatus = '';
    const reader = new FileReader();
    reader.onload = () => (this.ocrPreviewUrl = String(reader.result));
    reader.readAsDataURL(file);
  }

  async runOcr() {
    if (!this.ocrFile || this.ocrBusy) return;
    this.ocrBusy = true;
    this.ocrProgress = 0;
    this.ocrStatus = 'Loading OCR engine…';
    try {
      const Tesseract = await import('tesseract.js');
      const result = await Tesseract.recognize(this.ocrFile, this.ocrLang, {
        logger: (m: any) => {
          if (typeof m.progress === 'number') this.ocrProgress = Math.round(m.progress * 100);
          if (m.status) this.ocrStatus = m.status;
        },
      });
      this.ocrText = (result.data.text || '').trim();
      this.ocrStatus = this.ocrText
        ? 'Text extracted locally! Review and save below.'
        : 'No readable text detected in this image.';
    } catch {
      this.ocrStatus = 'OCR failed. Make sure you have internet once to download language data.';
    } finally {
      this.ocrBusy = false;
    }
  }

  downloadOcrTxt() {
    const bytes = new TextEncoder().encode(this.ocrText);
    this.triggerDownload(bytes, `suraksha-ocr-${Date.now()}.txt`, 'text/plain;charset=utf-8');
  }

  async saveOcrHistory() {
    if (!this.ocrText.trim()) return;
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'ocr',
      title: this.ocrText.trim().split('\n')[0].slice(0, 48) || 'OCR Note',
      content: this.ocrText.trim(),
      meta: this.ocrLang,
    });
    await this.reloadTool('ocr');
    this.showToast('OCR note saved locally in SQLite');
  }
}
