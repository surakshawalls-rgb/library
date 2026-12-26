import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SqliteService, SqliteUtilityRow } from '../core/storage/sqlite.service';
import { AuthService } from '../services/auth.service';

interface EduRow {
  degree: string;
  institute: string;
  year: string;
  score: string;
}

interface ExpRow {
  role: string;
  company: string;
  period: string;
  details: string;
}

interface ProjRow {
  title: string;
  tech: string;
  details: string;
}

interface ResumeData {
  name: string;
  headline: string;
  email: string;
  phone: string;
  city: string;
  link: string;
  summary: string;
  skills: string;
  languages: string;
  certs: string;
  template: 'indigo' | 'classic';
  education: EduRow[];
  experience: ExpRow[];
  projects: ProjRow[];
}

function emptyResume(): ResumeData {
  return {
    name: '',
    headline: 'Aspiring Software Engineer / Graduate',
    email: '',
    phone: '',
    city: '',
    link: '',
    summary: '',
    skills: 'MS Office, Communication, Problem Solving, Python, SQL',
    languages: 'English, Hindi',
    certs: '',
    template: 'indigo',
    education: [{ degree: 'B.A. / B.Sc. / B.Tech', institute: '', year: '2026', score: '' }],
    experience: [],
    projects: [],
  };
}

@Component({
  standalone: true,
  selector: 'sl-resume-builder',
  imports: [CommonModule, FormsModule],
  template: `
    <main class="rb-page">
      <header class="top">
        <div class="title-row">
          <h1 class="page-title"><span class="material-icons">description</span>Resume Builder</h1>
          <span class="local-pill"><span class="material-icons">storage</span>Offline · Local SQLite</span>
        </div>
        <p class="page-sub">Create a clean, ATS-friendly PDF resume right on your device — drafts stay private in SQLite.</p>
      </header>

      <div class="top-bar">
        <div class="seg">
          <button type="button" [class.active]="data.template === 'indigo'" (click)="data.template = 'indigo'">Modern Indigo</button>
          <button type="button" [class.active]="data.template === 'classic'" (click)="data.template = 'classic'">Classic ATS</button>
        </div>
        <div class="seg mobile-only">
          <button type="button" [class.active]="mobileTab === 'edit'" (click)="mobileTab = 'edit'">Edit</button>
          <button type="button" [class.active]="mobileTab === 'preview'" (click)="mobileTab = 'preview'">Preview</button>
        </div>
        <div class="bar-acts">
          <button type="button" class="btn secondary sm" (click)="saveDraft()">
            <span class="material-icons">save</span>Save Draft
          </button>
          <button type="button" class="btn primary sm" [disabled]="exporting || !data.name.trim()" (click)="exportPdf()">
            <span class="material-icons">download</span>{{ exporting ? 'Building…' : 'Download PDF' }}
          </button>
        </div>
      </div>

      <div class="split">
        <!-- EDITOR FORM -->
        <section class="card form-col" [class.hide-mob]="mobileTab === 'preview'">
          <h3>Personal Details</h3>
          <div class="grid-2">
            <label>Full Name *<input [(ngModel)]="data.name" placeholder="e.g. Priya Sharma" /></label>
            <label>Headline / Role<input [(ngModel)]="data.headline" placeholder="Fresher · B.Tech CSE" /></label>
            <label>Phone<input [(ngModel)]="data.phone" placeholder="+91 9876543210" /></label>
            <label>Email<input [(ngModel)]="data.email" placeholder="priya@email.com" /></label>
            <label>City / State<input [(ngModel)]="data.city" placeholder="Prayagraj, UP" /></label>
            <label>LinkedIn / GitHub<input [(ngModel)]="data.link" placeholder="linkedin.com/in/..." /></label>
          </div>

          <label>Career Objective / Summary
            <textarea rows="3" [(ngModel)]="data.summary" placeholder="Motivated graduate seeking an opportunity to contribute..."></textarea>
          </label>

          <h3>Education <button type="button" class="add-mini" (click)="addEdu()">+ Add</button></h3>
          <div class="repeat-box" *ngFor="let e of data.education; let i = index">
            <div class="grid-2">
              <label>Degree / Class<input [(ngModel)]="e.degree" placeholder="B.Sc. / 12th / 10th" /></label>
              <label>Year<input [(ngModel)]="e.year" placeholder="2025" /></label>
              <label>Institute / Board<input [(ngModel)]="e.institute" placeholder="University / School" /></label>
              <label>Percentage / CGPA<input [(ngModel)]="e.score" placeholder="82% / 8.4 CGPA" /></label>
            </div>
            <button type="button" class="rm-mini" (click)="data.education.splice(i, 1)">Remove</button>
          </div>

          <h3>Experience / Internships <button type="button" class="add-mini" (click)="addExp()">+ Add</button></h3>
          <div class="repeat-box" *ngFor="let x of data.experience; let i = index">
            <div class="grid-2">
              <label>Role / Title<input [(ngModel)]="x.role" placeholder="Intern / Executive" /></label>
              <label>Duration<input [(ngModel)]="x.period" placeholder="Jun 2025 – Aug 2025" /></label>
            </div>
            <label>Company / Organization<input [(ngModel)]="x.company" /></label>
            <label>Key Highlights (one per line)<textarea rows="2" [(ngModel)]="x.details"></textarea></label>
            <button type="button" class="rm-mini" (click)="data.experience.splice(i, 1)">Remove</button>
          </div>

          <h3>Projects <button type="button" class="add-mini" (click)="addProj()">+ Add</button></h3>
          <div class="repeat-box" *ngFor="let p of data.projects; let i = index">
            <div class="grid-2">
              <label>Project Title<input [(ngModel)]="p.title" /></label>
              <label>Tools / Tech<input [(ngModel)]="p.tech" /></label>
            </div>
            <label>Description<textarea rows="2" [(ngModel)]="p.details"></textarea></label>
            <button type="button" class="rm-mini" (click)="data.projects.splice(i, 1)">Remove</button>
          </div>

          <h3>Skills, Languages &amp; Certifications</h3>
          <label>Skills (comma separated)<input [(ngModel)]="data.skills" placeholder="Excel, SQL, Python, Teamwork" /></label>
          <label>Languages Known<input [(ngModel)]="data.languages" placeholder="English, Hindi" /></label>
          <label>Certifications / Achievements (one per line)<textarea rows="2" [(ngModel)]="data.certs"></textarea></label>
        </section>

        <!-- LIVE PREVIEW -->
        <section class="card preview-col" [class.hide-mob]="mobileTab === 'edit'">
          <div class="paper" [class.indigo]="data.template === 'indigo'" [class.classic]="data.template === 'classic'">
            <div class="p-head">
              <h2>{{ data.name || 'Your Full Name' }}</h2>
              <p class="p-role" *ngIf="data.headline">{{ data.headline }}</p>
              <p class="p-contact">
                {{ contactLine || 'Phone · Email · City' }}
              </p>
            </div>

            <div class="p-sec" *ngIf="data.summary.trim()">
              <h4>OBJECTIVE</h4>
              <p>{{ data.summary }}</p>
            </div>

            <div class="p-sec" *ngIf="skillList.length">
              <h4>SKILLS</h4>
              <div class="skill-chips">
                <span *ngFor="let s of skillList">{{ s }}</span>
              </div>
            </div>

            <div class="p-sec" *ngIf="data.education.length">
              <h4>EDUCATION</h4>
              <div class="p-item" *ngFor="let e of data.education">
                <div class="p-row">
                  <strong>{{ e.degree }}</strong>
                  <span>{{ e.year }}</span>
                </div>
                <small>{{ e.institute }}{{ e.score ? ' · ' + e.score : '' }}</small>
              </div>
            </div>

            <div class="p-sec" *ngIf="data.experience.length">
              <h4>EXPERIENCE</h4>
              <div class="p-item" *ngFor="let x of data.experience">
                <div class="p-row">
                  <strong>{{ x.role }} — {{ x.company }}</strong>
                  <span>{{ x.period }}</span>
                </div>
                <p class="pre">{{ x.details }}</p>
              </div>
            </div>

            <div class="p-sec" *ngIf="data.projects.length">
              <h4>PROJECTS</h4>
              <div class="p-item" *ngFor="let p of data.projects">
                <div class="p-row">
                  <strong>{{ p.title }}</strong>
                  <span>{{ p.tech }}</span>
                </div>
                <p>{{ p.details }}</p>
              </div>
            </div>

            <div class="p-sec" *ngIf="data.certs.trim()">
              <h4>CERTIFICATIONS &amp; ACHIEVEMENTS</h4>
              <p class="pre">{{ data.certs }}</p>
            </div>

            <div class="p-sec" *ngIf="data.languages.trim()">
              <h4>LANGUAGES</h4>
              <p>{{ data.languages }}</p>
            </div>
          </div>
        </section>
      </div>

      <!-- Saved Drafts -->
      <section class="card" *ngIf="drafts.length">
        <div class="hist-head">
          <h3>Saved Drafts (Local SQLite)</h3>
          <button type="button" class="link-btn" (click)="clearDrafts()">Clear all</button>
        </div>
        <div class="hist-item" *ngFor="let d of drafts">
          <div>
            <strong>{{ d.title }}</strong>
            <small>{{ d.created_at | date : 'd MMM y, h:mm a' }}</small>
          </div>
          <div class="row-mini">
            <button type="button" class="link-btn" (click)="loadDraft(d)">Load</button>
            <button type="button" class="icon-del" (click)="deleteDraft(d.id)" aria-label="Delete">
              <span class="material-icons">delete_outline</span>
            </button>
          </div>
        </div>
      </section>

      <div class="toast-bar" *ngIf="toast">{{ toast }}</div>
    </main>
  `,
  styles: [
    `
      :host { display: block; }
      .rb-page { max-width: 1180px; margin: 0 auto; padding: clamp(14px, 3vw, 28px); color: var(--ink, #0f172a); box-sizing: border-box; }
      .top { margin-bottom: 12px; }
      .title-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
      .page-title { display: flex; align-items: center; gap: 10px; margin: 0; font-size: clamp(22px, 3vw, 30px); font-weight: 800; letter-spacing: -0.02em; }
      .page-title .material-icons { color: #4f46e5; font-size: 28px; }
      .local-pill { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: rgba(16,185,129,0.14); color: #047857; }
      .local-pill .material-icons { font-size: 15px; }
      :host-context([data-theme='dark']) .local-pill { color: #6ee7b7; }
      .page-sub { margin: 4px 0 0; font-size: 14px; color: var(--muted, #475569); }

      .top-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
      .seg { display: flex; gap: 6px; flex-wrap: wrap; }
      .seg button { width: auto !important; margin: 0 !important; min-height: 36px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--edge, #e2e8f0); background: var(--surface, #fff); color: var(--ink, #0f172a); font-size: 12.5px; font-weight: 700; cursor: pointer; }
      .seg button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
      .mobile-only { display: none; }
      .bar-acts { display: flex; gap: 8px; flex-wrap: wrap; }

      .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; align-items: start; margin-bottom: 14px; }
      .card { background: var(--surface, #fff); border: 1px solid var(--edge, #e2e8f0); border-radius: 16px; padding: 16px; margin-bottom: 14px; }
      .form-col h3 { display: flex; align-items: center; justify-content: space-between; margin: 14px 0 8px; font-size: 14.5px; color: var(--ink, #0f172a); }
      .form-col h3:first-child { margin-top: 0; }
      .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-bottom: 8px; }
      label { display: grid; gap: 4px; font-size: 12px; font-weight: 700; color: var(--muted, #475569); margin-bottom: 6px; }
      input, textarea {
        width: 100%; box-sizing: border-box; min-height: 40px; padding: 8px 10px;
        border-radius: 9px; border: 1px solid var(--edge, #cbd5e1); background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a); font: 500 13.5px var(--sl-font, Inter, system-ui, sans-serif);
      }
      textarea { resize: vertical; }
      .repeat-box { padding: 10px; border-radius: 12px; border: 1px solid var(--edge, #e2e8f0); background: var(--bg, #f8fafc); margin-bottom: 8px; }
      .add-mini { width: auto !important; margin: 0 !important; min-height: 28px; padding: 0 10px; border-radius: 8px; border: none; background: var(--tint, #eef2ff); color: #4f46e5; font-size: 12px; font-weight: 700; cursor: pointer; }
      .rm-mini { width: auto !important; margin: 0 !important; min-height: 26px; padding: 0 8px; border-radius: 7px; border: none; background: rgba(225,29,72,0.1); color: #be123c; font-size: 11.5px; font-weight: 700; cursor: pointer; }

      /* Printable Paper Preview (always crisp white) */
      .preview-col { background: var(--bg, #e2e8f0); padding: 14px; }
      .paper { background: #ffffff; color: #0f172a; padding: 24px 26px; border-radius: 6px; box-shadow: 0 6px 24px rgba(15,23,42,0.14); font: 12.5px/1.48 Inter, Arial, sans-serif; min-height: 520px; }
      .paper .p-head { padding-bottom: 10px; margin-bottom: 12px; border-bottom: 2px solid #0f172a; }
      .paper.indigo .p-head { border-bottom-color: #4f46e5; }
      .paper h2 { margin: 0; font-size: 21px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
      .paper.indigo h2 { color: #312e81; }
      .p-role { margin: 2px 0 4px; font-size: 13px; font-weight: 600; color: #4f46e5; }
      .paper.classic .p-role { color: #334155; }
      .p-contact { margin: 0; font-size: 11.5px; color: #475569; word-break: break-word; }
      .p-sec { margin-bottom: 12px; }
      .p-sec h4 { margin: 0 0 5px; font-size: 11px; letter-spacing: 0.08em; font-weight: 800; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; }
      .paper.indigo .p-sec h4 { color: #4f46e5; border-bottom-color: #c7d2fe; }
      .p-sec p { margin: 0; color: #1e293b; font-size: 12px; }
      .pre { white-space: pre-wrap; }
      .p-item { margin-bottom: 7px; }
      .p-row { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .p-row strong { font-size: 12.5px; color: #0f172a; }
      .p-row span { font-size: 11.5px; color: #475569; font-weight: 600; }
      .p-item small { color: #475569; font-size: 11.5px; }
      .skill-chips { display: flex; flex-wrap: wrap; gap: 5px; }
      .skill-chips span { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; background: #eef2ff; color: #3730a3; }
      .paper.classic .skill-chips span { background: #f1f5f9; color: #0f172a; }

      .btn { display: inline-flex; align-items: center; gap: 5px; width: auto !important; margin: 0 !important; min-height: 36px; padding: 0 13px; border-radius: 10px; border: none; font: 700 12.5px var(--sl-font, Inter, system-ui, sans-serif); cursor: pointer; }
      .btn .material-icons { font-size: 17px; }
      .btn.primary { background: #4f46e5; color: #fff; }
      .btn.secondary { background: var(--tint, #eef2ff); color: var(--accent, #4f46e5); }
      .btn:disabled { opacity: 0.45; cursor: not-allowed; }

      .hist-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
      .hist-head h3 { margin: 0; font-size: 14.5px; }
      .hist-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--edge, #e2e8f0); background: var(--bg, #f8fafc); margin-bottom: 6px; }
      .hist-item strong { display: block; font-size: 13.5px; }
      .hist-item small { font-size: 12px; color: var(--muted, #64748b); }
      .row-mini { display: flex; align-items: center; gap: 6px; }
      .link-btn { width: auto !important; min-height: 28px !important; padding: 0 6px !important; margin: 0 !important; background: none !important; border: none !important; color: #4f46e5; font-size: 12px; font-weight: 700; cursor: pointer; }
      .icon-del { width: 32px !important; height: 32px; min-height: 32px !important; padding: 0 !important; margin: 0 !important; border-radius: 8px; border: none; background: rgba(225,29,72,0.1); color: #be123c; display: grid; place-items: center; cursor: pointer; }
      .icon-del .material-icons { font-size: 17px; }
      .toast-bar { position: fixed; bottom: 84px; left: 50%; transform: translateX(-50%); padding: 10px 18px; border-radius: 999px; background: #0f172a; color: #fff; font-size: 13px; font-weight: 700; z-index: 500; }

      @media (max-width: 880px) {
        .split { grid-template-columns: 1fr; }
        .mobile-only { display: flex; }
        .hide-mob { display: none; }
        .grid-2 { grid-template-columns: 1fr; }
      }
    `,
  ],
})
export class ResumeBuilderComponent implements OnInit {
  private sqlite = inject(SqliteService);
  private auth = inject(AuthService);

  private get scope(): string {
    return this.auth.currentUserValue?.id ? `account:${this.auth.currentUserValue.id}` : 'public';
  }

  data: ResumeData = emptyResume();
  mobileTab: 'edit' | 'preview' = 'edit';
  drafts: SqliteUtilityRow[] = [];
  exporting = false;
  toast = '';

  get contactLine(): string {
    return [this.data.phone, this.data.email, this.data.city, this.data.link]
      .map((s) => s.trim())
      .filter(Boolean)
      .join('  ·  ');
  }

  get skillList(): string[] {
    return this.data.skills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async ngOnInit() {
    const u = this.auth.currentUserValue;
    if (u) {
      this.data.name = u.profile.name || u.full_name || '';
      this.data.email = u.profile.gmail || u.email || '';
      this.data.phone = u.profile.mobile || '';
    }
    this.drafts = await this.sqlite.getUtilityHistory(this.scope, 'resume');
  }

  addEdu() {
    this.data.education.push({ degree: '', institute: '', year: '', score: '' });
  }

  addExp() {
    this.data.experience.push({ role: '', company: '', period: '', details: '' });
  }

  addProj() {
    this.data.projects.push({ title: '', tech: '', details: '' });
  }

  async saveDraft() {
    const label = (this.data.name.trim() || 'Untitled Resume') + ` (${this.data.template})`;
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'resume',
      title: label,
      content: JSON.stringify(this.data),
      meta: this.data.template,
    });
    this.drafts = await this.sqlite.getUtilityHistory(this.scope, 'resume');
    this.flash('Draft saved locally in SQLite');
  }

  loadDraft(d: SqliteUtilityRow) {
    try {
      this.data = { ...emptyResume(), ...JSON.parse(d.content) };
      this.flash('Draft loaded');
    } catch {
      this.flash('Could not load draft');
    }
  }

  async deleteDraft(id: string) {
    await this.sqlite.deleteUtilityHistory(this.scope, id);
    this.drafts = await this.sqlite.getUtilityHistory(this.scope, 'resume');
  }

  async clearDrafts() {
    await this.sqlite.clearUtilityHistory(this.scope, 'resume');
    this.drafts = [];
    this.flash('Drafts cleared');
  }

  async exportPdf() {
    if (this.exporting || !this.data.name.trim()) return;
    this.exporting = true;
    try {
      const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
      const doc = await PDFDocument.create();
      const regular = await doc.embedFont(StandardFonts.Helvetica);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);

      const safe = (t: string) => t.replace(/[^\x20-\x7E\n]/g, ' ');
      const W = 595.28;
      const H = 841.89;
      const margin = 46;
      const maxW = W - margin * 2;
      const accent = this.data.template === 'indigo' ? rgb(0.31, 0.27, 0.9) : rgb(0.06, 0.09, 0.16);
      const ink = rgb(0.06, 0.09, 0.16);
      const muted = rgb(0.3, 0.35, 0.42);

      let page = doc.addPage([W, H]);
      let y = H - margin;

      const ensureSpace = (need = 22) => {
        if (y - need < margin) {
          page = doc.addPage([W, H]);
          y = H - margin;
        }
      };

      const wrapText = (text: string, size: number, font = regular): string[] => {
        const lines: string[] = [];
        for (const para of safe(text).split('\n')) {
          const words = para.split(/\s+/).filter(Boolean);
          let line = '';
          for (const w of words) {
            const test = line ? `${line} ${w}` : w;
            if (font.widthOfTextAtSize(test, size) <= maxW) {
              line = test;
            } else {
              if (line) lines.push(line);
              line = w;
            }
          }
          if (line) lines.push(line);
        }
        return lines;
      };

      const drawSection = (title: string) => {
        y -= 10;
        ensureSpace(26);
        page.drawText(title, { x: margin, y, size: 10, font: bold, color: accent });
        y -= 5;
        page.drawLine({
          start: { x: margin, y },
          end: { x: W - margin, y },
          thickness: 0.9,
          color: this.data.template === 'indigo' ? rgb(0.78, 0.82, 0.99) : rgb(0.78, 0.82, 0.87),
        });
        y -= 13;
      };

      // Header
      page.drawText(safe(this.data.name.trim()), { x: margin, y, size: 22, font: bold, color: accent });
      y -= 18;
      if (this.data.headline.trim()) {
        page.drawText(safe(this.data.headline.trim()), { x: margin, y, size: 11.5, font: bold, color: muted });
        y -= 14;
      }
      if (this.contactLine) {
        page.drawText(safe(this.contactLine.replace(/·/g, '|')), { x: margin, y, size: 9.5, font: regular, color: muted });
        y -= 10;
      }
      page.drawLine({ start: { x: margin, y }, end: { x: W - margin, y }, thickness: 1.8, color: accent });
      y -= 6;

      if (this.data.summary.trim()) {
        drawSection('OBJECTIVE');
        for (const l of wrapText(this.data.summary, 10)) {
          ensureSpace(14);
          page.drawText(l, { x: margin, y, size: 10, font: regular, color: ink });
          y -= 13.5;
        }
      }

      if (this.skillList.length) {
        drawSection('SKILLS');
        for (const l of wrapText(this.skillList.join('  |  '), 10)) {
          ensureSpace(14);
          page.drawText(l, { x: margin, y, size: 10, font: regular, color: ink });
          y -= 13.5;
        }
      }

      if (this.data.education.length) {
        drawSection('EDUCATION');
        for (const e of this.data.education) {
          ensureSpace(28);
          page.drawText(safe(e.degree || 'Degree'), { x: margin, y, size: 10.5, font: bold, color: ink });
          if (e.year) {
            const yrW = bold.widthOfTextAtSize(safe(e.year), 9.5);
            page.drawText(safe(e.year), { x: W - margin - yrW, y, size: 9.5, font: bold, color: muted });
          }
          y -= 13;
          const sub = [e.institute, e.score].filter(Boolean).join(' - ');
          if (sub) {
            page.drawText(safe(sub), { x: margin, y, size: 9.5, font: regular, color: muted });
            y -= 14;
          }
        }
      }

      if (this.data.experience.length) {
        drawSection('EXPERIENCE');
        for (const x of this.data.experience) {
          ensureSpace(28);
          const head = [x.role, x.company].filter(Boolean).join(' - ');
          page.drawText(safe(head || 'Experience'), { x: margin, y, size: 10.5, font: bold, color: ink });
          if (x.period) {
            const pW = regular.widthOfTextAtSize(safe(x.period), 9);
            page.drawText(safe(x.period), { x: W - margin - pW, y, size: 9, font: regular, color: muted });
          }
          y -= 13;
          for (const l of wrapText(x.details || '', 9.5)) {
            ensureSpace(13);
            page.drawText(l, { x: margin, y, size: 9.5, font: regular, color: ink });
            y -= 12.5;
          }
          y -= 4;
        }
      }

      if (this.data.projects.length) {
        drawSection('PROJECTS');
        for (const p of this.data.projects) {
          ensureSpace(28);
          page.drawText(safe(p.title || 'Project'), { x: margin, y, size: 10.5, font: bold, color: ink });
          if (p.tech) {
            const tW = regular.widthOfTextAtSize(safe(p.tech), 9);
            page.drawText(safe(p.tech), { x: W - margin - tW, y, size: 9, font: regular, color: muted });
          }
          y -= 13;
          for (const l of wrapText(p.details || '', 9.5)) {
            ensureSpace(13);
            page.drawText(l, { x: margin, y, size: 9.5, font: regular, color: ink });
            y -= 12.5;
          }
          y -= 4;
        }
      }

      if (this.data.certs.trim()) {
        drawSection('CERTIFICATIONS & ACHIEVEMENTS');
        for (const l of wrapText(this.data.certs, 9.5)) {
          ensureSpace(13);
          page.drawText(l, { x: margin, y, size: 9.5, font: regular, color: ink });
          y -= 12.5;
        }
      }

      if (this.data.languages.trim()) {
        drawSection('LANGUAGES');
        page.drawText(safe(this.data.languages), { x: margin, y, size: 10, font: regular, color: ink });
      }

      const bytes = await doc.save();
      const blob = new Blob(
        [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
        { type: 'application/pdf' }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.data.name.trim().toLowerCase().replace(/\s+/g, '-')}-resume.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      this.flash('Resume PDF downloaded!');
    } catch {
      this.flash('Could not generate PDF.');
    } finally {
      this.exporting = false;
    }
  }

  private flash(msg: string) {
    this.toast = msg;
    setTimeout(() => (this.toast = ''), 2400);
  }
}
