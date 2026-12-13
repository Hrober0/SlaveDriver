import fs from 'fs';
import path from 'path';
import type { AgentInfo } from '../../shared/agent-protocol';
import type { Launcher } from '../../platform/types';

/**
 * Brings the editor window running `agent` to the front by asking the editor's CLI to open the
 * project folder: VS Code (and its forks) focus the window that already has it open.
 * The command comes from config (`editors`, keyed by host app), never from the event itself.
 * Returns why it could not, or null on success.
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
