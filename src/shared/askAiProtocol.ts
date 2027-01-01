/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file askAiProtocol.ts - Ask an AI about the selected text, messages
 * @description How the rich view hands its selected text to the host, which
 *              puts it in an AI chat. Every message from the view is
 *              untrusted and parsed fail-closed before use.
 */

import { parseAiReferenceSelection, type AiReferenceSelection } from './aiReferenceProtocol';
import type { CanonicalFeedbackBlock } from './feedbackProtocol';
import { parseCanonicalFeedbackBlocks } from './feedbackSnapshotProtocol';

/** The AI chats that can take a quote, in menu order. */
export const ASK_AI_TARGETS = ['claude', 'copilot', 'codex', 'antigravity'] as const;
export type AskAiTarget = (typeof ASK_AI_TARGETS)[number];

/** Whether an untrusted value names a supported AI chat. */
export function isAskAiTarget(value: unknown): value is AskAiTarget {
  return (ASK_AI_TARGETS as readonly unknown[]).includes(value);
}

/** Webview to host: put this selection in an AI chat. */
export interface AskAiRequest {
  type: 'askAi';
  /** Absent for the shortcut: the host picks the AI used last. */
  target?: AskAiTarget;
  /** The selected text as Markdown. */
  markdown: string;
  /** Words around the selection that make its place unique; empty where there are none. */
  before: string;
  after: string;
  selection: AiReferenceSelection;
  blocks: readonly CanonicalFeedbackBlock[];
}

/**
 * Validate an untrusted `askAi` message from the rich view.
 *
 * @param value - Raw message
 * @returns The request, or null when any part is malformed or no text is selected
 */
export function parseAskAiRequest(value: unknown): AskAiRequest | null {
  if (typeof value !== 'object' || value === null) return null;
  const message = value as Record<string, unknown>;
  if (message.type !== 'askAi') return null;
  const target = message.target;
  if (target !== undefined && !isAskAiTarget(target)) return null;
  if (typeof message.markdown !== 'string' || message.markdown.trim() === '') return null;
  if (typeof message.before !== 'string' || typeof message.after !== 'string') return null;

  const selection = parseAiReferenceSelection(message.selection);
  const blocks = parseCanonicalFeedbackBlocks(message.blocks);
  if (!selection || !blocks) return null;

  return {
    type: 'askAi',
    ...(target ? { target } : {}),
    markdown: message.markdown,
    before: message.before,
    after: message.after,
    selection,
    blocks,
  };
}
