# Task: Ask an AI about the selected text

## 1. Task Metadata

- **Task name:** Ask an AI about the selected text
- **Slug:** ask-ai-selection
- **Status:** in-progress
- **Created:** 2027-01-01
- **Last updated:** 2027-01-01
- **Shipped:** _(pending)_

## 2. Context & Problem

- AI tools read the selection from VS Code's active text editor. This editor is a webview, so its selection never reaches them (issue #213).
- VS Code has only a proposed API for this (`customTextEditorNavigation`). Extensions that use proposed APIs cannot be published.
- A hidden or split text editor would have to take focus on every selection.

## 3. Desired Outcome & Scope

- Select text, right-click and choose **Ask Claude**, **Ask Copilot**, **Ask Codex** or **Ask Antigravity**. `Ctrl+Alt+K` (`Cmd+Alt+K` on macOS) asks the one used last. The reference and the quoted text appear in the current chat, ready for a question. Nothing is sent until the user sends it.
- Out of scope: sharing the selection without an action, Claude Code in the terminal (the quote is copied instead).

## 4. UX & Behavior

- Chat text: `@path#L10-14`, then the selection as a Markdown quote, then the quoted words right before and right after the selection, then an empty line for the question. Antigravity drops the last line break, so it gets one more.
- The words before and after are always sent, in one format for every AI. There are at least four on each side, and more until the place is unique in its paragraph or table row. A side without text is left out.
- Selected table cells are quoted row by row, with `|` between the cells. The words around them come from the first and the last row.
- Unsaved changes are saved first, as for Copy Reference for AI, so the AI reads what the user sees.
- A menu item shows only when text is selected and that AI extension is installed. Tables have their own menu, so the items are there too.
- If the chat panel cannot be used, the quote stays on the clipboard and a toast says so.

## 5. Technical Plan

- `src/shared/askAiProtocol.ts`: message contract, parsed fail-closed.
- `src/editor/askAi.ts`: chat text, and delivery by focusing the chat and pasting. The clipboard text is put back afterwards. Antigravity takes the text through `antigravity.addContext`, because pasting did not reach its message box.
- `src/editor/askAiLocation.ts`: lines for a file with HTML blocks, where the block matching of Copy Reference for AI finds none. It pairs the characters that the view shows with the file. Text that fits in more than one place gets no line.
- `src/webview/features/askAi.ts`: request, and the `data-vscode-context` flag for the native menu.
- `MarkdownEditorProvider.ts`, `extension.ts`, `package.json`: wiring, command, key, `webview/context` menu.

## 6. Work Breakdown

- [x] Paste test in real VS Code 1.151.1 with Claude Code 2.1.358 on Windows: the quote landed in the current chat and the clipboard was restored.
- [x] Failing tests, then implementation
- [x] Native check of the built extension by hand on the same versions: shortcut, right-click menu, table menu, and a closed chat with the 200 ms wait
- [x] Paste test for Copilot and Codex in the same VS Code
- [x] Native check by hand of the four menu items, including Antigravity's direct command
- [x] Blind test of the format with fresh Claude agents (a large and a small model) on lines full of repeated text. Reference and quote alone: 7 of 48 places found. With the text before and after: 48 of 48, then 56 of 56 in a second run with short, long and multi-paragraph selections, where text that did not repeat had no words added.
- [x] Failing tests, then implementation of the text before and after
- [ ] Native check of the text before and after in all four chats

## 7. Known limits

- Only clipboard text can be put back. An image on the clipboard is replaced by the quote.
- Delivery waits a fixed time for the chat to take focus, because nothing reports that it did.
