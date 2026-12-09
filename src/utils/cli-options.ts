// CLI options that consume the next argv entry as their value. Shared by the
// entry dispatcher (src/index.ts, which must tell `--checks --lsp` -- the checks
// list "--lsp" -- from a request for LSP mode) and `ctxlint init`'s hook-line
// parser (src/cli.ts, which must not read an option's value as the project
// path). Dependency-free on purpose: index.ts imports it before routing, while
// the server modes must load none of the CLI's deps.
//
// Must list every `<value>` option declared in src/cli.ts (entry.test.ts pins
// this against --help).
export const VALUE_OPTIONS: ReadonlySet<string> = new Set([
  '--checks',
  '--format',
  '--ignore',
  '--config',
  '--depth',
]);
