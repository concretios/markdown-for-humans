/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file askClaudeProtocol.ts - Ask Claude messages
 * @description How the rich view hands its selected text to the host, which
 *              puts it in the Claude Code chat. Every message from the view is
 *              untrusted and parsed fail-closed before use.
 */

import { parseAiReferenceSelection, type AiReferenceSelection } from './aiReferenceProtocol';
import type { CanonicalFeedbackBlock } from './feedbackProtocol';
import { parseCanonicalFeedbackBlocks } from './feedbackSnapshotProtocol';

/** Webview to host: put this selection in the Claude Code chat. */
export interface AskClaudeRequest {
  type: 'askClaude';
  /** The selected text as Markdown. */
  markdown: string;
  selection: AiReferenceSelection;
  blocks: readonly CanonicalFeedbackBlock[];
}

/**
 * Validate an untrusted `askClaude` message from the rich view.
 *
 * @param value - Raw message
 * @returns The request, or null when any part is malformed or no text is selected
 */
export function parseAskClaudeRequest(value: unknown): AskClaudeRequest | null {
  if (typeof value !== 'object' || value === null) return null;
  const message = value as Record<string, unknown>;
  if (message.type !== 'askClaude') return null;
  if (typeof message.markdown !== 'string' || message.markdown.trim() === '') return null;

  const selection = parseAiReferenceSelection(message.selection);
  const blocks = parseCanonicalFeedbackBlocks(message.blocks);
  if (!selection || !blocks) return null;

  return { type: 'askClaude', markdown: message.markdown, selection, blocks };
}
