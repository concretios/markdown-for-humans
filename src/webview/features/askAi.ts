/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file askAi.ts - Ask an AI about the selected text
 * @description Describes the selection for the host and decides which AIs the
 *              right-click menus offer.
 */

import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model';
import { TextSelection, type EditorState } from '@tiptap/pm/state';
import {
  isAskAiTarget,
  SHOWN_OBJECT,
  shownCharacters,
  type AskAiPlace,
  type AskAiRequest,
  type AskAiTarget,
} from '../../shared/askAiProtocol';
import { getSelectionAsMarkdown } from '../utils/copyMarkdown';
import { describeAiReferenceSelection } from './aiReferenceSelection';
import { enumerateCanonicalFeedbackBlocks } from './feedbackReview';

/** Keys the `webview/context` items in package.json test for. */
const MENU_KEYS: Record<AskAiTarget, string> = {
  claude: 'markdownForHumans.askClaude',
  copilot: 'markdownForHumans.askCopilot',
  codex: 'markdownForHumans.askCodex',
  antigravity: 'markdownForHumans.askAntigravity',
};

/** Fewest words to send from each side of the selection. */
const MIN_CONTEXT_WORDS = 4;

// The length limit splits text that has no spaces, such as Chinese.
const WORD = /\S{1,20}/gu;

type SelectionState = Pick<EditorState, 'doc' | 'selection'>;

/** The paragraph, or the table row, around a position: what the file keeps together. */
function contextRange($pos: ResolvedPos): { start: number; end: number } | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type.name === 'tableRow') {
      return { start: $pos.start(depth), end: $pos.end(depth) };
    }
  }
  return $pos.parent.isTextblock ? { start: $pos.start(), end: $pos.end() } : null;
}

/**
 * The words on each side of the selection, so that an AI can tell which place
 * is meant when the selected text repeats. Takes a few words, and more until
 * the place is unique in its paragraph or table row.
 */
function describeSurroundings(state: SelectionState): { before: string; after: string } {
  const { $from, $to, from, to } = state.selection;
  const first = contextRange($from);
  const last = contextRange($to);
  const read = (start: number, end: number): string =>
    state.doc.textBetween(start, end, ' | ', ' ').replace(/\s+/g, ' ');
  const before = first ? read(first.start, from) : '';
  const after = last ? read(to, last.end) : '';

  const wordsBefore = [...before.matchAll(WORD)];
  const wordsAfter = [...after.matchAll(WORD)];
  const mostWords = Math.max(wordsBefore.length, wordsAfter.length);
  const take = (count: number): { before: string; after: string } => {
    const lastWord = wordsAfter[Math.min(count, wordsAfter.length) - 1];
    return {
      before: before.slice(wordsBefore[Math.max(0, wordsBefore.length - count)]?.index ?? 0),
      after: lastWord ? after.slice(0, lastWord.index + lastWord[0].length) : '',
    };
  };

  let count = MIN_CONTEXT_WORDS;
  // Over several paragraphs, the selection itself already fixes the place.
  if (first && first.start === last?.start) {
    const selected = read(from, to);
    const whole = before + selected + after;
    const isUnique = (): boolean => {
      const part = take(count);
      const text = part.before + selected + part.after;
      return whole.indexOf(text) === whole.lastIndexOf(text);
    };
    while (count < mostWords && !isUnique()) count++;
  }
  const { before: textBefore, after: textAfter } = take(count);
  return { before: textBefore.trim(), after: textAfter.trim() };
}

/** The characters shown between two positions, see {@link AskAiPlace.blocks}. */
function shownBetween(doc: ProseMirrorNode, from: number, to: number): string {
  let shown = '';
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isText) {
      shown += shownCharacters((node.text ?? '').slice(Math.max(0, from - pos), to - pos));
    } else if (node.isLeaf && node.type.name !== 'hardBreak') {
      shown += SHOWN_OBJECT;
    }
  });
  return shown;
}

/** Where the selection sits among the characters that its first and last block show. */
function describePlace({ doc, selection }: SelectionState): AskAiPlace | undefined {
  const { from, to } = selection;
  const blocks: string[] = [];
  let start: AskAiPlace['start'] | undefined;
  let end: AskAiPlace['end'] | undefined;
  doc.forEach((node, pos, ordinal) => {
    const shown = shownBetween(doc, pos, pos + node.nodeSize);
    blocks.push(shown);
    if (pos >= to || pos + node.nodeSize <= from) return;
    const before = from > pos ? shownBetween(doc, pos, from).length : 0;
    const upTo = to < pos + node.nodeSize ? shownBetween(doc, pos, to).length : shown.length;
    // A block that the selection only touches at its edge has nothing selected.
    if (upTo <= before) return;
    start ??= { ordinal, offset: before };
    end = { ordinal, offset: upTo };
  });
  return start && end ? { blocks, start, end } : undefined;
}

/**
 * Selected table cells are one range per cell, and `from` and `to` cover only
 * one of them. Describe all cells: their text row by row, and a selection from
 * the first to the last.
 */
function describeCells({ doc, selection }: EditorState): {
  markdown: string;
  state: SelectionState;
} {
  const ranges = [...selection.ranges].sort((a, b) => a.$from.pos - b.$from.pos);
  const rows = new Map<number, string[]>();
  for (const { $from, $to } of ranges) {
    const row = $from.before($from.depth - 1);
    const text = doc.textBetween($from.pos, $to.pos, ' ', ' ').trim();
    rows.set(row, [...(rows.get(row) ?? []), text]);
  }
  const lines = [...rows.values()].filter(cells => cells.some(Boolean));
  return {
    markdown: lines.map(cells => cells.join(' | ')).join('\n'),
    state: {
      doc,
      selection: TextSelection.between(ranges[0].$from, ranges[ranges.length - 1].$to),
    },
  };
}

/** The selected text as Markdown, and the selection to describe to the host. */
function readSelection(editor: Editor): { markdown: string; state: SelectionState } {
  const { state } = editor;
  if (state.selection.ranges.length > 1) return describeCells(state);
  const { from, to } = state.selection;
  // The serializer writes nothing for a part of a table, so use its plain text.
  const markdown = getSelectionAsMarkdown(editor) || state.doc.textBetween(from, to, '\n', ' ');
  return { markdown, state };
}

/**
 * Describe the selected text for the host.
 *
 * @param target - The AI to ask, or undefined for the one used last
 * @returns The request, or null when no text is selected
 */
export function buildAskAiRequest(editor: Editor, target?: AskAiTarget): AskAiRequest | null {
  const { markdown, state } = readSelection(editor);
  if (!markdown.trim()) return null;
  const place = describePlace(state);
  return {
    type: 'askAi',
    ...(target ? { target } : {}),
    markdown,
    ...describeSurroundings(state),
    ...(place ? { place } : {}),
    selection: describeAiReferenceSelection(state),
    blocks: enumerateCanonicalFeedbackBlocks(editor),
  };
}

/** The AIs to offer now: those the host found installed, while text is selected. */
function offeredTargets(editor: Editor): AskAiTarget[] {
  if (editor.state.selection.empty) return [];
  return (document.body.dataset.askAi ?? '').split(' ').filter(isAskAiTarget);
}

/**
 * Update VS Code's right-click menu, which reads this attribute from the
 * clicked element's ancestors. It sits on the editor's container because
 * ProseMirror owns the attributes of its own element.
 */
export function updateAskAiMenu(editor: Editor): void {
  const container = editor.view.dom.parentElement;
  if (!container) return;
  const targets = offeredTargets(editor);
  if (targets.length > 0) {
    container.dataset.vscodeContext = JSON.stringify(
      Object.fromEntries(targets.map(target => [MENU_KEYS[target], true]))
    );
  } else {
    delete container.dataset.vscodeContext;
  }
}

/** Update the table's own right-click menu, which replaces VS Code's inside a table. */
export function updateAskAiTableItems(menu: HTMLElement, editor: Editor): void {
  const targets: readonly string[] = offeredTargets(editor);
  menu.querySelectorAll<HTMLElement>('[data-ask-ai]').forEach(item => {
    item.style.display = targets.includes(item.dataset.askAi ?? '') ? '' : 'none';
  });
}
