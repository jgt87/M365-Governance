import { describe, expect, it } from "vitest";
import { csvRecords, parseCsv } from "./csv";

const BOM = String.fromCharCode(0xfeff);

describe("parseCsv", () => {
  it("reads quoted fields, doubled quotes, CRLF and a byte order mark", () => {
    expect(parseCsv(`${BOM}a,b\r\n"x, y","say ""hi"""\r\n\r\n1,\n`)).toEqual([["a", "b"], ["x, y", 'say "hi"'], ["1", ""]]);
  });

  it("keeps a line break inside quotes and reads a last line without a line end", () => {
    expect(parseCsv('a\n"one\ntwo"')).toEqual([["a"], ["one\ntwo"]]);
  });

  it("gives records keyed by the trimmed header, with empty text for a missing field", () => {
    expect(csvRecords("Site URL ,Is Deleted\nhttps://a.example,False\nhttps://b.example")).toEqual([
      { "Site URL": "https://a.example", "Is Deleted": "False" },
      { "Site URL": "https://b.example", "Is Deleted": "" },
    ]);
    expect(csvRecords("")).toEqual([]);
  });
});
