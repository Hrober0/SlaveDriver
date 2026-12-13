import fs from 'fs';
import path from 'path';
import type { AgentInfo } from '../../shared/agent-protocol';
import type { Launcher } from '../../platform/types';

/**
 * Brings the editor window of `agent` to the front. It tells the CLI of the editor to open the
 * project folder. VS Code (and its forks) then focus the editor window that has this folder open.
 * The command comes from the config (`editors`, with the host app as key). It never comes from the
 * agent event. Returns the reason of a failure, or null on success.
 */
export async function focusAgentWindow(agent: AgentInfo, editors: Record<string, string>, launcher: Launcher): Promise<string | null> {
  const app = agent.host?.app || '';
  const cli = editors[app];
  if (!cli) {
    return app === 'terminal'
      ? 'It runs in a terminal; SlaveDriver can only focus editor windows.'
      : `No editor command for "${app || 'unknown'}" (config.json agents.editors).`;
  }
  const project = agent.project;
  if (!project || !path.isAbsolute(project)) return 'The agent did not report its project folder.';
  try {
    if (!fs.statSync(project).isDirectory()) return 'Project folder not found.';
  } catch {
    return 'Project folder not found.';
  }
  return launcher.openFolderWith(cli, project);
}
