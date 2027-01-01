/** @jest-environment jsdom */

/** Ask Claude in the rich view: what is sent and when the menus offer it. */

import { Editor } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { createTableMenu } from '../../webview/BubbleMenuView';
import { buildAskClaudeRequest, updateAskClaudeMenu } from '../../webview/features/askClaude';
import { parseAskClaudeRequest } from '../../shared/askClaudeProtocol';

function createEditor(): Editor {
  const element = document.createElement('div');
  document.body.appendChild(element);
  return new Editor({
    element,
    extensions: [StarterKit, Markdown],
    content: 'The **old** house stood.',
    contentType: 'markdown',
  });
}

describe('Ask Claude in the rich view', () => {
  let editor: Editor;
  beforeEach(() => {
    document.body.dataset.claudeCode = 'true';
    editor = createEditor();
  });
  afterEach(() => {
    editor.destroy();
    document.body.replaceChildren();
    delete document.body.dataset.claudeCode;
  });

  const menuContext = (): string | undefined =>
    editor.view.dom.parentElement?.dataset.vscodeContext;

  it('sends the exact selected words as Markdown, in a form the host accepts', () => {
    editor.commands.setTextSelection({ from: 5, to: 14 });
    const request = buildAskClaudeRequest(editor);
    expect(request?.markdown).toBe('**old** house');
    expect(parseAskClaudeRequest(request)).toEqual(request);
  });

  it('sends nothing without a selection', () => {
    editor.commands.setTextSelection(3);
    expect(buildAskClaudeRequest(editor)).toBeNull();
  });

  it('offers the native menu item only while text is selected', () => {
    editor.commands.setTextSelection({ from: 5, to: 8 });
    updateAskClaudeMenu(editor);
    expect(JSON.parse(menuContext() ?? '{}')).toEqual({ markdownForHumansAskClaude: true });

    editor.commands.setTextSelection(3);
    updateAskClaudeMenu(editor);
    expect(menuContext()).toBeUndefined();
  });

  it('offers nothing when Claude Code is not installed', () => {
    document.body.dataset.claudeCode = 'false';
    editor.commands.setTextSelection({ from: 5, to: 8 });
    updateAskClaudeMenu(editor);
    expect(menuContext()).toBeUndefined();
  });

  it('has an Ask Claude item in the table menu', () => {
    const asked = jest.fn();
    window.addEventListener('askClaude', asked);
    const item = createTableMenu(editor).querySelector<HTMLElement>('.table-menu-ask-claude');
    expect(item?.textContent).toBe('Ask Claude');
    item?.click();
    expect(asked).toHaveBeenCalledTimes(1);
    window.removeEventListener('askClaude', asked);
  });
});
