/** @jest-environment jsdom */

/** Ask an AI in the rich view: what is sent and when the menus offer it. */

import { Editor } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import type { Selection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { createTableMenu } from '../../webview/BubbleMenuView';
import {
  buildAskAiRequest,
  updateAskAiMenu,
  updateAskAiTableItems,
} from '../../webview/features/askAi';
import { parseAskAiRequest } from '../../shared/askAiProtocol';

function createEditor(content = 'The **old** house stood.'): Editor {
  const element = document.createElement('div');
  document.body.appendChild(element);
  return new Editor({
    element,
    extensions: [StarterKit, TableKit, Markdown],
    content,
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

  describe('the text around the selection', () => {
    /** Select an occurrence of a text (0 is the first) and describe it. */
    const around = (
      content: string,
      text: string,
      occurrence = 0
    ): { before: string; after: string } | null => {
      editor.destroy();
      editor = createEditor(content);
      const starts: number[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (!node.isText || !node.text) return;
        for (let i = node.text.indexOf(text); i >= 0; i = node.text.indexOf(text, i + 1)) {
          starts.push(pos + i);
        }
      });
      const from = starts[occurrence];
      editor.commands.setTextSelection({ from, to: from + text.length });
      const request = buildAskAiRequest(editor, 'claude');
      return request && { before: request.before, after: request.after };
    };

    const OLD =
      'The old man looked at the old house, and the old dog looked at the old man, ' +
      'while the old clock in the old house struck nine.';

    it('is a few words from each side', () => {
      expect(around(OLD, 'old', 4)).toEqual({
        before: 'old man, while the',
        after: 'clock in the old',
      });
    });

    it('is there for text that does not repeat', () => {
      expect(around(OLD, 'clock')).toEqual({
        before: 'man, while the old',
        after: 'in the old house',
      });
    });

    it('tells the middle one of three equal words from the others', () => {
      expect(around('It was the very very very old door.', 'very', 1)).toEqual({
        before: 'It was the very',
        after: 'very old door.',
      });
    });

    it('grows until the place is unique', () => {
      const same = 'a b c d e f word g h i j k l';
      expect(around(`${same} first. ${same} second.`, 'word', 1)).toEqual({
        before: 'first. a b c d e f',
        after: 'g h i j k l second.',
      });
    });

    it('is empty at the edges of a paragraph and never leaves it', () => {
      expect(around('Above.\n\nOne two.\n\nBelow.', 'One two.')).toEqual({
        before: '',
        after: '',
      });
    });

    it('covers the whole table row, because a row is one line in the file', () => {
      expect(around('| A | B | C |\n| - | - | - |\n| x | x | y |', 'x', 1)).toEqual({
        before: 'x |',
        after: '| y',
      });
    });

    it('stays short in a language without spaces', () => {
      const result = around(`${'\u6c34'.repeat(500)}X${'\u706b'.repeat(500)}`, 'X');
      expect(result?.before.length).toBeGreaterThan(0);
      expect(result?.before.length).toBeLessThanOrEqual(90);
      expect(result?.after.length).toBeLessThanOrEqual(90);
    });

    it('describes each end of a selection over several paragraphs', () => {
      editor.destroy();
      editor = createEditor('One two three.\n\nFour five six.');
      editor.commands.setTextSelection({ from: 5, to: 21 });
      expect(buildAskAiRequest(editor)).toMatchObject({
        markdown: 'two three.\n\nFour',
        before: 'One',
        after: 'five six.',
      });
    });

    it('is empty when everything is selected', () => {
      editor.commands.selectAll();
      expect(buildAskAiRequest(editor)).toMatchObject({ before: '', after: '' });
    });
  });

  describe('selected table cells', () => {
    const cellPositions = (): number[] => {
      editor.destroy();
      editor = createEditor('| a | b |\n| --- | --- |\n| c | d |');
      const cells: number[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (/^table(Cell|Header)$/.test(node.type.name)) cells.push(pos);
      });
      return cells;
    };
    const sentWords = (): string[] | undefined =>
      buildAskAiRequest(editor, 'copilot')?.markdown.match(/\w+/g)?.map(String);

    it('sends the text of a selection that crosses cells', () => {
      const cells = cellPositions();
      // From inside "b" to the end of "c": positions after the cell and paragraph starts.
      editor.commands.setTextSelection({ from: cells[1] + 2, to: cells[2] + 3 });
      expect(sentWords()).toEqual(['b', 'c']);
    });

    it.each([
      ['a row', 2, 3, ['c', 'd']],
      ['a row, selected backwards', 3, 2, ['c', 'd']],
      ['a column', 0, 2, ['a', 'c']],
      ['all cells', 0, 3, ['a', 'b', 'c', 'd']],
    ])('sends the text of %s', (_name, anchor, head, words) => {
      const cells = cellPositions();
      const selection = CellSelection.create(editor.state.doc, cells[anchor], cells[head]);
      editor.view.dispatch(editor.state.tr.setSelection(selection as unknown as Selection));
      expect(sentWords()).toEqual(words);
    });

    it('names the rows and the cells around them', () => {
      const cells = cellPositions();
      const selection = CellSelection.create(editor.state.doc, cells[3], cells[1]);
      editor.view.dispatch(editor.state.tr.setSelection(selection as unknown as Selection));
      const request = buildAskAiRequest(editor, 'copilot');
      expect(parseAskAiRequest(request)).toEqual(request);
      expect(request).toMatchObject({ markdown: 'b\nd', before: 'a |', after: '' });
      expect(request?.selection.start.steps[0]).toMatchObject({ kind: 'row', index: 0 });
      expect(request?.selection.end.steps[0]).toMatchObject({ kind: 'row', index: 1 });
    });

    it('sends nothing for empty cells', () => {
      editor.destroy();
      editor = createEditor('| a | b |\n| --- | --- |\n|  |  |');
      const cells: number[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'tableCell') cells.push(pos);
      });
      const selection = CellSelection.create(editor.state.doc, cells[0], cells[1]);
      editor.view.dispatch(editor.state.tr.setSelection(selection as unknown as Selection));
      expect(buildAskAiRequest(editor, 'copilot')).toBeNull();
    });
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
