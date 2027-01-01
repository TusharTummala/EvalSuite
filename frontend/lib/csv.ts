/** Minimal RFC 4180 CSV parser and the mapping used by the question bank importer. */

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

const num = (v: string | undefined) => (v && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : undefined);

/** Convert CSV text (header row required) to the API's import rows. Matches the export format. */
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

export const CSV_TEMPLATE =
  "kind,text,option_1,option_2,option_3,option_4,option_5,option_6,correct,subject,category,difficulty,marks,negative_marks,explanation\n" +
  'mcq,"What is 2 + 2?",3,4,5,6,,,2,Mathematics,Arithmetic,easy,1,0.25,"Basic addition"\n' +
  'true_false,"The Earth orbits the Sun.",,,,,,,true,Science,Astronomy,easy,1,0,\n';
