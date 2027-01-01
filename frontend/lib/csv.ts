
/*
============================================================================
CSV Parsing and Question Import Utilities
============================================================================

Purpose:
  Provides CSV parsing and conversion utilities for the EvalSuite
  question bank importer.

Responsibilities:
  - Parses CSV content into rows and individual cell values.
  - Handles quoted fields, escaped quotes, commas, and line breaks.
  - Converts question bank CSV records into import payloads.
  - Supports optional question metadata and numeric marking values.
  - Provides a predefined CSV template matching the export format.

============================================================================
*/

/*
============================================================================
CSV Parser
============================================================================
*/

// Parses CSV text into a two-dimensional array of strings.
// Supports quoted fields, escaped double quotes, embedded commas,
// and embedded line breaks. Removes a leading UTF-8 BOM and skips
// rows containing only whitespace.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

/*
============================================================================
Question Import Data Model
============================================================================
*/

// Represents a question record converted from CSV.
// Optional properties allow the importer to accept rows with omitted
// question metadata or marking configuration.
export interface ImportRow {
  kind?: string;
  text: string;
  options: string[];
  correct: string;
  subject: string;
  category?: string;
  difficulty?: string;
  marks?: number;
  negative_marks?: number;
  explanation?: string;
}

/*
============================================================================
Numeric Field Conversion
============================================================================
*/

// Converts a non-empty numeric string into a number.
// Returns undefined for missing, blank, or non-numeric values.
const num = (v: string | undefined) => (v && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : undefined);

/*
============================================================================
CSV-to-Import Mapping
============================================================================
*/

// Converts CSV text with a header row into question import records.
// Column names are matched case-insensitively after trimming whitespace.
// Supports up to six options and maps optional fields when present.
export function csvToImportRows(text: string): ImportRow[] {
  const [header, ...body] = parseCsv(text);
  if (!header) return [];
  const idx = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const get = (r: string[], name: string) => {
    const i = idx(name);
    return i >= 0 ? (r[i] ?? "").trim() : "";
  };
  return body.map((r) => ({
    kind: get(r, "kind") || undefined,
    text: get(r, "text"),
    options: [1, 2, 3, 4, 5, 6].map((n) => get(r, `option_${n}`)).filter(Boolean),
    correct: get(r, "correct"),
    subject: get(r, "subject"),
    category: get(r, "category") || undefined,
    difficulty: get(r, "difficulty") || undefined,
    marks: num(get(r, "marks")),
    negative_marks: num(get(r, "negative_marks")),
    explanation: get(r, "explanation") || undefined,
  }));
}

/*
============================================================================
CSV Import Template
============================================================================
*/

// Provides a sample CSV document containing the expected column headers
// and example MCQ and True/False question records.
export const CSV_TEMPLATE =
  "kind,text,option_1,option_2,option_3,option_4,option_5,option_6,correct,subject,category,difficulty,marks,negative_marks,explanation\n" +
  'mcq,"What is 2 + 2?",3,4,5,6,,,2,Mathematics,Arithmetic,easy,1,0.25,"Basic addition"\n' +
  'true_false,"The Earth orbits the Sun.",,,,,,,true,Science,Astronomy,easy,1,0,\n';
