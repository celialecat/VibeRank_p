/** Shell-quotes an argv array so it can be handed to a single-string exec API. */
export function quoteCommand(command: readonly string[]): string {
  if (command.length === 0) {
    throw new Error("Refusing to run an empty command");
  }
  return command.map(quoteArg).join(" ");
}

function quoteArg(arg: string): string {
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(arg)) return arg;
  return `'${arg.replaceAll("'", `'\\''`)}'`;
}

/**
 * Redacts anything that looks like a credential before an exec transcript is
 * persisted or streamed back to the candidate.
 */
export function redactSecrets(text: string): string {
  return text
    .replace(/gh[pousr]_[A-Za-z0-9]{16,}/g, "***")
    .replace(/glpat-[A-Za-z0-9_-]{16,}/g, "***")
    .replace(/sk-[A-Za-z0-9]{16,}/g, "***")
    .replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/g, "$1***:***@")
    .replace(
      /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
      "***",
    );
}
