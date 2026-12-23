// A command as a person types it in PowerShell, which is what Windows opens as a terminal.

/** What PowerShell passes on as it is. All else, a letter of another script apart, is quoted. */
const PLAIN = /^[\p{L}\p{M}\p{N}_./\\:=+-]+$/u;
/** PowerShell takes the typographic apostrophes for its own quotation mark. */
const APOSTROPHES = /['‘’‚‛]/g;

export function typed(line: readonly string[]): string {
  return ["manuscript-guard", ...line].map(quoted).join(" ");
}

/** Whether the PowerShell that comes with Windows, 5.1, would drop a quotation mark inside a value.
 * No way of writing it suits that one and PowerShell 7 alike. */
export function losesQuotes(line: readonly string[]): boolean {
  return line.some((part) => part.includes('"'));
}

function quoted(part: string): string {
  if (PLAIN.test(part) && !/^-[^-].*[.:]/.test(part)) return part;
  // In 5.1 a last bar would take the closing mark with it. Two are the same folder in both.
  return `'${part.replace(APOSTROPHES, "$&$&").replace(/\\$/, "\\\\")}'`;
}
