import { protectFormula } from './contact';

export type CsvCellInput = string | number | boolean | null | undefined;

/**
 * Détecte le séparateur dominant sur la première ligne non vide hors guillemets.
 * Gère `,`, `;` et tabulation (`\t`).
 */
export function detectCsvDelimiter(text: string): ',' | ';' | '\t' {
  const cleaned = text.replace(/^\uFEFF/, '');
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  let tabs = 0;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '"') {
      if (inQuotes && cleaned[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === '\n' || ch === '\r') {
        if (commas + semicolons + tabs > 0) break;
      } else if (ch === ',') {
        commas++;
      } else if (ch === ';') {
        semicolons++;
      } else if (ch === '\t') {
        tabs++;
      }
    }
  }

  if (semicolons >= commas && semicolons >= tabs && semicolons > 0) return ';';
  if (tabs > commas && tabs > semicolons) return '\t';
  return ',';
}

/**
 * Parseur CSV conforme RFC 4180 :
 * - retire le BOM UTF-8,
 * - gère les champs multi-lignes entre guillemets,
 * - décode les guillemets échappés (`""` → `"`),
 * - conserve les cellules vides pour les lignes de continuation (Odoo).
 */
export function parseCsvText(rawText: string, explicitDelimiter?: ',' | ';' | '\t'): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const delimiter = explicitDelimiter ?? detectCsvDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  // Retirer uniquement les lignes entièrement vides en fin de fichier
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c === '')) {
    rows.pop();
  }

  return rows;
}

function escapeCsvValue(value: CsvCellInput, delimiter: string, protect: boolean): string {
  if (value === null || value === undefined) return '';
  let raw = typeof value === 'boolean' ? (value ? 'TRUE' : 'FALSE') : String(value);
  if (protect) {
    raw = String(protectFormula(raw));
  }
  const needsQuotes =
    raw.includes(delimiter) || raw.includes('"') || raw.includes('\n') || raw.includes('\r');
  if (!needsQuotes) return raw;
  return `"${raw.replace(/"/g, '""')}"`;
}

/**
 * Construit un Blob CSV UTF-8 avec BOM pour compatibilité directe Excel / Odoo.
 */
export function buildCsvBlob(
  rows: Array<Array<CsvCellInput>>,
  delimiter: ',' | ';' = ',',
  options: { protectFormulas?: boolean } = {}
): Blob {
  const protect = options.protectFormulas ?? true;
  const content =
    '\uFEFF' +
    rows
      .map((row) => row.map((cell) => escapeCsvValue(cell, delimiter, protect)).join(delimiter))
      .join('\r\n');
  return new Blob([content], { type: 'text/csv;charset=utf-8;' });
}
