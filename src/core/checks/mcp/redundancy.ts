import { getClaudeProjectScope } from '../../mcp-parser.js';
import { normalizeEnvRefs } from './consistency.js';
import type { ParsedMcpConfig, LintIssue, McpServerEntry } from '../../types.js';

export async function checkMcpRedundancy(configs: ParsedMcpConfig[]): Promise<LintIssue[]> {
  const issues: LintIssue[] = [];

  for (const config of configs) {
    for (const server of config.servers) {
      // disabled-server. These findings land in the synthetic (mcp) result,
      // which has no file of its own: the message and `file` name the config
      // the line number belongs to.
      if (server.disabled === true) {
        issues.push({
          severity: 'info',
          check: 'mcp-redundancy',
          ruleId: 'mcp-redundancy/disabled-server',
          line: server.line,
          file: config.relativePath,
          message: `Server "${server.name}" in ${config.relativePath} is disabled — consider removing it if no longer needed`,
        });
      }
    }
  }

  // identical-across-scopes: check project vs global configs
  const projectConfigs = configs.filter((c) => c.scope === 'project');
  const globalConfigs = configs.filter((c) => c.scope === 'user' || c.scope === 'global');

  for (const projectConfig of projectConfigs) {
    for (const projectServer of projectConfig.servers) {
      const projectKey = comparisonKey(projectServer);
      for (const globalConfig of globalConfigs) {
        // A ~/.claude.json per-project block applies only to its own project:
        // another project's block can't be redundant with this one's config.
        const candidates = globalConfig.servers.filter((s) => {
          if (s.name !== projectServer.name) return false;
          const project = getClaudeProjectScope(s);
          return !project || project.isCurrentProject;
        });

        if (candidates.some((globalServer) => comparisonKey(globalServer) === projectKey)) {
          issues.push({
            severity: 'info',
            check: 'mcp-redundancy',
            ruleId: 'mcp-redundancy/identical-across-scopes',
            line: projectServer.line,
            file: projectConfig.relativePath,
            message: `Server "${projectServer.name}" is identically configured in both ${projectConfig.relativePath} and ${globalConfig.relativePath}`,
          });
        }
      }
    }
  }

  return issues;
}

// Compare the meaningful fields. Env is compared as a set of pairs: key order
// in the file means nothing to the client. Env refs are normalized the way
// mcp-consistency does it: ${K} in .mcp.json and ${env:K} in a Cursor config
// are each that client's spelling of the same reference. A ${K:-default} keeps
// its default: both scopes are Claude Code, which honours it, so two configs
// whose defaults differ behave differently when K is unset.
function comparisonKey(server: McpServerEntry): string {
  const norm = (v: string | undefined) => normalizeEnvRefs(v, { keepDefault: true });
  return JSON.stringify({
    command: norm(server.command),
    args: server.args?.map((a) => norm(a)),
    url: norm(server.url),
    env: server.env
      ? Object.entries(server.env)
          .map(([k, v]) => [k, norm(v)])
          .sort(([a], [b]) => (a! < b! ? -1 : a! > b! ? 1 : 0))
      : undefined,
  });
}
