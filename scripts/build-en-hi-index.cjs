// Pre-compiles public/disctionary/English-Hindi.csv into compact, deduplicated JSON
// preserving the original CSV untouched.
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(process.cwd(), 'public', 'disctionary', 'English-Hindi.csv');
const out = path.join(process.cwd(), 'public', 'disctionary', 'en-hi-index.json');

const text = fs.readFileSync(src, 'utf8');

// RFC-4180 CSV parser (handles quoted fields, escaped quotes, embedded newlines)
function parseCsv(input) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const posShort = (raw) => {
  const g = (raw || '').trim().toLowerCase();
  if (!g) return '';
  if (g.includes('noun')) return 'n.';
  if (g.includes('verb')) return 'v.';
  if (g.includes('adj')) return 'adj.';
  if (g.includes('adv')) return 'adv.';
  if (g.includes('prep')) return 'prep.';
  if (g.includes('conj')) return 'conj.';
  if (g.includes('pron')) return 'pron.';
  if (g.includes('suffix')) return 'suf.';
  if (g.includes('prefix')) return 'pref.';
  return g.slice(0, 6);
};

const rows = parseCsv(text);
const map = new Map(); // key -> { p: pos, h: Set<string> }

for (let i = 1; i < rows.length; i++) {
  const [rawEn, rawHi, rawPos] = rows[i];
  if (!rawEn || !rawHi) continue;
  const cleanEn = rawEn
    .replace(/[\r\n]+/g, ' ')
    .replace(/^[*"'.\/\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const cleanHi = rawHi
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[.।,\s]+$/, '')
    .trim();

  if (!cleanEn || cleanEn.length < 2 || !/[a-z]/i.test(cleanEn)) continue;
  if (!cleanHi) continue;

  let entry = map.get(cleanEn);
  if (!entry) {
    entry = { p: posShort(rawPos), h: new Set() };
    map.set(cleanEn, entry);
  } else if (!entry.p && rawPos) {
    entry.p = posShort(rawPos);
  }
  if (entry.h.size < 4) entry.h.add(cleanHi);
}

// Compact format: { [englishLower]: "hindi1 · hindi2|pos" }
const compact = {};
for (const [k, v] of Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
  const hiStr = Array.from(v.h).join(' · ');
  compact[k] = v.p ? `${hiStr}|${v.p}` : hiStr;
}

fs.writeFileSync(out, JSON.stringify(compact), 'utf8');
const sizeMb = (fs.statSync(out).size / (1024 * 1024)).toFixed(2);
console.log(
  `Built en-hi-index.json: ${Object.keys(compact).length} unique English-Hindi entries (${sizeMb} MB)`
);
console.log('Sample private:', compact['private']);
console.log('Sample education:', compact['education']);
console.log('Sample library:', compact['library']);
