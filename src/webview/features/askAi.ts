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
import { isAskAiTarget, type AskAiRequest, type AskAiTarget } from '../../shared/askAiProtocol';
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

/**
 * Describe the selected text for the host.
 *
 * @param target - The AI to ask, or undefined for the one used last
 * @returns The request, or null when no text is selected
 */
export function buildAskAiRequest(editor: Editor, target?: AskAiTarget): AskAiRequest | null {
  const markdown = getSelectionAsMarkdown(editor);
  if (!markdown?.trim()) return null;
  return {
    type: 'askAi',
    ...(target ? { target } : {}),
    markdown,
    selection: describeAiReferenceSelection(editor.state),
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
