/** @jest-environment node */

/** Contribution of the Ask AI commands: palette, shortcut and right-click menu. */

import { readFileSync } from 'fs';
import { resolve } from 'path';

const SHORTCUT_COMMAND = 'markdownForHumans.askAi';
const MENU_COMMANDS = ['askClaude', 'askCopilot', 'askCodex', 'askAntigravity'];
const ACTIVE_EDITOR = "activeCustomEditorId == 'markdownForHumans.editor'";
const { contributes } = JSON.parse(
  readFileSync(resolve(__dirname, '../../../package.json'), 'utf8')
);

describe('Ask AI commands', () => {
  it.each(['askAi', ...MENU_COMMANDS])('%s has a title and is limited to this editor', name => {
    const command = `markdownForHumans.${name}`;
    expect(contributes.commands).toContainEqual({
      command,
      category: '%command.askAi.category%',
      title: `%command.${name}.title%`,
      enablement: ACTIVE_EDITOR,
    });
    expect(contributes.menus.commandPalette).toContainEqual({ command, when: ACTIVE_EDITOR });
  });

  it('has one shortcut that only works in this editor', () => {
    expect(
      contributes.keybindings.filter((entry: { command: string }) => /\.ask/.test(entry.command))
    ).toEqual([
      { command: SHORTCUT_COMMAND, key: 'ctrl+alt+k', mac: 'cmd+alt+k', when: ACTIVE_EDITOR },
    ]);
  });

  it('offers each AI in the right-click menu only when the view says it applies', () => {
    expect(contributes.menus['webview/context']).toEqual(
      MENU_COMMANDS.map((name, index) => ({
        command: `markdownForHumans.${name}`,
        when: `webviewId == 'markdownForHumans.editor' && markdownForHumans.${name}`,
        group: `navigation@${index + 1}`,
      }))
    );
  });
});
