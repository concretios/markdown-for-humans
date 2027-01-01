/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file askClaude.ts - Put a quote in the Claude Code chat
 * @description Claude Code has no command that adds text to the current chat,
 *              only ones that start a new chat. So the quote goes through the
 *              clipboard: focus the chat, paste, put the clipboard back.
 */

import * as vscode from 'vscode';

/** Focuses the message box of the chat in use, or opens one. */
export const CLAUDE_FOCUS_COMMAND = 'claude-vscode.focus';

/** Longest quote in characters; the reference above it still names every line. */
export const MAX_QUOTE_LENGTH = 20_000;

const CLAUDE_EXTENSION_ID = 'anthropic.claude-code';
const PASTE_COMMAND = 'editor.action.clipboardPasteAction';

// Neither command reports when the chat has taken focus or read the clipboard.
const FOCUS_SETTLE_MS = 200;
const PASTE_SETTLE_MS = 700;

let delivering = false;

/** Whether the Claude Code extension is installed. */
export function isClaudeCodeInstalled(): boolean {
  return vscode.extensions.getExtension(CLAUDE_EXTENSION_ID) !== undefined;
}

/**
 * The text for the chat box: reference, quoted selection, room for a question.
 *
 * @param reference - For example `@book.md#L3`
 * @param markdown - The selected text
 */
export function formatClaudeQuote(reference: string, markdown: string): string {
  const text = markdown.replace(/\r\n?/g, '\n').trim();
  const shown = text.length > MAX_QUOTE_LENGTH ? `${text.slice(0, MAX_QUOTE_LENGTH)}…` : text;
  const quote = shown
    .split('\n')
    .map(line => (line === '' ? '>' : `> ${line}`))
    .join('\n');
  return `${reference}\n${quote}\n\n`;
}

/**
 * Paste text into the Claude Code chat without sending it.
 *
 * @param text - Result of {@link formatClaudeQuote}
 * @returns False when the chat panel cannot be used; the text is then left on
 *   the clipboard. A call during a running delivery is ignored.
 */
export async function deliverToClaudeChat(text: string): Promise<boolean> {
  // A second run would save the first quote as the user's clipboard.
  if (delivering) return true;
  delivering = true;
  try {
    const previous = await vscode.env.clipboard.readText();
    await vscode.env.clipboard.writeText(text);

    // In terminal mode the focus command targets a terminal, which has no such paste.
    const useTerminal = vscode.workspace
      .getConfiguration('claudeCode')
      .get<boolean>('useTerminal', false);
    if (!isClaudeCodeInstalled() || useTerminal) return false;

    try {
      // The argument tells Claude Code that no text editor selection is meant.
      await vscode.commands.executeCommand(CLAUDE_FOCUS_COMMAND, 'fromElsewhere');
      await delay(FOCUS_SETTLE_MS);
      await vscode.commands.executeCommand(PASTE_COMMAND);
      await delay(PASTE_SETTLE_MS);
    } catch (error) {
      console.error('[MD4H] Could not paste into the Claude Code chat:', error);
      return false;
    }

    // An empty read can mean an image, which the quote has already replaced.
    if (previous !== '' && (await vscode.env.clipboard.readText()) === text) {
      await vscode.env.clipboard.writeText(previous);
    }
    return true;
  } finally {
    delivering = false;
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
