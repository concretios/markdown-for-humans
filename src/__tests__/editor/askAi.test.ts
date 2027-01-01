/** @jest-environment node */

/**
 * Ask an AI on the host: the chat text, the paste into the focused chat, and
 * what happens to the user's clipboard.
 */

import * as vscode from 'vscode';
import { deliverToAiChat, formatAiQuote, MAX_QUOTE_LENGTH } from '../../editor/askAi';
import type { AskAiPlace, AskAiTarget } from '../../shared/askAiProtocol';
import { MarkdownEditorProvider } from '../../editor/MarkdownEditorProvider';

const PASTE = 'editor.action.clipboardPasteAction';

describe('formatAiQuote', () => {
  it('puts the reference first, quotes every line and leaves room for a question', () => {
    expect(formatAiQuote('@book.md#L3-5', 'One\n\nTwo\n')).toBe(
      '@book.md#L3-5\n> One\n>\n> Two\n\n'
    );
  });

  it('adds the text on each side of the selection', () => {
    expect(formatAiQuote('@a.md#L1', 'old', 'man, while the', 'clock in the')).toBe(
      '@a.md#L1\n> old\n\n' +
        'Text right before the selection:\n> man, while the\n\n' +
        'Text right after the selection:\n> clock in the\n\n'
    );
  });

  it('leaves out a side that has no text', () => {
    expect(formatAiQuote('@a.md#L1', 'The', '', 'old man')).toBe(
      '@a.md#L1\n> The\n\nText right after the selection:\n> old man\n\n'
    );
    expect(formatAiQuote('@a.md#L1', 'house.', 'the old', ' ')).toBe(
      '@a.md#L1\n> house.\n\nText right before the selection:\n> the old\n\n'
    );
  });

  it('normalizes Windows line endings', () => {
    expect(formatAiQuote('@a.md', 'One\r\nTwo')).toBe('@a.md\n> One\n> Two\n\n');
  });

  it('shortens a very long selection', () => {
    const quote = formatAiQuote('@a.md', 'x'.repeat(MAX_QUOTE_LENGTH + 50));
    expect(quote).toBe(`@a.md\n> ${'x'.repeat(MAX_QUOTE_LENGTH)}…\n\n`);
  });
});

describe('Ask an AI delivery', () => {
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

  async function deliver(target: AskAiTarget = 'claude'): Promise<boolean> {
    const delivery = deliverToAiChat(target, 'quote');
    await jest.runAllTimersAsync();
    return delivery;
  }

  it.each<[AskAiTarget, unknown[]]>([
    ['claude', ['claude-vscode.focus', 'fromElsewhere']],
    ['copilot', ['workbench.action.chat.open']],
    ['codex', ['chatgpt.openSidebar']],
  ])('focuses the %s chat, pastes, then puts the clipboard back', async (target, focus) => {
    await expect(deliver(target)).resolves.toBe(true);
    expect(executeCommand.mock.calls).toEqual([focus, [PASTE]]);
    expect(pasted).toEqual(['quote']);
    expect(clipboard).toBe('mine');
  });

  it('hands Antigravity the text directly with one more line, and never touches the clipboard', async () => {
    await expect(deliver('antigravity')).resolves.toBe(true);
    expect(executeCommand.mock.calls).toEqual([
      ['antigravity.toggleChatFocus', 'focus'],
      ['antigravity.addContext', 'quote\n'],
    ]);
    expect(vscode.env.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('leaves the quote on the clipboard when Antigravity refuses it', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    executeCommand.mockRejectedValue(new Error('missing'));
    await expect(deliver('antigravity')).resolves.toBe(false);
    expect(clipboard).toBe('quote');
  });

  it('ignores the Claude terminal setting for another AI', async () => {
    useTerminal = true;
    await expect(deliver('codex')).resolves.toBe(true);
  });

  it('keeps something the user copied while the quote was being pasted', async () => {
    executeCommand.mockImplementation(async (command: string) => {
      if (command === PASTE) clipboard = 'newer';
    });
    await deliver();
    expect(clipboard).toBe('newer');
  });

  it('ignores a second press while the first is under way', async () => {
    const first = deliverToAiChat('claude', 'one');
    const second = deliverToAiChat('claude', 'two');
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

  /** Sends one request from the view and waits for the whole delivery. */
  async function request(
    provider: MarkdownEditorProvider,
    target?: AskAiTarget,
    place?: AskAiPlace,
    source = '# Title\n\nFirst\n'
  ): Promise<Array<{ type: string }>> {
    (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
      uri: { fsPath: '/work' },
    });
    const document = {
      getText: () => source,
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
      type: 'askAi',
      ...(target ? { target } : {}),
      markdown: 'First',
      before: 'The',
      after: 'line',
      ...(place ? { place } : {}),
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
    return posted;
  }

  function createProvider(): MarkdownEditorProvider {
    const state = new Map<string, unknown>();
    return new MarkdownEditorProvider({
      globalState: {
        get: (key: string) => state.get(key),
        update: async (key: string, value: unknown) => void state.set(key, value),
      },
    } as unknown as vscode.ExtensionContext);
  }

  it('resolves the lines and pastes the quote for a request from the view', async () => {
    const posted = await request(createProvider(), 'claude');
    expect(pasted).toEqual([
      '@book.md#L3\n> First\n\n' +
        'Text right before the selection:\n> The\n\n' +
        'Text right after the selection:\n> line\n\n',
    ]);
    expect(posted.find(message => message.type === 'askAi.result')).toEqual({
      type: 'askAi.result',
      ok: true,
      message: '',
    });
  });

  it('still names the line when HTML keeps the blocks from being matched', async () => {
    const place = {
      blocks: ['Title', 'First'],
      start: { ordinal: 1, offset: 0 },
      end: { ordinal: 1, offset: 5 },
    };
    const source = '# Title\n\n<script>\n  first();\n</script>\n\nFirst\n';
    await request(createProvider(), 'claude', place, source);
    expect(pasted[0]).toMatch(/^@book\.md#L7\n> First\n/);
  });

  it('sends the shortcut to the AI used last', async () => {
    const provider = createProvider();
    await request(provider, 'codex');
    executeCommand.mockClear();
    await request(provider);
    expect(executeCommand.mock.calls[0]).toEqual(['chatgpt.openSidebar']);
  });

  it('sends the first shortcut to an AI that is installed', async () => {
    (vscode.extensions.getExtension as jest.Mock).mockImplementation((id: string) =>
      id === 'openai.chatgpt' ? {} : undefined
    );
    await request(createProvider());
    expect(executeCommand.mock.calls[0]).toEqual(['chatgpt.openSidebar']);
  });
});
