import { describe, expect, it } from "vitest";
import { csvToImportRows, parseCsv } from "@/lib/csv";
import { formatClock, formatDuration, formatNumber, toLocalInput, fromLocalInput } from "@/lib/format";
import { qs } from "@/lib/api";

describe("csv", () => {
  it("parses quotes, commas and newlines inside cells", () => {
    expect(parseCsv('a,"b,1","say ""hi"""\n"x\ny",2,3\n')).toEqual([
      ["a", "b,1", 'say "hi"'],
      ["x\ny", "2", "3"],
    ]);
  });
  it("skips blank lines and handles CRLF", () => {
    expect(parseCsv("a,b\r\n\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("maps the export format to import rows", () => {
    const csv =
      "kind,text,option_1,option_2,option_3,option_4,option_5,option_6,correct,subject,category,difficulty,marks,negative_marks,explanation\n" +
      'mcq,"Q, one",A,B,,,,,2,Math,Algebra,hard,2,0.5,why\n';
    const [row] = csvToImportRows(csv);
    expect(row).toMatchObject({ kind: "mcq", text: "Q, one", options: ["A", "B"], correct: "2", subject: "Math", category: "Algebra", difficulty: "hard", marks: 2, negative_marks: 0.5 });
  });
});

describe("format", () => {
  it("formats clocks and durations", () => {
    expect(formatClock(125)).toBe("02:05");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(-5)).toBe("00:00");
    expect(formatDuration(3725)).toBe("1h 02m 05s");
    expect(formatDuration(42)).toBe("42s");
    expect(formatNumber(2.5)).toBe("2.5");
    expect(formatNumber(3)).toBe("3");
  });
  it("round-trips datetime-local values", () => {
    const now = Math.floor(Date.now() / 60000) * 60000;
    expect(fromLocalInput(toLocalInput(now))).toBe(now);
  });
});

describe("qs", () => {
  it("skips empty values", () => {
    expect(qs({ a: 1, b: "", c: undefined, d: "x y" })).toBe("?a=1&d=x+y");
    expect(qs({})).toBe("");
  });
});
