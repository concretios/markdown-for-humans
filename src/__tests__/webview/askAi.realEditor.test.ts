/** @jest-environment jsdom */

/** Ask an AI in the rich view: what is sent and when the menus offer it. */

import { Editor } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { createTableMenu } from '../../webview/BubbleMenuView';
import {
  buildAskAiRequest,
  updateAskAiMenu,
  updateAskAiTableItems,
} from '../../webview/features/askAi';
import { parseAskAiRequest } from '../../shared/askAiProtocol';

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

describe('Ask an AI in the rich view', () => {
  let editor: Editor;
  beforeEach(() => {
    document.body.dataset.askAi = 'claude codex';
    editor = createEditor();
  });
  afterEach(() => {
    editor.destroy();
    document.body.replaceChildren();
    delete document.body.dataset.askAi;
  });

  const menuContext = (): string | undefined =>
    editor.view.dom.parentElement?.dataset.vscodeContext;

  it('sends the exact selected words as Markdown, in a form the host accepts', () => {
    editor.commands.setTextSelection({ from: 5, to: 14 });
    const request = buildAskAiRequest(editor, 'copilot');
    expect(request?.markdown).toBe('**old** house');
    expect(parseAskAiRequest(request)).toEqual(request);
  });

  it('sends nothing without a selection', () => {
    editor.commands.setTextSelection(3);
    expect(buildAskAiRequest(editor, 'copilot')).toBeNull();
  });

  it('offers the installed AIs in the native menu only while text is selected', () => {
    editor.commands.setTextSelection({ from: 5, to: 8 });
    updateAskAiMenu(editor);
    expect(JSON.parse(menuContext() ?? '{}')).toEqual({
      'markdownForHumans.askClaude': true,
      'markdownForHumans.askCodex': true,
    });

    editor.commands.setTextSelection(3);
    updateAskAiMenu(editor);
    expect(menuContext()).toBeUndefined();
  });

  it('offers nothing when no AI is installed', () => {
    document.body.dataset.askAi = '';
    editor.commands.setTextSelection({ from: 5, to: 8 });
    updateAskAiMenu(editor);
    expect(menuContext()).toBeUndefined();
  });

  it('offers the installed AIs in the table menu and asks the clicked one', () => {
    const asked: unknown[] = [];
    const listener = (event: Event): void => void asked.push((event as CustomEvent).detail);
    window.addEventListener('askAi', listener);
    const menu = createTableMenu(editor);
    const visible = (): string[] =>
      [...menu.querySelectorAll<HTMLElement>('[data-ask-ai]')]
        .filter(item => item.style.display !== 'none')
        .map(item => item.textContent ?? '');

    expect(visible()).toEqual([]);
    editor.commands.setTextSelection({ from: 5, to: 8 });
    updateAskAiTableItems(menu, editor);
    expect(visible()).toEqual(['Ask Claude', 'Ask Codex']);

    menu.querySelector<HTMLElement>('[data-ask-ai="codex"]')?.click();
    expect(asked).toEqual([{ target: 'codex' }]);
    window.removeEventListener('askAi', listener);
  });
});
