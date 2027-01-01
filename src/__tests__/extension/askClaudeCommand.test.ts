/** @jest-environment node */

/** Contribution of Ask Claude: command, shortcut and right-click menu. */

import { readFileSync } from 'fs';
import { resolve } from 'path';

const COMMAND = 'markdownForHumans.askClaude';
const ACTIVE_EDITOR = "activeCustomEditorId == 'markdownForHumans.editor'";
const { contributes } = JSON.parse(
  readFileSync(resolve(__dirname, '../../../package.json'), 'utf8')
);

describe('Ask Claude command', () => {
  it('has a title and is limited to this editor', () => {
    expect(contributes.commands).toContainEqual({
      command: COMMAND,
      category: '%command.askClaude.category%',
      title: '%command.askClaude.title%',
      enablement: ACTIVE_EDITOR,
    });
    expect(contributes.menus.commandPalette).toContainEqual({
      command: COMMAND,
      when: ACTIVE_EDITOR,
    });
  });

  it('has a shortcut that only works in this editor', () => {
    expect(contributes.keybindings).toContainEqual({
      command: COMMAND,
      key: 'ctrl+alt+k',
      mac: 'cmd+alt+k',
      when: ACTIVE_EDITOR,
    });
  });

  it('is in the right-click menu only when the view says it applies', () => {
    expect(contributes.menus['webview/context']).toEqual([
      {
        command: COMMAND,
        when: "webviewId == 'markdownForHumans.editor' && markdownForHumansAskClaude",
        group: 'navigation',
      },
    ]);
  });
});
