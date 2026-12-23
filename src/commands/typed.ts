// A command as a person types it in PowerShell, which is what Windows opens as a terminal.

/** What PowerShell passes on as it is. All else, a letter of another script apart, is quoted. */
const PLAIN = /^[\p{L}\p{M}\p{N}_./\\:=+-]+$/u;
/** PowerShell takes the typographic apostrophes for its own quotation mark. */
const APOSTROPHES = /['‘’‚‛]/g;

export function typed(line: readonly string[]): string {
  return ["manuscript-guard", ...line].map(quoted).join(" ");
}

/** Whether the PowerShell that comes with Windows, 5.1, would drop a quotation mark inside a value, as
 * all do before 7.3. No way of writing it suits the older and the newer alike. */
export function losesQuotes(line: readonly string[]): boolean {
  return line.some((part) => part.includes('"'));
}

function quoted(part: string): string {
  if (PLAIN.test(part) && !/^-[^-].*[.:]/.test(part)) return part;
  // In 5.1 the bars at the end would take the closing mark with them. In 7 they arrive doubled,
  // which is the same folder.
  return `'${part.replace(APOSTROPHES, "$&$&").replace(/\\+$/, "$&$&")}'`;
}
