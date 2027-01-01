
/*
============================================================================
Frontend Utility Tests
============================================================================

Purpose:
  Validates shared frontend utility functions used throughout EvalSuite.

Responsibilities:
  - Tests CSV parsing and question import row conversion.
  - Tests clock, duration, and number formatting.
  - Tests conversion between local datetime inputs and timestamps.
  - Tests URL query-string generation and empty-value handling.

============================================================================
*/

import { describe, expect, it } from "vitest";
import { csvToImportRows, parseCsv } from "@/lib/csv";
import { formatClock, formatDuration, formatNumber, toLocalInput, fromLocalInput } from "@/lib/format";
import { qs } from "@/lib/api";

/*
============================================================================
CSV Utility Tests
============================================================================
*/

describe("csv", () => {
  // Verifies that quoted fields preserve embedded commas, escaped quotes,
  // and newline characters without incorrectly splitting CSV records.
  it("parses quotes, commas and newlines inside cells", () => {
    expect(parseCsv('a,"b,1","say ""hi"""\n"x\ny",2,3\n')).toEqual([
      ["a", "b,1", 'say "hi"'],
      ["x\ny", "2", "3"],
    ]);
  });

  // Verifies that blank lines are ignored and Windows-style CRLF
  // line endings are handled correctly.
  it("skips blank lines and handles CRLF", () => {
    expect(parseCsv("a,b\r\n\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });

  // Verifies that CSV data using the question export column format
  // is converted into the expected question import representation.
  it("maps the export format to import rows", () => {
    const csv =
      "kind,text,option_1,option_2,option_3,option_4,option_5,option_6,correct,subject,category,difficulty,marks,negative_marks,explanation\n" +
      'mcq,"Q, one",A,B,,,,,2,Math,Algebra,hard,2,0.5,why\n';
    const [row] = csvToImportRows(csv);
    expect(row).toMatchObject({ kind: "mcq", text: "Q, one", options: ["A", "B"], correct: "2", subject: "Math", category: "Algebra", difficulty: "hard", marks: 2, negative_marks: 0.5 });
  });
});

/*
============================================================================
Formatting Utility Tests
============================================================================
*/

describe("format", () => {
  // Verifies clock and duration formatting for values with different
  // time components, including negative input handling.
  // Also verifies that number formatting preserves fractional values
  // without adding unnecessary decimal places.
  it("formats clocks and durations", () => {
    expect(formatClock(125)).toBe("02:05");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(-5)).toBe("00:00");
    expect(formatDuration(3725)).toBe("1h 02m 05s");
    expect(formatDuration(42)).toBe("42s");
    expect(formatNumber(2.5)).toBe("2.5");
    expect(formatNumber(3)).toBe("3");
  });

  // Verifies that converting a timestamp to a local datetime input value
  // and back preserves the original minute-aligned timestamp.
  it("round-trips datetime-local values", () => {
    const now = Math.floor(Date.now() / 60000) * 60000;
    expect(fromLocalInput(toLocalInput(now))).toBe(now);
  });
});

/*
============================================================================
API Query String Tests
============================================================================
*/

describe("qs", () => {
  // Verifies that query-string generation omits empty and undefined values,
  // correctly encodes non-empty values, and returns an empty string when
  // no query parameters are supplied.
  it("skips empty values", () => {
    expect(qs({ a: 1, b: "", c: undefined, d: "x y" })).toBe("?a=1&d=x+y");
    expect(qs({})).toBe("");
  });
});
