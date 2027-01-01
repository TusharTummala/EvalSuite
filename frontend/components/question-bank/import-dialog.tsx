
"use client";

/*
============================================================================
Question Import Dialog
============================================================================

Purpose:
  Provides an administrative interface for bulk-importing examination
  questions from CSV or JSON files.

Responsibilities:
  - Allows administrators to download the CSV import template.
  - Reads and parses uploaded CSV and JSON files.
  - Validates the parsed file structure and question count.
  - Submits question data to the backend import endpoint.
  - Displays successful imports and individual row failures.
  - Invalidates related React Query caches after import.
  - Resets dialog state when the dialog is closed.

============================================================================
*/

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { api, errorMessage } from "@/lib/api";
import { CSV_TEMPLATE, csvToImportRows, type ImportRow } from "@/lib/csv";

/*
 * FR-17: Provides bulk question import from CSV or JSON files using
 * the supported question import format.
 *
 * Maintains the selected file data, import progress, and submission results.
 */
export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();

  // Provides access to the native file input for resetting its selected value.
  const fileRef = useRef<HTMLInputElement>(null);

  // Stores parsed question rows, the selected filename, and import status.
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ imported: number; failed: { row: number; error: string }[] } | null>(null);

  /*
   * Clears the selected file, parsed rows, and previous import results.
   * Also resets the native file input so the same file can be selected again.
   */
  function reset() {
    setRows(null);
    setFileName("");
    setResult(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  /*
   * Reads and parses the selected file.
   *
   * JSON files are parsed directly, while other accepted files are processed
   * using the CSV import parser. Rejects empty imports and files containing
   * more than 1000 question records.
   */
  async function onFile(file: File | undefined) {
    if (!file) return;
    setResult(null);
    try {
      const text = await file.text();
      const parsed: ImportRow[] = file.name.toLowerCase().endsWith(".json") ? (JSON.parse(text) as ImportRow[]) : csvToImportRows(text);
      if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("No questions found in the file");
      if (parsed.length > 1000) throw new Error("A file can contain at most 1000 questions");
      setRows(parsed);
      setFileName(file.name);
    } catch (e) {
      // Reports parsing or validation errors and clears the current selection.
      toast.error(errorMessage(e));
      reset();
    }
  }

  /*
   * Submits the parsed question records to the backend bulk-import endpoint.
   * Stores the returned import summary, refreshes question-related queries,
   * and displays a success notification when every row is imported.
   */
  async function submit() {
    if (!rows) return;
    setBusy(true);
    try {
      const res = await api<{ imported: number; failed: { row: number; error: string }[] }>("/admin/questions/import", { method: "POST", body: { items: rows } });
      setResult(res);

      // Refreshes cached data that may be affected by the imported questions.
      qc.invalidateQueries({ queryKey: ["questions"] });
      qc.invalidateQueries({ queryKey: ["subjects"] });
      qc.invalidateQueries({ queryKey: ["categories"] });

      if (res.failed.length === 0) toast.success(`Imported ${res.imported} question(s)`);
    } catch (e) {
      // Displays the normalized API or network error.
      toast.error(errorMessage(e));
    } finally {
      // Clears the submission state regardless of the request outcome.
      setBusy(false);
    }
  }

  /*
   * Generates a downloadable CSV file using the predefined import template.
   * Creates a temporary object URL, triggers the browser download, and
   * revokes the URL afterward.
   */
  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "evalsuite-question-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // Clears previous import state whenever the dialog is closed.
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent title="Import questions" description="Upload a CSV (or JSON) file. Subjects and categories are created automatically when missing.">
        <div className="space-y-4">
          {/* Provides the predefined CSV template for preparing import records. */}
          <Button type="button" variant="secondary" size="sm" onClick={downloadTemplate}>
            <Download className="size-4" /> Download CSV template
          </Button>

          <div>
            <label htmlFor="import-file" className="mb-1 block text-sm font-medium">
              File
            </label>
            {/* Accepts CSV and JSON files and processes the selected file. */}
            <input
              id="import-file"
              ref={fileRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="block w-full text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </div>

          {/* Displays the parsed record count, filename, and first question preview. */}
          {rows && !result && (
            <p className="rounded-lg bg-muted p-3 text-sm">
              <strong>{rows.length}</strong> question(s) found in <span className="font-mono text-xs">{fileName}</span>. First: “{rows[0].text.slice(0, 80)}”
            </p>
          )}

          {/* Displays the backend import summary and any records that failed. */}
          {result && (
            <div className="space-y-2 text-sm" role="status">
              <p className="font-medium text-success">Imported {result.imported} question(s).</p>
              {result.failed.length > 0 && (
                <div className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-danger">
                  <p className="font-medium">{result.failed.length} row(s) skipped:</p>
                  <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-auto pl-5">
                    {result.failed.map((f) => (
                      <li key={f.row}>
                        Row {f.row}: {f.error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Provides dialog dismissal and conditionally available import actions. */}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {result ? "Done" : "Cancel"}
            </Button>
            {!result && (
              <Button onClick={submit} disabled={!rows} loading={busy}>
                <Upload className="size-4" /> Import
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
