/** Encode raw HTML and Markdown control syntax in user-provided report text. */
export const markdownText = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\\`*_\[\]#|]/g, "\\$&");

/** RFC 4180 field encoding, with spreadsheet formulas kept as literal text. */
export function csvCell(text: string): string {
  const literal =
    /^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)
      ? `'${text}`
      : text;
  return /[",\n\r]/.test(literal)
    ? `"${literal.replace(/"/g, '""')}"`
    : literal;
}
