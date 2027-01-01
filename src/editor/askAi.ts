/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file askAi.ts - Put a quote in an AI chat
 * @description No AI chat reads this editor's selection, and most have no
 *              command that adds text to the current chat. So the quote goes
 *              through the clipboard: focus the chat, paste, put the clipboard
 *              back. Antigravity takes the text directly; its message box sits
 *              in a nested frame that VS Code's paste command does not reach.
 */

import * as vscode from 'vscode';
import { ASK_AI_TARGETS, type AskAiTarget } from '../shared/askAiProtocol';
import { COPILOT_CHAT_OPEN_COMMAND, isCopilotChatExtensionPresent } from './copilotContext';

interface AiChat {
  /** Product name, never translated. */
  readonly name: string;
  readonly isInstalled: () => boolean;
  /** Command and arguments that focus the message box of the chat in use. */
  readonly focus: readonly [string, ...unknown[]];
  /** Command that adds text to the message box, where one exists. */
  readonly addText?: string;
}

const AI_CHATS: Record<AskAiTarget, AiChat> = {
  claude: {
    name: 'Claude Code',
    isInstalled: () => isExtensionInstalled('anthropic.claude-code'),
    // The argument tells Claude Code that no text editor selection is meant.
    focus: ['claude-vscode.focus', 'fromElsewhere'],
  },
  copilot: {
    name: 'GitHub Copilot',
    isInstalled: isCopilotChatExtensionPresent,
    focus: [COPILOT_CHAT_OPEN_COMMAND],
  },
  codex: {
    name: 'Codex',
    isInstalled: () => isExtensionInstalled('openai.chatgpt'),
    focus: ['chatgpt.openSidebar'],
  },
  antigravity: {
    name: 'Antigravity',
    isInstalled: () => isExtensionInstalled('google.google-antigravity'),
    focus: ['antigravity.toggleChatFocus', 'focus'],
    addText: 'antigravity.addContext',
  },
};

/** Longest quote in characters; the reference above it still names every line. */
export const MAX_QUOTE_LENGTH = 20_000;

const PASTE_COMMAND = 'editor.action.clipboardPasteAction';

// Neither command reports when the chat has taken focus or read the clipboard.
const FOCUS_SETTLE_MS = 200;
const PASTE_SETTLE_MS = 700;

let delivering = false;

function isExtensionInstalled(id: string): boolean {
  return vscode.extensions.getExtension(id) !== undefined;
}

/** The supported AI chats whose extension is installed, in menu order. */
export function installedAiTargets(): AskAiTarget[] {
  return ASK_AI_TARGETS.filter(target => AI_CHATS[target].isInstalled());
}

/** The product name of an AI chat, for messages. */
export function aiChatName(target: AskAiTarget): string {
  return AI_CHATS[target].name;
}

/**
 * The text for the chat box: reference, quoted selection, room for a question.
 *
 * @param reference - For example `@book.md#L3`
 * @param markdown - The selected text
 */
export function formatAiQuote(reference: string, markdown: string): string {
  const text = markdown.replace(/\r\n?/g, '\n').trim();
  const shown = text.length > MAX_QUOTE_LENGTH ? `${text.slice(0, MAX_QUOTE_LENGTH)}…` : text;
  const quote = shown
    .split('\n')
    .map(line => (line === '' ? '>' : `> ${line}`))
    .join('\n');
  return `${reference}\n${quote}\n\n`;
}

/**
 * Put text in the message box of an AI chat without sending it.
 *
 * @param target - The AI chat
 * @param text - Result of {@link formatAiQuote}
 * @returns False when the chat cannot be used; the text is then left on the
 *   clipboard. A call during a running delivery is ignored.
 */
export async function deliverToAiChat(target: AskAiTarget, text: string): Promise<boolean> {
  // A second run would save the first quote as the user's clipboard.
  if (delivering) return true;
  delivering = true;
  try {
    const chat = AI_CHATS[target];
    if (!chat.isInstalled() || (target === 'claude' && isClaudeInTerminal())) {
      await vscode.env.clipboard.writeText(text);
      return false;
    }

    try {
      if (chat.addText) {
        await vscode.commands.executeCommand(...chat.focus);
        await vscode.commands.executeCommand(chat.addText, text);
      } else {
        await pasteIntoChat(chat, text);
      }
      return true;
    } catch (error) {
      console.error(`[MD4H] Could not add the quote to the ${chat.name} chat:`, error);
      await vscode.env.clipboard.writeText(text);
      return false;
    }
  } finally {
    delivering = false;
  }
}

async function pasteIntoChat(chat: AiChat, text: string): Promise<void> {
  const previous = await vscode.env.clipboard.readText();
  await vscode.env.clipboard.writeText(text);
  await vscode.commands.executeCommand(...chat.focus);
  await delay(FOCUS_SETTLE_MS);
  await vscode.commands.executeCommand(PASTE_COMMAND);
  await delay(PASTE_SETTLE_MS);

  // An empty read can mean an image, which the quote has already replaced.
  if (previous !== '' && (await vscode.env.clipboard.readText()) === text) {
    await vscode.env.clipboard.writeText(previous);
  }
}

/** In terminal mode the focus command targets a terminal, which has no such paste. */
function isClaudeInTerminal(): boolean {
  return vscode.workspace.getConfiguration('claudeCode').get<boolean>('useTerminal', false);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
