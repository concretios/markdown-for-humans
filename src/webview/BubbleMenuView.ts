/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * @fileoverview Toolbar and menu components for the WYSIWYG markdown editor.
 * Provides:
 * - Compact formatting toolbar with Codicon icons
 * - Table context menu for row/column operations
 * - Dropdown menus for headings, code blocks, and diagrams
 *
 * @module BubbleMenuView
 */

import * as l10n from './l10n';
import { ASK_AI_TARGETS, type AskAiTarget } from '../shared/askAiProtocol';
import { MERMAID_TEMPLATES } from './mermaidTemplates';
import { fitFeedbackToolbarLabels } from './utils/fitFeedbackToolbarLabels';
import { showTableInsertDialog } from './features/tableInsert';
import { showLinkDialog } from './features/linkDialog';
import { showImageInsertDialog } from './features/imageInsertDialog';
import { parseFenceInfo, replaceFenceLanguage } from './highlighting/fenceInfo';
import { resolveGrammar } from './highlighting/languageRegistry';
import type { Editor } from '@tiptap/core';
import { Selection } from '@tiptap/pm/state';
import type { Transaction } from '@tiptap/pm/state';

// Store reference to refresh function so it can be called externally
let toolbarRefreshFunction: (() => void) | null = null;
let feedbackToolbarRenderFunction: ((state: FeedbackToolbarState) => void) | null = null;

/** Visual and accessible disclosure state for the Feedback comments surface. */
export type FeedbackCommentsState = 'hidden' | 'collapsed' | 'expanded';

/** Local UI phase for the pointer-enhanced Feedback area capture. */
export type FeedbackCaptureUiState = 'idle' | 'armed' | 'rasterizing';

/** Stable target for saved-comment markers that disclose detail cards. */
export const FEEDBACK_COMMENTS_PANEL_ID = 'feedback-comments-panel';
/** Stable target for the toolbar control that shows or hides the comments rail. */
export const FEEDBACK_COMMENTS_RAIL_ID = 'feedback-comments-rail';

/**
 * Resolve the positioning context for the Feedback overflow menu.
 *
 * @param trigger - Current More feedback actions control, when mounted.
 * @param fallback - Toolbar used before or outside the grouped Feedback layout.
 * @returns The dedicated menu host, centered Feedback group, or toolbar fallback.
 */
export function getFeedbackToolbarMenuHost(
  trigger: HTMLElement | null,
  fallback: HTMLElement
): HTMLElement {
  return (
    trigger?.closest<HTMLElement>('[data-feedback-menu-host]') ??
    trigger?.closest<HTMLElement>('[data-feedback-toolbar-group]') ??
    fallback
  );
}

export interface FeedbackToolbarState {
  active: boolean;
  count?: number;
  commentsState?: FeedbackCommentsState;
  commentsLocked?: boolean;
  /** @deprecated Pass commentsState so collapsed and expanded remain distinct. */
  commentsVisible?: boolean;
  invalidated?: boolean;
  starting?: boolean;
  closing?: boolean;
  captureState?: FeedbackCaptureUiState;
}

let feedbackToolbarState: FeedbackToolbarState = { active: false };

/**
 * Normalize selection and create a code block
 *
 * Strips all formatting (marks) from the selection, extracts plain text,
 * and replaces it with a single code block node. Existing code blocks keep their
 * authored fence metadata when the language changes.
 *
 * @param editor - TipTap editor instance
 * @param language - Programming language for syntax highlighting
 */
function setCodeBlockNormalized(editor: Editor, language: string): void {
  const { state } = editor;
  const { from, to, empty } = state.selection;

  // Metadata belongs to the authored fence, so changing its language must retain it.
  if (editor.isActive('codeBlock')) {
    editor
      .chain()
      .focus()
      .command(({ tr, dispatch }) => {
        if (dispatch) {
          tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos) => {
            if (node.type.name !== 'codeBlock') return;
            tr.setNodeMarkup(pos, undefined, {
              ...node.attrs,
              language: replaceFenceLanguage(node.attrs.language, language),
            });
            return false;
          });
        }
        return true;
      })
      .run();
    return;
  }

  // For empty selection, insert an empty code block and position cursor inside it
  if (empty) {
    // Use setCodeBlock which properly creates a code block and positions cursor inside
    // This ensures editor.isActive('codeBlock') returns true immediately after
    editor.chain().focus().setCodeBlock({ language }).run();
    return;
  }

  // Extract plain text from selection (strips all marks)
  // Use empty string as block separator to keep content on same line within selection
  const plainText = state.doc.textBetween(from, to, '\n');

  // Replace selection with a single code block containing the plain text
  editor
    .chain()
    .focus()
    .deleteRange({ from, to })
    .insertContent({
      type: 'codeBlock',
      attrs: { language },
      content: plainText
        ? [
            {
              type: 'text',
              text: plainText,
            },
          ]
        : undefined,
    })
    .run();
}

// Track editor focus state
let isEditorFocused = false;
let focusChangeListener: ((e: Event) => void) | null = null;

// Whether GitHub Copilot can take document context. The host reports it; the
// Add to GitHub Copilot button is shown only while it is true.
let copilotChatAvailable = false;

/** Show or hide the GitHub Copilot actions, per the host's availability report. */
export function setToolbarCopilotVisible(visible: boolean): void {
  copilotChatAvailable = visible;
  updateToolbarStates();
}

type ToolbarIcon = {
  name?: string;
  // Inline SVG markup. When set it takes precedence over `name`/`fallback` and
  // is rendered as-is, letting a button use a purpose-drawn glyph instead of a
  // codicon. Use `currentColor` for strokes/fills so it inherits the toolbar
  // text colour and theme.
  svg?: string;
  fallback: string;
  badge?: string;
  // Set when a language replaces a letter glyph with its own letter, which is then
  // drawn bold, italic or struck through so it still shows what the button does.
  letterStyle?: LetterStyle;
};

type LetterStyle = 'bold' | 'italic' | 'strikethrough';

// Custom "√x" radical glyph for the Math toolbar button. A codicon (previously
// `symbol-numeric`) read as Slack-like and not obviously math; this stroke path
// inherits the toolbar colour via `currentColor`, stays crisp at 16px, and is
// visually distinct from every other toolbar icon.
const MATH_RADICAL_ICON_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polyline points="2,12 5,12 8,20 12,4 23,4"></polyline><line x1="14.5" y1="10.5" x2="20" y2="16.5"></line><line x1="20" y1="10.5" x2="14.5" y2="16.5"></line></svg>`;

// Picture / mountain-sun glyph for Insert image. `codicon-file-media` reads as a
// dog-eared document with an upload badge next to link and chart icons; this
// conventional framed landscape uses `currentColor` so it stays theme-aware.
const INSERT_IMAGE_ICON_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21,15 16,10 5,21"></polyline></svg>`;

type ToolbarActionButton = {
  type: 'button';
  label: string;
  title?: string;
  action: () => void;
  isActive?: () => boolean;
  className?: string;
  icon: ToolbarIcon;
  requiresFocus?: boolean; // Whether this button requires editor focus to be enabled
  // Whether clicking this button must not blur the editor. The default browser
  // behaviour blurs the contenteditable on `mousedown`, which means `action()`
  // runs against an unfocused editor. Buttons that read live editor state
  // (selection, focus) at click time should set this to true.
  preserveEditorFocus?: boolean;
  // Whether the button is shown at all, e.g. because its feature needs another
  // extension. Hidden buttons are removed from the layout and the tab order.
  isVisible?: () => boolean;
  visibleText?: string;
  feedbackData?: 'start';
};

type ToolbarDropdownItem = {
  label: string;
  action: () => void;
  icon?: ToolbarIcon;
  isEnabled?: () => boolean; // Function to check if item should be enabled
  isActive?: () => boolean;
};

type ToolbarDropdown = {
  type: 'dropdown';
  label: string;
  title?: string;
  className?: string;
  icon: ToolbarIcon;
  items: ToolbarDropdownItem[];
  requiresFocus?: boolean; // Whether this dropdown requires editor focus to be enabled
  isActive?: () => boolean; // Function to determine if dropdown should appear active
};

type ToolbarSeparator = { type: 'separator' };

type ToolbarItem = ToolbarActionButton | ToolbarDropdown | ToolbarSeparator;

let codiconCheckScheduled = false;

function ensureCodiconFont() {
  if (codiconCheckScheduled) return;
  codiconCheckScheduled = true;

  if (!('fonts' in document) || typeof document.fonts?.load !== 'function') {
    document.documentElement.classList.add('codicon-fallback');
    return;
  }

  document.fonts
    .load('16px "codicon"')
    .then(() => {
      const available = document.fonts.check('16px "codicon"');
      if (!available) {
        document.documentElement.classList.add('codicon-fallback');
      } else {
        document.documentElement.classList.remove('codicon-fallback');
      }
    })
    .catch(() => {
      document.documentElement.classList.add('codicon-fallback');
    });
}

function createIconElement(icon: ToolbarIcon | undefined, baseClass: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = baseClass;
  span.setAttribute('aria-hidden', 'true');

  if (!icon) return span;

  if (icon.svg) {
    span.classList.add('uses-svg-icon');
    span.innerHTML = icon.svg;
  } else if (icon.name) {
    span.classList.add('codicon', `codicon-${icon.name}`, 'uses-codicon');
  } else if (icon.fallback) {
    span.textContent = icon.fallback;
  }

  // SVG icons render their own glyph, so skip the codicon text-fallback path
  // (otherwise the fallback string would appear alongside the SVG).
  if (icon.fallback && !icon.svg) {
    span.setAttribute('data-fallback', icon.fallback);
    if (!icon.name) {
      span.textContent = icon.fallback;
    }
  }

  if (icon.letterStyle) {
    span.classList.add(`toolbar-letter-${icon.letterStyle}`);
  }

  if (icon.badge) {
    span.classList.add('heading-icon');
    span.setAttribute('data-badge', icon.badge);
  }

  return span;
}

/**
 * Icon for a button whose glyph is a letter, such as B for Bold.
 *
 * The icon font draws the English letter. A language that prints another
 * letter on that button gets it as text; every other language keeps the glyph.
 *
 * @param name - Codicon name of the English glyph, also the style a text letter is drawn in
 * @param english - The letter the glyph shows
 * @param localized - The letter for the display language
 */
function letterIcon(name: LetterStyle, english: string, localized: string): ToolbarIcon {
  return localized === english
    ? { name, fallback: english }
    : { fallback: localized, letterStyle: name };
}

function closeAllDropdowns() {
  document.querySelectorAll('.toolbar-dropdown-menu').forEach(menu => {
    (menu as HTMLElement).style.display = 'none';
  });

  document.querySelectorAll('.toolbar-dropdown button[aria-expanded="true"]').forEach(btn => {
    (btn as HTMLElement).setAttribute('aria-expanded', 'false');
  });
}

/**
 * Update toolbar active states (can be called from outside)
 */
export function updateToolbarStates() {
  if (toolbarRefreshFunction) {
    toolbarRefreshFunction();
  }
}

/**
 * Swap the formatting toolbar between normal editing and the focused Feedback
 * action set. Normal controls are detached, not merely visually hidden, so
 * they cannot receive focus or be announced during a frozen review.
 *
 * @param state - Current Feedback session, count, and comments disclosure state.
 */
export function setFeedbackToolbarState(state: FeedbackToolbarState): void {
  const commentsState =
    state.commentsState ?? (state.commentsVisible === false ? 'hidden' : 'collapsed');
  feedbackToolbarState = {
    active: state.active,
    count: Math.max(0, state.count ?? 0),
    commentsState,
    commentsLocked: state.commentsLocked ?? false,
    commentsVisible: commentsState !== 'hidden',
    invalidated: state.invalidated ?? false,
    starting: state.starting ?? false,
    closing: state.closing ?? false,
    captureState: state.captureState ?? 'idle',
  };
  feedbackToolbarRenderFunction?.(feedbackToolbarState);
}

/**
 * Create compact formatting toolbar with clean, minimal design.
 *
 * @param editor - TipTap editor instance
 * @returns HTMLElement containing the toolbar
 */
export function createFormattingToolbar(editor: Editor): HTMLElement {
  ensureCodiconFont();

  const toolbar = document.createElement('div');
  toolbar.className = 'formatting-toolbar';

  const isMac = navigator.platform.toLowerCase().includes('mac');
  const modKeyLabel = isMac ? 'Cmd' : 'Ctrl';

  const buttons: ToolbarItem[] = [
    {
      type: 'button',
      label: l10n.t('Start feedback'),
      title: l10n.t('Log feedback for an LLM'),
      icon: { name: 'comment-discussion-sparkle', fallback: '✦' },
      feedbackData: 'start',
      className: 'feedback-start-button',
      action: () => {
        window.dispatchEvent(new CustomEvent('feedbackStartRequested'));
      },
    },
    {
      type: 'button',
      label: l10n.t('Copy AI reference'),
      title: l10n.t({
        message: 'Copy reference for AI ({0})',
        args: ['@file#L10-14'],
        comment: 'Toolbar tooltip. {0} is an example of the copied text, such as @file#L10-14',
      }),
      icon: { name: 'mention', fallback: '@' },
      action: () => {
        window.dispatchEvent(new CustomEvent('copyReferenceForAi'));
      },
      isActive: () => false,
      className: 'copy-reference-button',
    },
    {
      type: 'button',
      label: l10n.t('Add to GitHub Copilot'),
      title: l10n.t('Add to GitHub Copilot'),
      icon: { name: 'copilot', fallback: 'GH' },
      action: () => {
        window.dispatchEvent(new CustomEvent('addToCopilot'));
      },
      isActive: () => false,
      className: 'copilot-add-button',
      // GitHub Copilot takes the context only when it is installed and its
      // chat is there, so the button appears only then.
      isVisible: () => copilotChatAvailable,
    },
    { type: 'separator' },
    {
      type: 'button',
      label: l10n.t('Bold'),
      title: l10n.t('Toggle bold ({0}+B)', modKeyLabel),
      icon: letterIcon('bold', 'B', l10n.t({ message: 'B', comment: 'Bold button letter' })),
      action: () => editor.chain().focus().toggleBold().run(),
      isActive: () => editor.isActive('bold'),
      className: 'bold',
      requiresFocus: true,
    },
    {
      type: 'button',
      label: l10n.t('Italic'),
      title: l10n.t('Toggle italic ({0}+I)', modKeyLabel),
      icon: letterIcon('italic', 'I', l10n.t({ message: 'I', comment: 'Italic button letter' })),
      action: () => editor.chain().focus().toggleItalic().run(),
      isActive: () => editor.isActive('italic'),
      className: 'italic',
      requiresFocus: true,
    },
    {
      type: 'button',
      label: l10n.t('Strikethrough'),
      title: l10n.t('Toggle strikethrough'),
      icon: letterIcon(
        'strikethrough',
        'S',
        l10n.t({ message: 'S', comment: 'Strikethrough button letter' })
      ),
      action: () => editor.chain().focus().toggleStrike().run(),
      isActive: () => editor.isActive('strike'),
      className: 'strike',
      requiresFocus: true,
    },
    {
      type: 'button',
      label: l10n.t('Inline code'),
      title: l10n.t('Toggle inline code'),
      icon: { name: 'code', fallback: '<>' },
      action: () => editor.chain().focus().toggleCode().run(),
      isActive: () => editor.isActive('code'),
      className: 'code-icon',
      requiresFocus: true,
    },
    {
      type: 'button',
      label: l10n.t('Heading 1'),
      title: l10n.t('Toggle Heading 1'),
      icon: { fallback: l10n.t({ message: 'H1', comment: 'Heading 1 button text' }) },
      action: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
      isActive: () => editor.isActive('heading', { level: 1 }),
      requiresFocus: true,
    },
    {
      type: 'button',
      label: l10n.t('Heading 2'),
      title: l10n.t('Toggle Heading 2'),
      icon: { fallback: l10n.t({ message: 'H2', comment: 'Heading 2 button text' }) },
      action: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      isActive: () => editor.isActive('heading', { level: 2 }),
      requiresFocus: true,
    },
    {
      type: 'button',
      label: l10n.t('Heading 3'),
      title: l10n.t('Toggle Heading 3'),
      icon: { fallback: l10n.t({ message: 'H3', comment: 'Heading 3 button text' }) },
      action: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
      isActive: () => editor.isActive('heading', { level: 3 }),
      requiresFocus: true,
    },
    {
      type: 'dropdown',
      label: l10n.t('More headings'),
      title: l10n.t('More heading levels'),
      icon: { name: 'text-size', fallback: 'H+' },
      requiresFocus: true,
      items: [
        {
          label: l10n.t('Heading 4 (H4)'),
          action: () => editor.chain().focus().toggleHeading({ level: 4 }).run(),
        },
        {
          label: l10n.t('Heading 5 (H5)'),
          action: () => editor.chain().focus().toggleHeading({ level: 5 }).run(),
        },
        {
          label: l10n.t('Heading 6 (H6)'),
          action: () => editor.chain().focus().toggleHeading({ level: 6 }).run(),
        },
      ],
    },
    { type: 'separator' },
    {
      type: 'button',
      label: l10n.t('Bullet list'),
      title: l10n.t('Toggle bullet list'),
      icon: { name: 'list-unordered', fallback: '•' },
      action: () => editor.chain().focus().toggleBulletList().run(),
      isActive: () => editor.isActive('bulletList'),
      requiresFocus: true,
    },
    {
      type: 'button',
      label: l10n.t('Numbered list'),
      title: l10n.t('Toggle numbered list'),
      icon: { name: 'list-ordered', fallback: '1.' },
      action: () => editor.chain().focus().toggleOrderedList().run(),
      isActive: () => editor.isActive('orderedList'),
      requiresFocus: true,
    },
    {
      type: 'button',
      label: l10n.t('Task list'),
      title: l10n.t('Toggle task list (checkboxes)'),
      icon: { name: 'tasklist', fallback: '☐' },
      action: () => editor.chain().focus().toggleTaskList().run(),
      isActive: () => editor.isActive('taskList'),
      requiresFocus: true,
    },
    { type: 'separator' },
    {
      type: 'dropdown',
      label: l10n.t('Table'),
      title: l10n.t('Insert and edit table'),
      icon: { name: 'table', fallback: 'Tbl' },
      requiresFocus: true,
      isActive: () => editor.isActive('table'),
      items: [
        {
          label: l10n.t('Insert Table'),
          icon: { name: 'add', fallback: '+' },
          action: () => showTableInsertDialog(editor),
          isEnabled: () => !editor.isActive('table'), // Only enabled when NOT in a table
        },
        {
          label: l10n.t('Add Column Before'),
          icon: { name: 'arrow-left', fallback: '←' },
          action: () => editor.chain().focus().addColumnBefore().run(),
          isEnabled: () => editor.isActive('table'), // Only enabled when in a table
        },
        {
          label: l10n.t('Add Column After'),
          icon: { name: 'arrow-right', fallback: '→' },
          action: () => editor.chain().focus().addColumnAfter().run(),
          isEnabled: () => editor.isActive('table'),
        },
        {
          label: l10n.t('Delete Column'),
          icon: { name: 'remove', fallback: '×' },
          action: () => editor.chain().focus().deleteColumn().run(),
          isEnabled: () => editor.isActive('table'),
        },
        {
          label: l10n.t('Add Row Before'),
          icon: { name: 'arrow-up', fallback: '↑' },
          action: () => editor.chain().focus().addRowBefore().run(),
          isEnabled: () => editor.isActive('table'),
        },
        {
          label: l10n.t('Add Row After'),
          icon: { name: 'arrow-down', fallback: '↓' },
          action: () => editor.chain().focus().addRowAfter().run(),
          isEnabled: () => editor.isActive('table'),
        },
        {
          label: l10n.t('Delete Row'),
          icon: { name: 'trash', fallback: '–' },
          action: () => editor.chain().focus().deleteRow().run(),
          isEnabled: () => editor.isActive('table'),
        },
        {
          label: l10n.t('Delete Table'),
          icon: { name: 'trash', fallback: '✕' },
          action: () => editor.chain().focus().deleteTable().run(),
          isEnabled: () => editor.isActive('table'),
        },
      ],
    },
    {
      type: 'button',
      label: l10n.t('Quote'),
      title: l10n.t('Toggle block quote'),
      icon: { name: 'quote', fallback: '"' },
      action: () => editor.chain().focus().toggleBlockquote().run(),
      isActive: () => editor.isActive('blockquote'),
      requiresFocus: true,
    },
    {
      type: 'dropdown',
      label: l10n.t('Alert'),
      title: l10n.t('Insert GitHub alert'),
      icon: { name: 'info', fallback: '!' },
      requiresFocus: true,
      isActive: () => editor.isActive('githubAlert'),
      items: [
        {
          label: ` ${l10n.t('Note')}`,
          icon: { name: 'info', fallback: 'ℹ' },
          action: () => {
            editor
              .chain()
              .focus()
              .insertContent(`> [!NOTE]\n> `, { contentType: 'markdown' })
              .run();
          },
        },
        {
          label: ` ${l10n.t('Tip')}`,
          icon: { name: 'lightbulb', fallback: '💡' },
          action: () => {
            editor.chain().focus().insertContent(`> [!TIP]\n> `, { contentType: 'markdown' }).run();
          },
        },
        {
          label: ` ${l10n.t('Important')}`,
          icon: { name: 'megaphone', fallback: '📢' },
          action: () => {
            editor
              .chain()
              .focus()
              .insertContent(`> [!IMPORTANT]\n> `, { contentType: 'markdown' })
              .run();
          },
        },
        {
          label: ` ${l10n.t('Warning')}`,
          icon: { name: 'warning', fallback: '⚠' },
          action: () => {
            editor
              .chain()
              .focus()
              .insertContent(`> [!WARNING]\n> `, { contentType: 'markdown' })
              .run();
          },
        },
        {
          label: ` ${l10n.t('Caution')}`,
          icon: { name: 'error', fallback: '🛑' },
          action: () => {
            editor
              .chain()
              .focus()
              .insertContent(`> [!CAUTION]\n> `, { contentType: 'markdown' })
              .run();
          },
        },
      ],
    },
    {
      type: 'dropdown',
      label: l10n.t('Code block'),
      title: l10n.t('Insert code block'),
      icon: { name: 'code', fallback: '{}' },
      requiresFocus: true,
      isActive: () => editor.isActive('codeBlock'),
      items: [
        [l10n.t('Plain Text'), 'plaintext'],
        ['JavaScript', 'javascript'],
        ['TypeScript', 'typescript'],
        ['Python', 'python'],
        ['Bash', 'bash'],
        ['JSON', 'json'],
        ['Markdown', 'markdown'],
        ['CSS', 'css'],
        ['HTML', 'html'],
        ['SQL', 'sql'],
        ['Java', 'java'],
        ['C#', 'csharp'],
        ['Go', 'go'],
        ['Rust', 'rust'],
        ['ABAP', 'abap'],
      ].map(([label, language]) => ({
        label,
        action: () => setCodeBlockNormalized(editor, language),
        isActive: () =>
          editor.isActive('codeBlock') &&
          resolveGrammar(parseFenceInfo(editor.getAttributes('codeBlock').language).language) ===
            resolveGrammar(language),
      })),
    },
    {
      type: 'button',
      label: l10n.t('Link'),
      title: l10n.t('Insert/edit link ({0}+K {0}+L)', modKeyLabel),
      icon: { name: 'link', fallback: '🔗' },
      action: () => showLinkDialog(editor),
      isActive: () => editor.isActive('link'),
      requiresFocus: true,
    },
    {
      type: 'button',
      label: l10n.t('Image'),
      title: l10n.t('Insert image'),
      icon: { svg: INSERT_IMAGE_ICON_SVG, fallback: '📷' },
      action: () => {
        // Get vscode API from window (set in editor.ts)
        const vscodeApi = window.vscode;
        if (vscodeApi && editor) {
          showImageInsertDialog(editor, vscodeApi).catch(error => {
            console.error('[MD4H] Failed to show image insert dialog:', error);
          });
        } else {
          console.warn(
            '[MD4H] Cannot show image insert dialog: vscode API or editor not available'
          );
        }
      },
      requiresFocus: false, // Can insert images even when not focused
    },
    {
      type: 'dropdown',
      label: 'Mermaid', // l10n-ignore: product name
      title: l10n.t('Insert Mermaid diagram'),
      icon: { name: 'pie-chart', fallback: 'Mer' },
      requiresFocus: true,
      items: MERMAID_TEMPLATES.map(template => ({
        label: template.label,
        action: () => {
          editor
            .chain()
            .focus()
            .insertContent(`\`\`\`mermaid\n${template.diagram}\n\`\`\``, {
              contentType: 'markdown',
            })
            .run();
        },
      })),
    },
    {
      type: 'dropdown',
      label: l10n.t('Math'),
      title: l10n.t('Insert math equation ({0}+Shift+E for display math)', modKeyLabel),
      icon: { svg: MATH_RADICAL_ICON_SVG, fallback: '√x' },
      requiresFocus: true,
      isActive: () => editor.isActive('mathBlock') || editor.isActive('inlineMath'),
      items: [
        {
          label: l10n.t('Display equation ($$…$$)'),
          icon: { fallback: '∑' },
          action: () => {
            window.dispatchEvent(new CustomEvent('insertMath', { detail: { mode: 'block' } }));
          },
        },
        {
          label: l10n.t('Inline equation ($…$)'),
          icon: { fallback: '𝑥' },
          action: () => {
            window.dispatchEvent(new CustomEvent('insertMath', { detail: { mode: 'inline' } }));
          },
        },
      ],
    },
    { type: 'separator' },
    {
      type: 'button',
      label: l10n.t('Outline'),
      title: l10n.t('Toggle Document Outline (TOC)'),
      icon: { name: 'list-tree', fallback: 'TOC' },
      action: () => {
        window.dispatchEvent(new CustomEvent('toggleTocOutline'));
      },
      isActive: () => false,
      className: 'toc-button',
    },
    {
      type: 'button',
      label: l10n.t('Source'),
      title: l10n.t('Open source view (split)'),
      icon: { name: 'split-horizontal', fallback: '</>' },
      action: () => {
        window.dispatchEvent(new CustomEvent('openSourceView'));
      },
      isActive: () => false,
      className: 'source-button',
    },
    { type: 'separator' },
    {
      type: 'button',
      label: l10n.t('Copy MD'),
      title: l10n.t('Copy selection as Markdown'),
      icon: { name: 'copy', fallback: l10n.t('Copy') },
      action: () => {
        window.dispatchEvent(new CustomEvent('copyAsMarkdown'));
      },
      isActive: () => false,
      className: 'copy-button',
    },
    {
      type: 'dropdown',
      label: l10n.t('Export'),
      title: l10n.t('Export document'),
      icon: { name: 'export', fallback: l10n.t('Export') },
      items: [
        {
          label: l10n.t('Export as PDF'),
          action: () => {
            window.dispatchEvent(new CustomEvent('exportDocument', { detail: { format: 'pdf' } }));
          },
        },
        {
          label: l10n.t('Export as Word'),
          action: () => {
            window.dispatchEvent(new CustomEvent('exportDocument', { detail: { format: 'docx' } }));
          },
        },
      ],
    },
    { type: 'separator' },
    {
      type: 'button',
      label: l10n.t('Audit'),
      title: l10n.t('Audit document for broken links and images'),
      icon: { name: 'shield', fallback: '🛡️' },
      action: () => {
        window.dispatchEvent(new CustomEvent('auditDocument'));
      },
      // Now remains active while the loading toast is visible OR the overlay is open
      isActive: () =>
        document.getElementById('audit-overlay')?.classList.contains('visible') ||
        document.querySelector('.toast-loading') !== null,
      className: 'audit-button',
    },
    {
      type: 'button',
      label: l10n.t('Extension settings'),
      title: l10n.t('Extension settings'),
      icon: { name: 'gear', fallback: '⚙' },
      action: () => {
        window.dispatchEvent(new CustomEvent('openExtensionSettings'));
      },
      isActive: () => false,
      className: 'settings-button',
    },
  ];

  const actionButtons: Array<{ config: ToolbarActionButton; element: HTMLButtonElement }> = [];
  const dropdownButtons: Array<{ config: ToolbarDropdown; element: HTMLButtonElement }> = [];
  const dropdownItems: Array<{ config: ToolbarDropdownItem; element: HTMLButtonElement }> = [];

  const refreshActiveStates = () => {
    const feedbackTransitionLocked = Boolean(feedbackToolbarState.starting);

    // Update action buttons active and enabled states
    actionButtons.forEach(({ config, element }) => {
      const active = config.isActive ? config.isActive() : false;
      element.classList.toggle('active', Boolean(active));
      element.setAttribute('aria-pressed', String(Boolean(active)));

      // Capability-gated buttons are absent until their feature is available.
      element.hidden = config.isVisible ? !config.isVisible() : false;

      // Check if button requires focus
      const enabled = !feedbackTransitionLocked && (config.requiresFocus ? isEditorFocused : true);
      element.disabled = !enabled;
      element.classList.toggle('disabled', !enabled);
      element.setAttribute('aria-disabled', String(!enabled));

      // Update title to explain why disabled
      if (feedbackTransitionLocked) {
        element.title = l10n.t(
          '{0} (Feedback transition in progress)',
          config.title || config.label
        );
      } else if (!enabled && config.requiresFocus) {
        element.title = l10n.t('{0} (Click in document to edit)', config.title || config.label);
      } else {
        element.title = config.title || config.label;
      }
    });

    // Update dropdown buttons enabled states
    dropdownButtons.forEach(({ config, element }) => {
      const active = config.isActive ? config.isActive() : false;
      element.classList.toggle('active', Boolean(active));
      element.setAttribute('aria-pressed', String(Boolean(active)));

      const enabled = !feedbackTransitionLocked && (config.requiresFocus ? isEditorFocused : true);
      element.disabled = !enabled;
      element.classList.toggle('disabled', !enabled);
      element.setAttribute('aria-disabled', String(!enabled));

      // Update title to explain why disabled
      if (feedbackTransitionLocked) {
        element.title = l10n.t(
          '{0} (Feedback transition in progress)',
          config.title || config.label
        );
      } else if (!enabled && config.requiresFocus) {
        element.title = l10n.t('{0} (Click in document to edit)', config.title || config.label);
      } else {
        element.title = config.title || config.label;
      }
    });

    // Language choices expose their selected grammar to both sighted and screen-reader users.
    dropdownItems.forEach(({ config, element }) => {
      const enabled = !feedbackTransitionLocked && (config.isEnabled ? config.isEnabled() : true);
      element.disabled = !enabled;
      element.classList.toggle('disabled', !enabled);
      element.setAttribute('aria-disabled', String(!enabled));
      if (config.isActive) {
        const active = config.isActive();
        element.classList.toggle('active', active);
        element.setAttribute('aria-pressed', String(active));
      }
    });
  };

  buttons.forEach(btn => {
    if (btn.type === 'separator') {
      const separator = document.createElement('div');
      separator.className = 'toolbar-separator';
      toolbar.appendChild(separator);
      return;
    }

    if (btn.type === 'dropdown') {
      const container = document.createElement('div');
      container.className = 'toolbar-dropdown';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'toolbar-button' + (btn.className ? ` ${btn.className}` : '');
      button.title = btn.title || btn.label;
      button.setAttribute('aria-label', btn.title || btn.label);
      button.setAttribute('aria-haspopup', 'true');
      button.setAttribute('aria-expanded', 'false');

      const icon = createIconElement(btn.icon, 'toolbar-icon');

      const menu = document.createElement('div');
      menu.className = 'toolbar-dropdown-menu';

      btn.items.forEach(item => {
        const menuItem = document.createElement('button');
        menuItem.type = 'button';
        menuItem.className = 'toolbar-dropdown-item';
        menuItem.title = item.label;
        menuItem.setAttribute('aria-label', item.label);

        const text = document.createElement('span');
        text.textContent = item.label;

        if (item.icon) {
          const menuIcon = createIconElement(item.icon, 'toolbar-dropdown-icon');
          menuItem.append(menuIcon, text);
        } else {
          menuItem.append(text);
        }

        menuItem.onclick = e => {
          e.preventDefault();
          e.stopPropagation();

          // Don't execute action if disabled
          if (menuItem.disabled) {
            return;
          }

          item.action();
          menu.style.display = 'none';
          button.setAttribute('aria-expanded', 'false');
          refreshActiveStates();
        };

        // Store reference to dropdown item for state updates
        dropdownItems.push({ config: item, element: menuItem });

        menu.appendChild(menuItem);
      });

      button.onclick = e => {
        e.preventDefault();
        e.stopPropagation();

        // Don't open dropdown if button is disabled
        if (button.disabled) {
          return;
        }

        const isVisible = menu.style.display === 'block';
        closeAllDropdowns();

        if (!isVisible) {
          // Refresh enabled states before showing menu
          refreshActiveStates();
        }

        menu.style.display = isVisible ? 'none' : 'block';
        button.setAttribute('aria-expanded', isVisible ? 'false' : 'true');
      };

      button.append(icon);
      container.append(button, menu);

      // Store dropdown button for state updates
      dropdownButtons.push({ config: btn, element: button });

      toolbar.appendChild(container);
      return;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toolbar-button' + (btn.className ? ` ${btn.className}` : '');
    button.title = btn.title || btn.label;
    button.setAttribute('aria-label', btn.title || btn.label);

    const icon = createIconElement(btn.icon, 'toolbar-icon');

    button.append(icon);
    if (btn.visibleText) {
      const text = document.createElement('span');
      text.className = 'toolbar-button-label';
      text.textContent = btn.visibleText;
      button.append(text);
    }
    if (btn.feedbackData === 'start') {
      button.setAttribute('data-feedback-start', '');
    }

    if (btn.preserveEditorFocus) {
      // Suppress the default mousedown blur so the editor stays focused while
      // the click handler reads its state.
      button.addEventListener('mousedown', e => {
        e.preventDefault();
      });
    }

    button.onclick = e => {
      e.preventDefault();

      btn.action();
      refreshActiveStates();
    };

    actionButtons.push({ config: btn, element: button });
    toolbar.appendChild(button);
  });

  const normalToolbarNodes = Array.from(toolbar.childNodes);
  const createFeedbackAction = (options: {
    label: string;
    visibleLabel?: string;
    eventName: string;
    icon: ToolbarIcon;
    dataName: 'finish' | 'capture' | 'comments' | 'more' | 'discard';
    disabled?: boolean;
    pressed?: boolean;
    expanded?: boolean;
    controls?: string;
    active?: boolean;
    busy?: boolean;
    commentsState?: FeedbackCommentsState;
  }): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `toolbar-button feedback-toolbar-button feedback-${options.dataName}-button`;
    button.classList.toggle('active', Boolean(options.active));
    button.setAttribute('data-feedback-action', '');
    button.setAttribute('data-feedback-control', options.dataName);
    button.setAttribute(`data-feedback-${options.dataName}`, '');
    button.setAttribute('aria-label', options.label);
    button.title = options.label;
    button.disabled = Boolean(options.disabled);
    button.setAttribute('aria-disabled', String(Boolean(options.disabled)));
    if (options.busy !== undefined) {
      button.setAttribute('aria-busy', String(options.busy));
    }
    if (options.dataName === 'more') {
      button.setAttribute('aria-haspopup', 'menu');
      button.setAttribute('aria-expanded', 'false');
    }
    if (options.pressed !== undefined) {
      button.setAttribute('aria-pressed', String(options.pressed));
    }
    if (options.expanded !== undefined) {
      button.setAttribute('aria-expanded', String(options.expanded));
    }
    if (options.controls) {
      button.setAttribute('aria-controls', options.controls);
    }
    if (options.commentsState) {
      button.setAttribute('data-feedback-comments-state', options.commentsState);
    }

    const icon = createIconElement(options.icon, 'toolbar-icon');
    const label = document.createElement('span');
    label.className = 'toolbar-button-label';
    label.textContent = options.visibleLabel ?? options.label;
    button.append(icon, label);
    button.addEventListener('click', () => {
      if (!button.disabled) {
        window.dispatchEvent(new CustomEvent(options.eventName));
      }
    });
    return button;
  };

  let feedbackControlsMounted = false;
  feedbackToolbarRenderFunction = state => {
    if (!state.active) {
      if (feedbackControlsMounted) {
        toolbar.replaceChildren(...normalToolbarNodes);
        feedbackControlsMounted = false;
      }
      toolbar.classList.remove('feedback-toolbar-active');
      fitFeedbackToolbarLabels(toolbar);
      const starting = Boolean(state.starting);
      toolbar.setAttribute('aria-busy', String(starting));
      refreshActiveStates();
      const start = toolbar.querySelector<HTMLButtonElement>('[data-feedback-start]');
      if (start) {
        start.disabled = starting;
        start.setAttribute('aria-disabled', String(starting));
        start.setAttribute('aria-busy', String(starting));
      }
      return;
    }

    const invalidated = Boolean(state.invalidated);
    const closing = Boolean(state.closing);
    const captureState = state.captureState ?? 'idle';
    const captureArmed = captureState === 'armed';
    const captureRasterizing = captureState === 'rasterizing';
    const toolbarBusy = closing || captureRasterizing;
    toolbar.setAttribute('aria-busy', String(toolbarBusy));
    const count = Math.max(0, state.count ?? 0);
    const commentsState =
      state.commentsState ?? (state.commentsVisible === false ? 'hidden' : 'collapsed');
    const commentsVisible = commentsState !== 'hidden';
    const commentsExpanded = commentsState === 'expanded';
    const commentsLocked = commentsExpanded && Boolean(state.commentsLocked);
    const commentsLabel = l10n.t('Comments · {0}', count);
    const commentsDescription = commentsLocked
      ? l10n.t('Comments remain open while adding feedback, {0} saved', count)
      : commentsState === 'hidden'
        ? l10n.t('Show comments, {0} saved', count)
        : commentsExpanded
          ? l10n.t('Hide expanded comments, {0} saved', count)
          : l10n.t('Hide comments rail, {0} saved', count);
    const commentsIcon: ToolbarIcon =
      commentsState === 'hidden'
        ? { name: 'layout-sidebar-right-off', fallback: '◌' }
        : { name: 'comment-discussion-sparkle', fallback: commentsExpanded ? '●' : '○' };
    const focusedControl =
      document.activeElement instanceof HTMLButtonElement &&
      toolbar.contains(document.activeElement)
        ? document.activeElement.getAttribute('data-feedback-control')
        : null;
    const startHadFocus =
      document.activeElement instanceof HTMLButtonElement &&
      toolbar.contains(document.activeElement) &&
      document.activeElement.hasAttribute('data-feedback-start');
    const controls = [
      createFeedbackAction({
        label: l10n.t('Finish & copy'),
        eventName: 'feedbackFinishRequested',
        icon: { name: 'check', fallback: '✓' },
        dataName: 'finish',
        // An unfinished comment is redirectable: the controller reveals it and
        // explains how to finish it. Native disabling would swallow that click.
        disabled: invalidated || closing || captureState !== 'idle',
      }),
      createFeedbackAction({
        label: captureArmed
          ? l10n.t('Cancel area capture')
          : captureRasterizing
            ? l10n.t('Preparing capture…')
            : l10n.t('Capture area'),
        visibleLabel: captureArmed
          ? l10n.t('Cancel capture')
          : captureRasterizing
            ? l10n.t('Preparing capture…')
            : l10n.t('Capture area'),
        eventName: captureArmed ? 'feedbackCaptureCancelRequested' : 'feedbackCaptureRequested',
        icon: captureArmed
          ? { name: 'close', fallback: '×' }
          : { name: 'screen-full', fallback: '▣' },
        dataName: 'capture',
        disabled: invalidated || closing || captureRasterizing,
        pressed: captureArmed,
        active: captureArmed,
        busy: captureRasterizing,
      }),
      createFeedbackAction({
        label: commentsDescription,
        visibleLabel: commentsLabel,
        eventName: 'feedbackCommentsToggleRequested',
        icon: commentsIcon,
        dataName: 'comments',
        pressed: commentsVisible,
        expanded: commentsExpanded,
        controls: FEEDBACK_COMMENTS_RAIL_ID,
        active: commentsExpanded,
        commentsState,
        disabled: closing || captureState !== 'idle',
      }),
      createFeedbackAction({
        label: l10n.t('More feedback actions'),
        eventName: 'feedbackMoreRequested',
        icon: { name: 'ellipsis', fallback: '…' },
        dataName: 'more',
        disabled: closing || captureState !== 'idle',
      }),
      createFeedbackAction({
        label: l10n.t('Discard Feedback draft (moves it to Trash)'),
        visibleLabel: l10n.t('Discard draft…'),
        eventName: 'feedbackDiscardRequested',
        icon: { name: 'trash', fallback: '×' },
        dataName: 'discard',
        disabled: closing || captureState !== 'idle',
      }),
    ];

    const feedbackGroup = document.createElement('div');
    feedbackGroup.className = 'feedback-toolbar-group';
    feedbackGroup.setAttribute('data-feedback-toolbar-group', '');
    feedbackGroup.setAttribute('role', 'group');
    feedbackGroup.setAttribute('aria-label', l10n.t('Feedback session actions'));
    feedbackGroup.setAttribute('aria-busy', String(toolbarBusy));
    const moreMenuHost = document.createElement('div');
    moreMenuHost.className = 'feedback-more-menu-host';
    moreMenuHost.setAttribute('data-feedback-menu-host', '');
    moreMenuHost.append(controls[3]);

    const discardDivider = document.createElement('div');
    discardDivider.className = 'feedback-toolbar-divider';
    discardDivider.setAttribute('data-feedback-toolbar-divider', '');
    discardDivider.setAttribute('role', 'separator');
    discardDivider.setAttribute('aria-orientation', 'vertical');

    feedbackGroup.append(...controls.slice(0, 3), moreMenuHost, discardDivider, controls[4]);
    toolbar.replaceChildren(feedbackGroup);
    toolbar.classList.add('feedback-toolbar-active');
    fitFeedbackToolbarLabels(toolbar);
    feedbackControlsMounted = true;
    if (focusedControl) {
      toolbar
        .querySelector<HTMLButtonElement>(`[data-feedback-control="${focusedControl}"]`)
        ?.focus({ preventScroll: true });
    } else if (startHadFocus) {
      toolbar.querySelector<HTMLButtonElement>('[data-feedback-finish]')?.focus({
        preventScroll: true,
      });
    }
  };

  feedbackToolbarRenderFunction(feedbackToolbarState);

  // The room for the Feedback labels changes with the editor width (split
  // editors, side panels), not only when the toolbar is rendered.
  const feedbackLabelFit =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => fitFeedbackToolbarLabels(toolbar));
  feedbackLabelFit?.observe(toolbar);

  toolbarRefreshFunction = refreshActiveStates;

  // Button active states depend on the document as well as the selection.
  // 'selectionUpdate' alone misses document-only changes: pressing Backspace to
  // remove a code block leaves the cursor where it was, so no selection update
  // fires and the Code button stayed lit until the next keystroke. Listen to
  // 'transaction' too, skipping metadata-only transactions (decorations, plugin
  // state) and de-duplicating so one transaction refreshes the toolbar once.
  let lastRefreshedTransaction: unknown = null;

  const refreshForEditorEvent = (props?: { transaction?: Transaction }) => {
    const transaction = props?.transaction;

    if (transaction) {
      if (transaction === lastRefreshedTransaction) {
        return;
      }
      if (!transaction.docChanged && !transaction.selectionSet) {
        return;
      }
      lastRefreshedTransaction = transaction;
    }

    refreshActiveStates();
  };

  editor.on('transaction', refreshForEditorEvent);
  editor.on('selectionUpdate', refreshForEditorEvent);

  // Listen for editor focus changes
  const handleEditorFocusChange = (e: Event) => {
    const customEvent = e as CustomEvent<{ focused: boolean }>;
    isEditorFocused = customEvent.detail.focused;
    refreshActiveStates();
  };

  // Ensure we don't accumulate multiple listeners if toolbar is recreated
  if (focusChangeListener) {
    window.removeEventListener('editorFocusChange', focusChangeListener);
  }
  focusChangeListener = handleEditorFocusChange;
  window.addEventListener('editorFocusChange', handleEditorFocusChange);

  // Clean up listeners when editor is destroyed
  editor.on('destroy', () => {
    if (focusChangeListener) {
      window.removeEventListener('editorFocusChange', focusChangeListener);
      focusChangeListener = null;
    }

    if (typeof editor.off === 'function') {
      editor.off('transaction', refreshForEditorEvent);
      editor.off('selectionUpdate', refreshForEditorEvent);
    }
    if (feedbackToolbarRenderFunction) {
      feedbackToolbarRenderFunction = null;
    }
    feedbackLabelFit?.disconnect();
  });

  refreshActiveStates();

  document.addEventListener('click', () => {
    closeAllDropdowns();
  });

  return toolbar;
}

/**
 * Position bubble menu near selection
 */
export function positionBubbleMenu(menu: HTMLElement) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    menu.style.display = 'none';
    return;
  }

  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();

  if (rect.width === 0 && rect.height === 0) {
    menu.style.display = 'none';
    return;
  }

  menu.style.display = 'flex';
  menu.style.position = 'fixed'; // Use fixed instead of absolute
  menu.style.left = `${rect.left + rect.width / 2}px`;
  menu.style.top = `${rect.top - 45}px`; // Position above selection
  menu.style.transform = 'translateX(-50%)'; // Center horizontally
}

/**
 * Put the caret in the table cell that was right-clicked.
 *
 * The table menu acts on the current selection, so the selection has to be in the
 * clicked cell before the menu opens. A text selection already inside that cell is
 * left alone.
 *
 * @returns true when `target` is inside a cell of this editor's table
 */
export function selectTableCellAtTarget(editor: Editor, target: HTMLElement): boolean {
  const cell = target.closest('td, th');
  if (!cell || !editor.view.dom.contains(cell)) return false;

  const { state, view } = editor;
  const $inCell = state.doc.resolve(view.posAtDOM(cell, 0));
  const cellStart = $inCell.before();
  const cellEnd = $inCell.after();
  // A multi-cell selection is a set of ranges, so test every range; from/to alone
  // describes only one of them.
  const selectionTouchesCell = state.selection.ranges.some(
    range => range.$from.pos < cellEnd && range.$to.pos > cellStart
  );
  if (!selectionTouchesCell) {
    view.dispatch(state.tr.setSelection(Selection.near($inCell)));
  }
  return editor.isActive('table');
}

const ASK_AI_LABELS: Record<AskAiTarget, string> = {
  claude: 'Claude',
  copilot: 'Copilot',
  codex: 'Codex',
  antigravity: 'Antigravity',
};

/**
 * Create table context menu for row/column operations.
 *
 * @param editor - TipTap editor instance
 * @returns HTMLElement containing the context menu
 */
export function createTableMenu(editor: Editor): HTMLElement {
  const menu = document.createElement('div');
  menu.className = 'table-menu';
  menu.style.display = 'none';

  const items: Array<
    | { separator: true }
    | {
        label: string;
        action: () => void;
        askAi?: AskAiTarget;
      }
  > = [
    ...ASK_AI_TARGETS.map(target => ({
      label: l10n.t('Ask {0}', ASK_AI_LABELS[target]),
      action: () => window.dispatchEvent(new CustomEvent('askAi', { detail: { target } })),
      askAi: target,
    })),
    {
      label: l10n.t('Add Row Before'),
      action: () => editor.chain().focus().addRowBefore().run(),
    },
    {
      label: l10n.t('Add Row After'),
      action: () => editor.chain().focus().addRowAfter().run(),
    },
    {
      label: l10n.t('Delete Row'),
      action: () => editor.chain().focus().deleteRow().run(),
    },
    { separator: true },
    {
      label: l10n.t('Add Column Before'),
      action: () => editor.chain().focus().addColumnBefore().run(),
    },
    {
      label: l10n.t('Add Column After'),
      action: () => editor.chain().focus().addColumnAfter().run(),
    },
    {
      label: l10n.t('Delete Column'),
      action: () => editor.chain().focus().deleteColumn().run(),
    },
    { separator: true },
    {
      label: l10n.t('Delete Table'),
      action: () => editor.chain().focus().deleteTable().run(),
    },
  ];

  items.forEach(item => {
    if ('separator' in item) {
      const separator = document.createElement('div');
      separator.className = 'table-menu-separator';
      menu.appendChild(separator);
    } else {
      const menuItem = document.createElement('div');
      menuItem.className = 'table-menu-item';
      if (item.askAi) {
        // Shown when the menu opens with text selected, see updateAskAiTableItems.
        menuItem.dataset.askAi = item.askAi;
        menuItem.style.display = 'none';
      }
      menuItem.textContent = item.label;
      menuItem.title = item.label;
      menuItem.setAttribute('aria-label', item.label);
      menuItem.onclick = () => {
        item.action();
        menu.style.display = 'none';
      };
      menu.appendChild(menuItem);
    }
  });

  document.body.appendChild(menu);
  return menu;
}
