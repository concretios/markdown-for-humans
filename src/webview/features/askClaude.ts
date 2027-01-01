/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file askClaude.ts - Ask Claude about the selected text
 * @description Describes the selection for the host and tells VS Code's
 *              right-click menu when the Ask Claude item applies.
 */

import type { Editor } from '@tiptap/core';
import type { AskClaudeRequest } from '../../shared/askClaudeProtocol';
import { getSelectionAsMarkdown } from '../utils/copyMarkdown';
import { describeAiReferenceSelection } from './aiReferenceSelection';
import { enumerateCanonicalFeedbackBlocks } from './feedbackReview';

/**
 * Describe the selected text for the host.
 *
 * @returns The request, or null when no text is selected
 */
export function buildAskClaudeRequest(editor: Editor): AskClaudeRequest | null {
  const markdown = getSelectionAsMarkdown(editor);
  if (!markdown?.trim()) return null;
  return {
    type: 'askClaude',
    markdown,
    selection: describeAiReferenceSelection(editor.state),
    blocks: enumerateCanonicalFeedbackBlocks(editor),
  };
}

/** Whether the menus should offer Ask Claude: Claude Code is installed and text is selected. */
export function canAskClaude(editor: Editor): boolean {
  return document.body.dataset.claudeCode === 'true' && !editor.state.selection.empty;
}

/**
 * Show or hide the item in VS Code's right-click menu, which reads this
 * attribute from the clicked element's ancestors. It sits on the editor's
 * container because ProseMirror owns the attributes of its own element.
 */
export function updateAskClaudeMenu(editor: Editor): void {
  const container = editor.view.dom.parentElement;
  if (!container) return;
  if (canAskClaude(editor)) {
    container.dataset.vscodeContext = '{"markdownForHumansAskClaude":true}';
  } else {
    delete container.dataset.vscodeContext;
  }
}
