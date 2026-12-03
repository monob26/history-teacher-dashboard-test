"use strict";

(() => {
  const codePattern = /^[A-HJ-NP-Z2-9]{12}$/i;
  const normaliseCode = (code) => code.trim().toUpperCase();

  // Reads quoted fields, escaped quotes, LF and CRLF. An ambiguous record
  // boundary invalidates the file, so columns cannot silently shift.
  function* csvRows(text) {
    const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))([,\r\n]|$)/y;
    let row = [];
    while (field.lastIndex < text.length) {
      const match = field.exec(text);
      if (!match) throw new Error("Invalid CSV format");
      row.push(match[1] === undefined ? match[2] : match[1].replaceAll('""', '"'));
      if (match[3] === ",") {
        if (field.lastIndex === text.length) row.push("");
        continue;
      }
      if (match[3] === "\r" && text[field.lastIndex] === "\n") field.lastIndex++;
      yield row;
      row = [];
    }
    if (row.length) yield row;
  }

  function parse(buffer) {
    const rows = csvRows(new TextDecoder("utf-8", { fatal: true }).decode(buffer));
    const headings = rows.next().value?.map((heading) => heading.trim().toLowerCase());
    if (headings?.length !== 2 || headings[0] !== "pupil_code" || headings[1] !== "pupil_name")
      throw new Error("Invalid register header");
    const names = new Map();
    const seen = new Set();
    const duplicates = new Set();
    let invalid = 0;
    for (const row of rows) {
      if (row.length === 1 && !row[0].trim()) continue;
      const code = normaliseCode(row[0]);
      if (!codePattern.test(row[0].trim())) {
        invalid++;
        continue;
      }
      if (seen.has(code)) {
        duplicates.add(code);
        names.delete(code);
      }
      seen.add(code);
      const name = row[1]?.trim();
      if (
        row.length !== 2 ||
        !name ||
        name.length > 200 ||
        /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(name)
      ) {
        invalid++;
        continue;
      }
      if (!duplicates.has(code)) names.set(code, name);
    }
    return { names, duplicates: duplicates.size, invalid };
  }

  window.LOCAL_PUPIL_REGISTER = Object.freeze({ normaliseCode, parse });
})();
