/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * @fileoverview Ensures selected text in the rich editor applies VS Code's
 * selection foreground token so text remains readable in high-contrast themes.
 */

import { readFileSync } from 'fs';
import * as path from 'path';

const css = readFileSync(path.resolve(__dirname, '../../webview/editor.css'), 'utf8');

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|})\\s*${escaped}\\s*{([^}]*)}`, 'm').exec(css);
  if (!match) throw new Error(`No rule found for ${selector}`);
  return match[1];
}

describe('editor selection styles', () => {
  it('applies editor.selectionForeground with inherit fallback on .markdown-editor ::selection', () => {
    const body = ruleBody('.markdown-editor ::selection');

    expect(body).toMatch(/background-color:\s*var\(--md-selection\);/);
    expect(body).toMatch(/color:\s*var\(--vscode-editor-selectionForeground,\s*inherit\);/);
  });
});
