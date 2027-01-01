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

/** Stands for an image, formula or other object in {@link AskAiPlace.blocks}. */
export const SHOWN_OBJECT = '\uFFFC';

/** One end of the selection, counted in the characters that one block shows. */
export interface AskAiPlacePoint {
  /** Index in {@link AskAiPlace.blocks}. */
  ordinal: number;
  /** Start: index of the first selected character. End: index after the last one. */
  offset: number;
}

/** What the view shows at the selection; the host finds the same text in the file. */
export interface AskAiPlace {
  /**
   * Everything each top-level block shows, without spaces and line breaks. The
   * index is `CanonicalFeedbackBlock.ordinal`.
   */
  blocks: readonly string[];
  start: AskAiPlacePoint;
  end: AskAiPlacePoint;
}

/**
 * Text without spaces and line breaks. The view and the file lay them out
 * differently, so both sides compare and count only the other characters.
 */
export function shownCharacters(text: string): string {
  return text.replace(/\s+/g, '');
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
  /** Finds the lines when `blocks` cannot be matched to the file. */
  place?: AskAiPlace;
  selection: AiReferenceSelection;
  blocks: readonly CanonicalFeedbackBlock[];
}

function parsePlacePoint(value: unknown, blocks: readonly string[]): AskAiPlacePoint | null {
  if (typeof value !== 'object' || value === null) return null;
  const { ordinal, offset } = value as Record<string, unknown>;
  if (!Number.isSafeInteger(ordinal) || !Number.isSafeInteger(offset)) return null;
  const length = blocks[ordinal as number]?.length ?? -1;
  if ((offset as number) < 0 || (offset as number) > length) return null;
  return { ordinal: ordinal as number, offset: offset as number };
}

function parsePlace(value: unknown): AskAiPlace | null {
  if (typeof value !== 'object' || value === null) return null;
  const { blocks, start: rawStart, end: rawEnd } = value as Record<string, unknown>;
  if (!Array.isArray(blocks) || !blocks.every(block => typeof block === 'string')) return null;
  const start = parsePlacePoint(rawStart, blocks);
  const end = parsePlacePoint(rawEnd, blocks);
  if (!start || !end || start.offset >= blocks[start.ordinal].length || end.offset === 0) {
    return null;
  }
  if (start.ordinal > end.ordinal) return null;
  if (start.ordinal === end.ordinal && start.offset >= end.offset) return null;
  return { blocks, start, end };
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
  const place = message.place === undefined ? undefined : parsePlace(message.place);
  if (!selection || !blocks || place === null) return null;

  return {
    type: 'askAi',
    ...(target ? { target } : {}),
    markdown: message.markdown,
    before: message.before,
    after: message.after,
    ...(place ? { place } : {}),
    selection,
    blocks,
  };
}
