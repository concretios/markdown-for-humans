/** @jest-environment node */

/**
 * Ask Claude on the host: the chat text, the paste into the focused chat, and
 * what happens to the user's clipboard.
 */

import * as vscode from 'vscode';
import {
  CLAUDE_FOCUS_COMMAND,
  deliverToClaudeChat,
  formatClaudeQuote,
  MAX_QUOTE_LENGTH,
} from '../../editor/askClaude';
import { MarkdownEditorProvider } from '../../editor/MarkdownEditorProvider';

const PASTE = 'editor.action.clipboardPasteAction';

describe('formatClaudeQuote', () => {
  it('puts the reference first, quotes every line and leaves room for a question', () => {
    expect(formatClaudeQuote('@book.md#L3-5', 'One\n\nTwo\n')).toBe(
      '@book.md#L3-5\n> One\n>\n> Two\n\n'
    );
  });

  it('normalizes Windows line endings', () => {
    expect(formatClaudeQuote('@a.md', 'One\r\nTwo')).toBe('@a.md\n> One\n> Two\n\n');
  });

  it('shortens a very long selection', () => {
    const quote = formatClaudeQuote('@a.md', 'x'.repeat(MAX_QUOTE_LENGTH + 50));
    expect(quote).toBe(`@a.md\n> ${'x'.repeat(MAX_QUOTE_LENGTH)}…\n\n`);
  });
});

describe('Ask Claude delivery', () => {
  let clipboard: string;
  let pasted: string[];
  let executeCommand: jest.Mock;
  let useTerminal: boolean;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    clipboard = 'mine';
    pasted = [];
    useTerminal = false;
    (vscode.env as unknown as { clipboard: unknown }).clipboard = {
      readText: jest.fn(async () => clipboard),
      writeText: jest.fn(async (text: string) => {
        clipboard = text;
      }),
    };
    executeCommand = vscode.commands.executeCommand as jest.Mock;
    executeCommand.mockImplementation(async (command: string) => {
      if (command === PASTE) pasted.push(clipboard);
    });
    (vscode.extensions.getExtension as jest.Mock).mockReturnValue({});
    (vscode.workspace.getConfiguration as jest.Mock).mockImplementation(() => ({
      get: (key: string, fallback: unknown) => (key === 'useTerminal' ? useTerminal : fallback),
    }));
  });

  afterEach(() => jest.useRealTimers());

  async function deliver(text = 'quote'): Promise<boolean> {
    const delivery = deliverToClaudeChat(text);
    await jest.runAllTimersAsync();
    return delivery;
  }

  it('focuses the chat, pastes, then puts the clipboard back', async () => {
    await expect(deliver()).resolves.toBe(true);
    expect(executeCommand.mock.calls.map(call => call[0])).toEqual([CLAUDE_FOCUS_COMMAND, PASTE]);
    expect(pasted).toEqual(['quote']);
    expect(clipboard).toBe('mine');
  });

  it('keeps something the user copied while the quote was being pasted', async () => {
    executeCommand.mockImplementation(async (command: string) => {
      if (command === PASTE) clipboard = 'newer';
    });
    await deliver();
    expect(clipboard).toBe('newer');
  });

  it('ignores a second press while the first is under way', async () => {
    const first = deliverToClaudeChat('one');
    const second = deliverToClaudeChat('two');
    await jest.runAllTimersAsync();
    await Promise.all([first, second]);
    expect(pasted).toEqual(['one']);
    expect(clipboard).toBe('mine');
  });

  it.each([
    [
      'Claude Code is not installed',
      () => (vscode.extensions.getExtension as jest.Mock).mockReturnValue(undefined),
    ],
    [
      'Claude Code runs in the terminal',
      () => {
        useTerminal = true;
      },
    ],
    ['the chat cannot be focused', () => executeCommand.mockRejectedValue(new Error('missing'))],
  ])('leaves the quote on the clipboard when %s', async (_name, arrange) => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    arrange();
    await expect(deliver()).resolves.toBe(false);
    expect(pasted).toEqual([]);
    expect(clipboard).toBe('quote');
  });

  it('resolves the lines and pastes the quote for a request from the view', async () => {
    const provider = new MarkdownEditorProvider({} as unknown as vscode.ExtensionContext);
    (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
      uri: { fsPath: '/work' },
    });
    const document = {
      getText: () => '# Title\n\nFirst\n',
      uri: { toString: () => 'file:///work/book.md', scheme: 'file', fsPath: '/work/book.md' },
      isDirty: false,
    };
    const posted: Array<{ type: string }> = [];
    const webview = {
      postMessage: jest.fn(async (message: { type: string; [key: string]: unknown }) => {
        posted.push(message);
        if (message.type === 'flushPendingEdit') {
          handle({ ...message, type: 'flushPendingEditAck', ok: true });
        }
        return true;
      }),
    };
    const handle = (message: unknown): void =>
      (
        provider as unknown as {
          handleWebviewMessage: (m: unknown, d: unknown, w: unknown) => void;
        }
      ).handleWebviewMessage(message, document, webview);

    const point = { ordinal: 1, steps: [] };
    handle({
      type: 'askClaude',
      markdown: 'First',
      selection: { start: point, end: point },
      blocks: [
        { ordinal: 0, kind: 'heading', markdown: '# Title', contentSize: 7 },
        { ordinal: 1, kind: 'paragraph', markdown: 'First', contentSize: 5 },
      ],
    });
    for (let turn = 0; turn < 20; turn += 1) {
      await new Promise(done => setImmediate(done));
      await jest.advanceTimersByTimeAsync(200);
    }

    expect(pasted).toEqual(['@book.md#L3\n> First\n\n']);
    expect(posted.find(message => message.type === 'askClaude.result')).toEqual({
      type: 'askClaude.result',
      ok: true,
      message: '',
    });
  });
});
