/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

// Import CSS files (esbuild will bundle these)
import './editor.css';
import './codicon.css';
import 'katex/dist/katex.min.css';

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { ListKit } from '@tiptap/extension-list';
import { MarkdownCode, MarkdownLink } from './extensions/markdownCompatibilityMarks';
import { PreservedMarkdownLiteral } from './extensions/preservedMarkdownLiteral';
import { CustomImage } from './extensions/customImage';
import { Mermaid } from './extensions/mermaid';
import { InlineMath } from './extensions/inlineMath';
import { MathBlock } from './extensions/mathBlock';
import { MathSlashCommand } from './extensions/mathSlashCommand';
import { IndentedImageCodeBlock } from './extensions/indentedImageCodeBlock';
import { CodeBlockWithCopy } from './extensions/codeBlockWithCopy';
import { frontmatterKey, isFrontmatterStyle, type FrontmatterStyle } from './frontmatter/plugin';
import { createFrontmatterReader } from './frontmatter/reader';
import { SpaceFriendlyImagePaths } from './extensions/spaceFriendlyImagePaths';
import { TabIndentation } from './extensions/tabIndentation';
import { GitHubAlerts } from './extensions/githubAlerts';
import { ImageEnterSpacing } from './extensions/imageEnterSpacing';
import { MarkdownParagraph } from './extensions/markdownParagraph';
import { HtmlComment, HtmlCommentInline } from './extensions/htmlComment';
import { HtmlKbd, HtmlSub, HtmlSup } from './extensions/inlineHtmlMarks';
import { BlankLinePreservation } from './extensions/blankLinePreservation';
import { OrderedListMarkdownFix } from './extensions/orderedListMarkdownFix';
import { MarkdownTaskList } from './extensions/markdownTaskList';
import { MarkdownListItem } from './extensions/markdownListItem';
import { HtmlPreservingTable } from './extensions/htmlPreservingTable';
import { TableCellEnterHardBreak } from './extensions/tableCellEnterHardBreak';
import { DraggableBlocks } from './extensions/draggableBlocks';
import { DocumentAuditExtension } from './features/auditDocument';
import {
  createFormattingToolbar,
  createTableMenu,
  selectTableCellAtTarget,
  getFeedbackToolbarMenuHost,
  setToolbarCopilotVisible,
  updateToolbarStates,
} from './BubbleMenuView';
import {
  getEditorMarkdownForSync,
  setMarkdownContentPreservingSource,
} from './utils/markdownSerialization';
import type { BlankLineMode } from '../shared/blankLinePolicy';
import { installBlankLineLexerNormalizer } from './utils/markedLexerNormalizer';
import {
  setupImageDragDrop,
  hasPendingImageSaves,
  waitForPendingImageSaves,
  getPendingImageCount,
} from './features/imageDragDrop';
import { hideOutOfSyncBanner, showOutOfSyncBanner } from './features/outOfSyncBanner';
import { createSourceLossGuard, type SourceLossGuard } from './features/sourceLossGuard';
import { hideTocOverlay, isTocVisible, toggleTocOverlay } from './features/tocOverlay';
import { hideSearchOverlay, isSearchVisible, showSearchOverlay } from './features/searchOverlay';
import { showLinkDialog } from './features/linkDialog';
import { processPasteContent, parseFencedCode } from './utils/pasteHandler';
import { insertPlainText, readsAsMarkdown } from './utils/plainTextPaste';
import { copySelectionAsMarkdown } from './utils/copyMarkdown';
import { isUndoRedoShortcut } from './utils/undoRedoShortcut';
import { shouldAutoLink } from './utils/linkValidation';
import { buildOutlineFromEditor, findHeadingPos } from './utils/outline';
import { scrollToHeading } from './utils/scrollToHeading';
import { collectExportContent, getDocumentTitle } from './utils/exportContent';
import { shouldOpenLinkFromClick } from './utils/linkClick';
import { describeUncaughtError } from './utils/describeUncaughtError';
import * as l10n from './l10n';
import { escapeHtmlText } from '../shared/l10n';
import { applyLocalizedCssText } from './utils/localizedCssText';
import { applyTypographySettings } from './utils/typographyStyles';
import {
  createFeedbackNodeViewInteractionGuards,
  createFeedbackReviewController,
  enumerateCanonicalFeedbackBlocks,
  type FeedbackReviewController,
} from './features/feedbackReview';
import { describeAiReferenceSelection } from './features/aiReferenceSelection';
import { buildAskAiRequest, updateAskAiMenu, updateAskAiTableItems } from './features/askAi';
import { isAskAiTarget } from '../shared/askAiProtocol';
import {
  createFeedbackPeerLockController,
  type FeedbackPeerLockController,
} from './features/feedbackPeerLock';
import {
  parseFeedbackHostMessage,
  type FeedbackHostMessage,
  type FeedbackWebviewMessage,
} from '../shared/feedbackProtocol';
import {
  captureSelectedFeedbackBlocks,
  startFeedbackAreaCapture,
} from './features/feedbackCaptureWorkflow';
import { createModernScreenshotRasterizer } from './features/feedbackDomCapture';
import { DocumentSyncController } from './documentSyncController';
import { MAX_RICH_VIEW_POSITION, RichViewStateController } from './utils/richViewState';
import {
  DOCUMENT_SYNC_PROTOCOL_VERSION,
  parseDocumentEditAck,
  parseDocumentFlushBarrier,
} from '../shared/documentSyncProtocol';
import {
  FEEDBACK_DELIVERY_PROTOCOL_VERSION,
  parseFeedbackDeliveryStatusQuery,
  parseFeedbackStartedDelivery,
  type FeedbackDeliveryApplicationStatus,
  type FeedbackDeliveryStatusQuery,
  type FeedbackStartedDelivery,
} from '../shared/feedbackDeliveryProtocol';
import { FEEDBACK_SNAPSHOT_PROTOCOL_VERSION } from '../shared/feedbackSnapshotProtocol';
import { handleFeedbackSnapshotMessage } from './features/feedbackSnapshotClient';
import { createFeedbackPeerReleaseClient } from './features/feedbackPeerReleaseClient';
import { createFeedbackPeerLockClient } from './features/feedbackPeerLockClient';
import { createFeedbackSessionTransferClient } from './features/feedbackSessionTransferClient';

import {
  handleImageResized,
  handleLocalImageCopied,
  showImageResizeModal,
} from './features/imageResizeModal';
import {
  clearImageMetadataCache,
  updateImageMetadataDimensions,
  getCachedImageMetadata,
  refreshImageMetadata,
} from './features/imageMetadata';
// Import rename dialog to register global function
import './features/imageRenameDialog';

// VS Code API type definitions
type VsCodeApi = {
  postMessage: (message: unknown) => void;
  getState: () => unknown;
  setState: (state: unknown) => void;
};

type GenerationBoundVsCodeApi = VsCodeApi & {
  readonly viewGeneration: string;
};

declare const acquireVsCodeApi: () => VsCodeApi;

// Message type for communication between extension and webview
interface WebviewMessage {
  type: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

// Extended window interface for MD4H globals
declare global {
  interface Window {
    vscode?: GenerationBoundVsCodeApi;
    resolveImagePath?: (relativePath: string) => Promise<string>;
    getImageReferences?: (imagePath: string) => Promise<unknown>;
    checkImageRename?: (oldPath: string, newName: string) => Promise<unknown>;
    setupImageResize?: (
      img: HTMLImageElement,
      editorInstance?: Editor,
      vscodeApi?: VsCodeApi
    ) => void;
    skipResizeWarning?: boolean;
    imagePath?: string;
    imagePathBase?: string;
    _imageCacheBust?: Map<string, number>;
    _workspaceCheckCallbacks?: Map<string, (result: unknown) => void>;
  }
}

const vscode = acquireVsCodeApi();

let editor: Editor | null = null;
let feedbackReviewController: FeedbackReviewController | null = null;
let sourceLossGuard: SourceLossGuard | null = null;
let feedbackPeerLockController: FeedbackPeerLockController | null = null;
let pendingFeedbackPeerLock: { lockId: string; message: string } | null = null;
let feedbackControllerReadyRequestId: string | null = null;
const feedbackRasterizer = createModernScreenshotRasterizer();
let closeFeedbackMoreMenu: ((restoreFocus: boolean) => void) | null = null;
let isUpdating = false; // Prevent feedback loops
let formattingToolbar: HTMLElement;
let tableMenu: HTMLElement;
let documentSyncController: DocumentSyncController | null = null;
let lastUserEditTime = 0; // Track when user last edited
let pendingInitialFrontmatter = false;
let pendingInitialContent: string | null = null; // Content from host before editor is ready
let hasSentReadySignal = false;
let isDomReady = document.readyState !== 'loading';
let outlineUpdateTimeout: number | null = null;
let allowNextHostSyncDespiteRecentEdit = false;
let allowNextHostSyncDespiteEchoHash = false;
let hostReconciliationPending = false;
// The host rejected an edit as stale (its version moved past the edit's base).
// The rejected content is still in this renderer and is rebased by the replay.
let localEditRejected = false;
// The host rejected an edit without a version change (read-only file, unknown
// image marker). A resend would fail the same way, so the replay is applied
// even over typing made after the rejection.
let localEditHardRejected = false;
let lastSentEditBaseVersion = 0;
// A host content update was not applied (recent typing or apply failure), so
// the host's current content may differ from this renderer's base.
let hostContentDeferred = false;
// Consecutive forced-replay requests without an accepted edit or applied replay.
let hostReconciliationAttempts = 0;
let hostReconciliationRetryTimer: number | null = null;
let hostReconciliationFailed = false;
// Math (KaTeX) feature flag. Captured from the first 'update'/'settingsUpdate'
// message so the editor knows whether to register math extensions on init.
// Toggling at runtime requires a reload — we surface a one-time notice.
let enableMath = true;
let mathFeatureRegistered = false;

// Hash-based sync deduplication (replaces unreliable ignoreNextUpdate boolean)
let lastSentContentHash: string | null = null;
let lastSentTimestamp = 0;

function createViewGeneration(): string {
  const randomId = globalThis.crypto?.randomUUID?.();
  if (randomId) return `view-${randomId}`;
  return `view-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

const viewGeneration = createViewGeneration();
// Toolbar image insertion uses the same generation-bound protocol as paste and
// drag/drop. Exposing the raw API here would omit this identity and make the
// host reject every picker save as stale or malformed.
window.vscode = {
  postMessage: message => vscode.postMessage(message),
  getState: () => vscode.getState(),
  setState: state => vscode.setState(state),
  viewGeneration,
};
let localDocumentRevision = 0;
let acceptedDocumentVersion = 0;
let nextDocumentEditSequence = 1;
let feedbackRecoveryPrecedesInitialization = false;
const retiredFeedbackPeerLockIds = new Set<string>();
const MAX_RETIRED_FEEDBACK_PEER_LOCKS = 128;
const retireFeedbackPeerLock = (lockId: string): void => {
  retiredFeedbackPeerLockIds.delete(lockId);
  retiredFeedbackPeerLockIds.add(lockId);
  while (retiredFeedbackPeerLockIds.size > MAX_RETIRED_FEEDBACK_PEER_LOCKS) {
    const oldest = retiredFeedbackPeerLockIds.values().next().value as string | undefined;
    if (oldest === undefined) break;
    retiredFeedbackPeerLockIds.delete(oldest);
  }
};
const feedbackPeerReleaseClient = createFeedbackPeerReleaseClient({
  viewGeneration,
  getPeerLockId: () => feedbackPeerLockController?.getLockId() ?? null,
  hasReviewReleaseLock: lockId => feedbackReviewController?.hasPeerReleaseLock(lockId) === true,
  applyPeerContent: (content, documentVersion) =>
    applyFeedbackPeerAuthoritativeContent(content, documentVersion),
  applyReviewRelease: (lockId, content, documentVersion) =>
    feedbackReviewController?.applyPeerRelease(lockId, () =>
      applyFeedbackPeerAuthoritativeContent(content, documentVersion)
    ) === true,
  completeReviewRelease: lockId => {
    const completed =
      feedbackReviewController?.completeClose(lockId) === true ||
      feedbackReviewController?.completeTransition(lockId) === true ||
      feedbackReviewController?.completeSessionRelease(lockId) === true;
    if (completed) retireFeedbackPeerLock(lockId);
    return completed;
  },
  unlockPeer: lockId => {
    retireFeedbackPeerLock(lockId);
    if (pendingFeedbackPeerLock?.lockId === lockId) pendingFeedbackPeerLock = null;
    feedbackPeerLockController?.unlock(lockId);
  },
  postMessage: message => vscode.postMessage(message),
});
const feedbackPeerLockClient = createFeedbackPeerLockClient({
  viewGeneration,
  hasReviewSession: () => Boolean(feedbackReviewController?.getSession()),
  isRetiredLock: lockId => retiredFeedbackPeerLockIds.has(lockId),
  getLockId: () => feedbackPeerLockController?.getLockId() ?? null,
  lock: (lockId, message) => {
    pendingFeedbackPeerLock = { lockId, message };
    feedbackPeerLockController?.lock(lockId, message);
  },
  postMessage: message => vscode.postMessage(message),
});
const feedbackSessionTransferClient = createFeedbackSessionTransferClient({
  viewGeneration,
  getSessionId: () => feedbackReviewController?.getSession()?.sessionId ?? null,
  getPeerLockId: () => feedbackPeerLockController?.getLockId() ?? null,
  prepareIncoming: message => feedbackReviewController?.prepareSessionTransfer(message) === true,
  prepareOutgoing: message => feedbackReviewController?.prepareSessionTransfer(message) === true,
  prepareSameOwner: message => feedbackReviewController?.prepareSessionTransfer(message) === true,
  commitIncoming: message => feedbackReviewController?.commitSessionTransfer(message) === true,
  commitOutgoing: message => {
    const committed = feedbackReviewController?.commitSessionTransfer(message) === true;
    if (committed) retireFeedbackPeerLock(message.oldSessionId);
    return committed;
  },
  commitSameOwner: message => feedbackReviewController?.commitSessionTransfer(message) === true,
  abortIncoming: message => feedbackReviewController?.abortSessionTransfer(message) === true,
  abortOutgoing: message => feedbackReviewController?.abortSessionTransfer(message) === true,
  abortSameOwner: message => feedbackReviewController?.abortSessionTransfer(message) === true,
  lockPeer: (lockId, message) => {
    pendingFeedbackPeerLock = { lockId, message };
    feedbackPeerLockController?.lock(lockId, message);
  },
  unlockPeer: lockId => {
    retireFeedbackPeerLock(lockId);
    if (pendingFeedbackPeerLock?.lockId === lockId) pendingFeedbackPeerLock = null;
    feedbackPeerLockController?.unlock(lockId);
  },
  postMessage: message => vscode.postMessage(message),
});

/** Announce Feedback readiness only after both lifecycle guards exist. */
function signalFeedbackControllerReady(): void {
  if (
    feedbackControllerReadyRequestId !== null ||
    !feedbackReviewController ||
    !feedbackPeerLockController
  ) {
    return;
  }
  feedbackControllerReadyRequestId = `feedback-controller-${viewGeneration}`;
  vscode.postMessage({
    type: 'feedback.controller.ready',
    requestId: feedbackControllerReadyRequestId,
    viewGeneration,
  });
}

// Performance and Sync constants (m3)
const DEBOUNCE_SYNC_MS = 500;
const SYNC_ECHO_TIMEOUT_MS = 2000;
const RECENT_EDIT_THRESHOLD_MS = 2000;
const OUTLINE_UPDATE_DEBOUNCE_MS = 250;
const INITIAL_CONTENT_RECOVERY_MS = 100;
// One immediate forced-replay request plus three retries at 250, 500 and
// 1000 ms. A replay that keeps failing (for example a parser exception) must
// not ping-pong with the host forever.
const MAX_HOST_RECONCILIATION_ATTEMPTS = 4;
const HOST_RECONCILIATION_RETRY_BASE_MS = 250;
// Matches the host's flush acknowledgement timeout (FEEDBACK_FLUSH_ACK_TIMEOUT_MS).
// After it the host has abandoned the barrier, so the renderer must not resume it.
const FLUSH_IMAGE_WAIT_TIMEOUT_MS = 2000;

function requestWebviewFrame(callback: () => void): number {
  if (typeof window.requestAnimationFrame === 'function') {
    return window.requestAnimationFrame(callback);
  }
  return window.setTimeout(callback, 16);
}

function cancelWebviewFrame(frameId: number): void {
  if (typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(frameId);
    return;
  }
  window.clearTimeout(frameId);
}

function getDocumentScrollSurface(): Element {
  return document.scrollingElement ?? document.documentElement;
}

const richViewStateController = new RichViewStateController({
  initialState: vscode.getState(),
  readCurrentState: () => {
    if (!editor) return null;
    const { from, to } = editor.state.selection;
    return {
      documentVersion: acceptedDocumentVersion,
      selection: { from, to },
      scrollTop: getDocumentScrollSurface().scrollTop,
    };
  },
  writeState: state => vscode.setState(state),
  requestFrame: requestWebviewFrame,
  cancelFrame: cancelWebviewFrame,
  onError: error => console.warn('[MD4H] Could not persist or restore rich-view state:', error),
});

function restoreRichViewState(editorInstance: Editor): void {
  if (feedbackRecoveryPrecedesInitialization) return;
  richViewStateController.restore({
    documentVersion: acceptedDocumentVersion,
    maximumPosition: Math.min(editorInstance.state.doc.content.size, MAX_RICH_VIEW_POSITION),
    applySelection: selection => editorInstance.commands.setTextSelection(selection),
    applyScroll: scrollTop => {
      getDocumentScrollSurface().scrollTop = scrollTop;
    },
  });
}

function flushRichViewBeforeTeardown(): void {
  try {
    // The source TextDocument remains authoritative. Push the last debounced
    // edit across the message boundary before VS Code discards this DOM.
    if (documentSyncController?.hasPendingSync()) {
      const result = documentSyncController.flushForTeardown();
      if (result.status === 'blocked') {
        console.error('[MD4H] Flush blocked before webview teardown: newest edit may be lost');
      }
    }
  } catch (error) {
    console.error('[MD4H] Could not flush pending Markdown before webview teardown:', error);
  }
  richViewStateController.flushPersist();
}

window.addEventListener(
  'scroll',
  () => {
    richViewStateController.cancelPendingRestore();
    richViewStateController.schedulePersist();
  },
  { passive: true }
);
window.addEventListener('pagehide', () => {
  flushRichViewBeforeTeardown();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushRichViewBeforeTeardown();
});

/**
 * Simple hash function (djb2 algorithm) for content deduplication
 */
function hashString(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) + hash + str.charCodeAt(i);
  }
  return hash.toString(36);
}
const signalReady = () => {
  if (hasSentReadySignal) return;
  vscode.postMessage({
    type: 'ready',
    protocolVersion: DOCUMENT_SYNC_PROTOCOL_VERSION,
    feedbackDeliveryProtocolVersion: FEEDBACK_DELIVERY_PROTOCOL_VERSION,
    feedbackSnapshotProtocolVersion: FEEDBACK_SNAPSHOT_PROTOCOL_VERSION,
    viewGeneration,
  });
  hasSentReadySignal = true;
  window.setTimeout(() => {
    if (!editor && pendingInitialContent === null) {
      // A recreated hidden webview reuses its panel object. If the host's
      // per-panel delivery cache suppresses the ordinary ready update, request
      // an explicit authoritative replay instead of initializing empty TipTap.
      vscode.postMessage({
        type: 'document.sync.request',
        protocolVersion: DOCUMENT_SYNC_PROTOCOL_VERSION,
        viewGeneration,
      });
    }
  }, INITIAL_CONTENT_RECOVERY_MS);
};

/**
 * Track content we're about to send to prevent echo updates
 */
const trackSentContent = (content: string) => {
  lastSentContentHash = hashString(content);
  lastSentTimestamp = Date.now();
};

/**
 * Request one forced host replay after renderer-side work is fully settled.
 * The first request is immediate. Consecutive retries back off, and after
 * MAX_HOST_RECONCILIATION_ATTEMPTS the host is told this view is out of sync
 * so it can offer a reload instead of replaying forever. The view also shows a
 * persistent banner with the same reload action until sync recovers.
 */
function requestHostReconciliation(forceNow = false): void {
  hostReconciliationPending = true;
  if (!forceNow && documentSyncController?.hasPendingSync()) return;
  if (hostReconciliationRetryTimer !== null) return;

  if (hostReconciliationAttempts >= MAX_HOST_RECONCILIATION_ATTEMPTS) {
    if (!hostReconciliationFailed) {
      hostReconciliationFailed = true;
      console.error('[MD4H] Rich editor could not reconcile with the document; reload required');
      vscode.postMessage({
        type: 'document.sync.failed',
        protocolVersion: DOCUMENT_SYNC_PROTOCOL_VERSION,
        viewGeneration,
      });
      showOutOfSyncBanner(() =>
        vscode.postMessage({
          type: 'document.sync.reload',
          protocolVersion: DOCUMENT_SYNC_PROTOCOL_VERSION,
          viewGeneration,
        })
      );
    }
    return;
  }

  const delayMs =
    hostReconciliationAttempts === 0
      ? 0
      : HOST_RECONCILIATION_RETRY_BASE_MS * 2 ** (hostReconciliationAttempts - 1);
  hostReconciliationAttempts += 1;
  const postRequest = () =>
    vscode.postMessage({
      type: 'document.sync.request',
      protocolVersion: DOCUMENT_SYNC_PROTOCOL_VERSION,
      viewGeneration,
    });
  if (delayMs === 0) {
    postRequest();
    return;
  }
  hostReconciliationRetryTimer = window.setTimeout(() => {
    hostReconciliationRetryTimer = null;
    if (hostReconciliationPending) postRequest();
  }, delayMs);
}

/** Forget reconciliation state once this renderer holds authoritative host content. */
function resetHostReconciliation(): void {
  hostReconciliationPending = false;
  localEditRejected = false;
  localEditHardRejected = false;
  hostContentDeferred = false;
  hostReconciliationAttempts = 0;
  hostReconciliationFailed = false;
  hideOutOfSyncBanner();
  if (hostReconciliationRetryTimer !== null) {
    window.clearTimeout(hostReconciliationRetryTimer);
    hostReconciliationRetryTimer = null;
  }
}

/** Complete a deferred replay once no unsent or unacknowledged edit remains. */
function resumeHostReconciliation(): void {
  if (!hostReconciliationPending || documentSyncController?.hasPendingSync()) return;
  requestHostReconciliation(true);
}

const pushOutlineUpdate = () => {
  if (!editor) return;
  try {
    const outline = buildOutlineFromEditor(editor);
    vscode.postMessage({ type: 'outlineUpdated', outline });
  } catch (error) {
    console.warn('[MD4H] Failed to build outline:', error);
  }
};

const scheduleOutlineUpdate = () => {
  if (outlineUpdateTimeout) window.clearTimeout(outlineUpdateTimeout);
  outlineUpdateTimeout = window.setTimeout(() => {
    pushOutlineUpdate();
    outlineUpdateTimeout = null;
  }, OUTLINE_UPDATE_DEBOUNCE_MS);
};

function isPlainFindShortcut(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>
): boolean {
  const hasPrimaryModifier = Boolean(event.metaKey) !== Boolean(event.ctrlKey);
  return hasPrimaryModifier && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'f';
}
let blankLineMode: BlankLineMode = 'strip';
// Mirrors `markdownForHumans.formattingShortcuts.enabled`. When false, the
// editor stops intercepting Cmd/Ctrl+B/I/U so those chords reach VS Code's own
// keybindings instead of toggling bold/italic/underline in-editor.
let formattingShortcutsEnabled = true;
let frontmatterStyle: FrontmatterStyle = 'current';

/** True when this rich view is frozen locally or by a sibling split owner. */
function isFeedbackEditingLocked(): boolean {
  return Boolean(
    feedbackReviewController?.isEditingLocked?.() ||
    feedbackReviewController?.getSession() ||
    feedbackPeerLockController?.isLocked()
  );
}

function announcePeerFeedbackLock(): void {
  if (typeof window.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(
    new CustomEvent('feedbackLocalError', {
      detail: {
        message: l10n.t(
          'Feedback is active in another editor split. Finish it there before editing here.'
        ),
      },
    })
  );
}

/**
 * Insert an empty math node at the current selection and immediately open the
 * math editor modal. Shared by the keyboard shortcut and the toolbar button.
 */
async function insertAndEditMath(editorInstance: Editor, mode: 'inline' | 'block'): Promise<void> {
  if (!enableMath || isFeedbackEditingLocked()) return;

  const typeName = mode === 'block' ? 'mathBlock' : 'inlineMath';
  const nodeType = editorInstance.schema.nodes[typeName];
  if (!nodeType) {
    console.warn(`[MD4H] Math node type "${typeName}" is not registered`);
    return;
  }

  const { state } = editorInstance;
  const { from } = state.selection;
  const tr = state.tr.replaceSelectionWith(nodeType.create({ latex: '' }), false);
  editorInstance.view.dispatch(tr);

  // Locate the inserted node (search from the original selection forwards).
  let insertedPos = -1;
  editorInstance.state.doc.descendants((node, pos) => {
    if (insertedPos !== -1) return false;
    if (node.type.name === typeName && pos >= from - 1) {
      insertedPos = pos;
      return false;
    }
    return true;
  });

  const { showMathEditor } = await import('./features/mathEditor');
  const result = await showMathEditor({
    initialLatex: '',
    displayMode: mode === 'block',
  });
  if (!result.wasSaved) return;

  if (insertedPos === -1) return;
  const node = editorInstance.state.doc.nodeAt(insertedPos);
  if (!node || node.type.name !== typeName) return;
  editorInstance.view.dispatch(
    editorInstance.state.tr.setNodeMarkup(insertedPos, undefined, {
      ...node.attrs,
      latex: result.latex,
    })
  );
}

/** Open link editing only while the rich document is writable. */
function openLinkDialogWhenEditable(editorInstance: Editor): boolean {
  if (isFeedbackEditingLocked()) return false;
  showLinkDialog(editorInstance);
  return true;
}

// Global function for resolving image paths (used by CustomImage extension)
const uriResolveCallbacks = new Map<string, (uri: string) => void>();
window.resolveImagePath = function (relativePath: string): Promise<string> {
  return new Promise(resolve => {
    const requestId = `resolve-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    uriResolveCallbacks.set(requestId, resolve);
    vscode.postMessage({
      type: 'resolveImageUri',
      requestId,
      relativePath,
    });
  });
};

type ImageReferenceMatch = { line: number; text: string };
type ImageReferencesPayload = {
  requestId: string;
  imagePath: string;
  currentFileCount: number;
  otherFiles: Array<{ fsPath: string; matches: ImageReferenceMatch[] }>;
  error?: string;
};

const imageReferencesCallbacks = new Map<string, (payload: ImageReferencesPayload) => void>();
window.getImageReferences = function (imagePath: string): Promise<unknown> {
  return new Promise(resolve => {
    const requestId = `refs-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    imageReferencesCallbacks.set(requestId, resolve as (payload: ImageReferencesPayload) => void);
    vscode.postMessage({
      type: 'getImageReferences',
      requestId,
      imagePath,
    });
  });
};

type ImageRenameCheckPayload = {
  requestId: string;
  exists: boolean;
  newFilename: string;
  newPath: string;
  error?: string;
};

const imageRenameCheckCallbacks = new Map<string, (payload: ImageRenameCheckPayload) => void>();
window.checkImageRename = function (oldPath: string, newName: string): Promise<unknown> {
  return new Promise(resolve => {
    const requestId = `renamecheck-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    imageRenameCheckCallbacks.set(requestId, resolve as (payload: ImageRenameCheckPayload) => void);
    vscode.postMessage({
      type: 'checkImageRename',
      requestId,
      oldPath,
      newName,
    });
  });
};

// Global function for setting up image resize (used by CustomImage extension)
window.setupImageResize = function (
  img: HTMLImageElement,
  editorInstance?: Editor,
  vscodeApi?: VsCodeApi
): void {
  const editorToUse = editorInstance || editor;
  if (!editorToUse) {
    console.warn('[MD4H] setupImageResize called before editor is ready');
    return;
  }

  const apiToUse = vscodeApi || vscode;
  void showImageResizeModal(img, editorToUse, apiToUse).catch(error => {
    console.error('[MD4H] Failed to open image resize modal:', error);
    apiToUse.postMessage({
      type: 'showError',
      message: l10n.t(
        'Failed to open the image resize dialog. Please reload the editor and try again.'
      ),
    });
  });
};

/**
 * Immediately send update (used for save shortcuts)
 */
function immediateUpdate() {
  if (!editor || isFeedbackEditingLocked()) return;

  try {
    // A read-only document was not edited here, and writing this view's
    // Markdown would remove the content it cannot hold. Save the file as it is.
    if (!sourceLossGuard?.isLocked()) {
      const result = getDocumentSyncController().sendNow('save-policy-enforce');
      if (result.status === 'disposed') return;
    }

    console.log('[MD4H] Immediate save triggered');

    // A prior edit may still be awaiting its application-level ACK. The host
    // drains that edit, sends an authoritative flush barrier, drains any newer
    // revision emitted by that barrier, and only then invokes VS Code save.
    vscode.postMessage({
      type: 'save',
    });
  } catch (error) {
    console.error('[MD4H] Error in immediate save:', error);
  }
}

/**
 * Return the editor's deferred sync boundary, creating it on first use.
 * Serialization stays behind this controller so TipTap updates only mark the
 * current generation dirty instead of walking the document on every keystroke.
 */
function getDocumentSyncController(): DocumentSyncController {
  if (documentSyncController) return documentSyncController;

  documentSyncController = new DocumentSyncController({
    delayMs: DEBOUNCE_SYNC_MS,
    serialize: () => {
      if (!editor) throw new Error('Cannot serialize before the editor is ready.');
      return getEditorMarkdownForSync(editor, blankLineMode);
    },
    send: (markdown, reason) => {
      trackSentContent(markdown);
      const editId = `${viewGeneration}:${localDocumentRevision}:${nextDocumentEditSequence}`;
      nextDocumentEditSequence += 1;
      lastSentEditBaseVersion = acceptedDocumentVersion;
      vscode.postMessage({
        type: 'edit',
        protocolVersion: DOCUMENT_SYNC_PROTOCOL_VERSION,
        editId,
        viewGeneration,
        localRevision: localDocumentRevision,
        baseDocumentVersion: acceptedDocumentVersion,
        content: markdown,
        editReason: reason,
      });
      return { editId, localRevision: localDocumentRevision };
    },
    sendTeardown: (markdown, predecessor) => {
      trackSentContent(markdown);
      const editId = `${viewGeneration}:${localDocumentRevision}:${nextDocumentEditSequence}`;
      nextDocumentEditSequence += 1;
      vscode.postMessage({
        type: 'document.teardown.edit',
        protocolVersion: DOCUMENT_SYNC_PROTOCOL_VERSION,
        editId,
        viewGeneration,
        localRevision: localDocumentRevision,
        baseDocumentVersion: acceptedDocumentVersion,
        predecessorEditId: predecessor.editId,
        predecessorLocalRevision: predecessor.localRevision,
        content: markdown,
      });
      return { editId, localRevision: localDocumentRevision };
    },
    shouldDefer: hasPendingImageSaves,
    onDeferred: () => {
      const count = getPendingImageCount();
      console.log(`[MD4H] Delaying document sync - ${count} image(s) still being saved`);
    },
    onError: error => {
      console.error('[MD4H] Error sending update:', error);
    },
    schedule: (callback, delayMs) => {
      const timeout = window.setTimeout(callback, delayMs);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        window.clearTimeout(timeout);
      };
    },
  });
  return documentSyncController;
}

/** Mark the current editor generation dirty and restart its debounce. */
function debouncedUpdate(): void {
  localDocumentRevision += 1;
  getDocumentSyncController().markDirty();
}

// TODO: Re-implement code block language badges feature
// This feature was causing TipTap to not render due to DOM manipulation conflicts
// Need to find a way to add language badges without interfering with TipTap's rendering

/*
// Supported languages for code blocks
const CODE_BLOCK_LANGUAGES = [
  { value: 'plaintext', label: 'Plain Text' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'bash', label: 'Bash' },
  { value: 'json', label: 'JSON' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'css', label: 'CSS' },
  { value: 'html', label: 'HTML' },
  { value: 'sql', label: 'SQL' },
  { value: 'java', label: 'Java' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
];

function setupCodeBlockLanguageBadges(editorInstance: Editor) {
  // Implementation commented out - was interfering with TipTap rendering
}
*/

/**
 * Initialize TipTap editor with error handling
 */
function initializeEditor(initialContent: string, hasFrontmatter = false) {
  try {
    if (editor) {
      console.warn('[MD4H] Editor already initialized, skipping re-init');
      return;
    }

    const editorElement = document.querySelector('#editor') as HTMLElement;
    if (!editorElement) {
      console.error('[MD4H] Editor element not found');
      return;
    }

    console.log('[MD4H] Initializing editor...');

    const mathExtensions = enableMath ? [InlineMath, MathBlock, MathSlashCommand] : [];
    mathFeatureRegistered = enableMath;

    const editorInstance = new Editor({
      element: editorElement,
      extensions: [
        // Math must be before generic block/inline parsers so $$ and $...$
        // are tokenised before paragraph fallback.
        ...mathExtensions,
        // Mermaid must be before CodeBlockWithCopy to intercept mermaid code blocks
        Mermaid,
        // Must be before CodeBlockWithCopy to intercept indented "code" tokens containing images
        IndentedImageCodeBlock,
        // Fallback: treat standalone image lines with spaces in the path as images.
        SpaceFriendlyImagePaths,
        // GitHubAlerts must be before StarterKit to intercept alert blockquotes
        GitHubAlerts,
        StarterKit.configure({
          heading: {
            levels: [1, 2, 3, 4, 5, 6],
          },
          paragraph: false, // Disable default paragraph, using MarkdownParagraph instead
          code: false, // Use MarkdownCode so inline code stays inside other Markdown marks
          codeBlock: false, // Disable default CodeBlock, using CodeBlockWithCopy instead
          // ListKit is registered separately to support task lists; disable StarterKit's list
          // extensions to avoid duplicate names (which can break markdown parsing, e.g. `1)` lists).
          bulletList: false,
          orderedList: false,
          listItem: false,
          listKeymap: false,
          // Disable StarterKit's Link - we configure our own with shouldAutoLink validation
          link: false,
          // In Tiptap v3, 'history' was renamed to 'undoRedo'
          undoRedo: {
            depth: 100,
          },
        }),
        MarkdownParagraph, // Custom paragraph with empty-paragraph filtering in renderMarkdown
        HtmlComment, // Keeps <!-- comments --> as muted blocks that save unchanged
        HtmlCommentInline, // Same for a comment inside a line of text
        HtmlKbd, // <kbd>, <sub>, <sup> keep their tags when a paragraph is edited
        HtmlSub,
        HtmlSup,
        MarkdownCode,
        PreservedMarkdownLiteral,
        CodeBlockWithCopy.configure({
          frontmatterStyle,
          readFrontmatter: createFrontmatterReader(
            document.body.dataset.frontmatterWorkerUri ?? ''
          ),
          workerUri: document.body.dataset.highlightingWorkerUri ?? '',
          HTMLAttributes: {
            class: 'code-block-highlighted',
          },
          defaultLanguage: 'plaintext',
          enableTabIndentation: true, // Enable Tab key for indentation
          tabSize: 2, // 2 spaces per tab (cleaner for markdown code blocks)
        }),
        BlankLinePreservation, // Converts extra blank lines (space tokens) to empty paragraphs on parse
        Markdown.configure({
          markedOptions: {
            gfm: true, // GitHub Flavored Markdown for tables, task lists
            breaks: true, // Preserve single newlines as <br>
          },
        }),
        HtmlPreservingTable.configure({
          resizable: true,
          HTMLAttributes: {
            class: 'markdown-table',
          },
        }),
        TableRow,
        TableHeader,
        TableCell,
        // Enter in cells → hardBreak (GFM/HTML <br>), not a second paragraph
        TableCellEnterHardBreak,
        ListKit.configure({
          listItem: false,
          orderedList: false,
          taskList: false, // MarkdownTaskList below avoids the stock O(n^2) tokenizer
          taskItem: {
            nested: true,
          },
        }),
        MarkdownTaskList,
        MarkdownListItem,
        OrderedListMarkdownFix,
        TabIndentation, // Enable Tab/Shift+Tab for list indentation
        ImageEnterSpacing, // Handle Enter key around images and gap cursor
        MarkdownLink.configure({
          openOnClick: false,
          HTMLAttributes: {
            class: 'markdown-link',
          },
          shouldAutoLink,
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (CustomImage as any).configure({
          allowBase64: true, // Allow base64 for preview
          HTMLAttributes: {
            class: 'markdown-image',
          },
          // Inject the global setting here.
          // The extension will call this function whenever it needs to check the state.
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          getShowImageHoverOverlay: () => (window as any).showImageHoverOverlay,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any),
        DraggableBlocks,
        DocumentAuditExtension,
      ],
      // Don't pass content here - we'll set it after init with contentType: 'markdown'
      editorProps: {
        attributes: {
          class: 'markdown-editor',
          spellcheck: 'true',
        },
        // Runs before TipTap's own keymaps (StarterKit binds Mod-b/i/u), which
        // would otherwise apply formatting even with the setting disabled while
        // the chord simultaneously reaches VS Code — e.g. Ctrl+B toggling the
        // sidebar AND bolding text. Returning true swallows the keymap without
        // stopping propagation, so VS Code still receives the chord.
        handleKeyDown: (_view, event) => {
          const isMod = event.metaKey || event.ctrlKey;
          return shouldSuppressFormattingShortcut(event.key, isMod, formattingShortcutsEnabled);
        },
        // Prevent default image drop handling - let our custom handler manage it
        handleDrop: (_view, event, _slice, _moved) => {
          const dt = event.dataTransfer;
          if (!dt) return false;

          // Case 1: Actual image files (from desktop/finder)
          if (dt.files && dt.files.length > 0) {
            const hasImages = Array.from(dt.files).some(f => f.type.startsWith('image/'));
            if (hasImages) {
              return true; // Prevent default, our DOM handler will manage it
            }
          }

          // Case 2: VS Code file explorer drops (passes URI as text)
          // Check for text/uri-list or text/plain containing image paths
          const uriList = dt.getData('text/uri-list') || dt.getData('text/plain') || '';
          if (uriList) {
            const isImagePath = /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i.test(uriList);
            if (isImagePath) {
              // This is a file path drop from VS Code - prevent TipTap's default
              // Our DOM handler will process it
              return true;
            }
          }

          return false; // Allow default for non-image drops
        },
      },
      onUpdate: () => {
        if (isUpdating) return;

        try {
          // Track when user last edited
          lastUserEditTime = Date.now();

          debouncedUpdate();
          scheduleOutlineUpdate();
        } catch (error) {
          console.error('[MD4H] Error in onUpdate:', error);
        }
      },
      onSelectionUpdate: ({ editor }) => {
        try {
          const { from } = editor.state.selection;
          vscode.postMessage({ type: 'selectionChange', pos: from });
          updateAskAiMenu(editor);
          richViewStateController.schedulePersist();
        } catch (error) {
          console.warn('[MD4H] Selection update failed:', error);
        }
      },
      onCreate: () => {
        console.log('[MD4H] Editor created successfully');
      },
      onDestroy: () => {
        console.log('[MD4H] Editor destroyed');
      },
    });

    editor = editorInstance;

    // Patch the marked lexer used by @tiptap/markdown so blank lines that
    // marked greedily absorbs into heading/table/code/hr tokens get split
    // back out as "space" tokens. Without this, BlankLinePreservation only
    // works for paragraph-followed-by-blank-lines cases.
    try {
      const markdownStorage = editorInstance as unknown as {
        markdown?: { instance?: unknown };
        storage?: { markdown?: { instance?: unknown } };
      };
      const markedInstance =
        markdownStorage.markdown?.instance ?? markdownStorage.storage?.markdown?.instance;
      if (markedInstance) {
        installBlankLineLexerNormalizer(markedInstance);
      }
    } catch (error) {
      console.warn('[MD4H] Failed to install blank-line lexer normalizer:', error);
    }

    // Created before the first load, so even the first keystroke is checked.
    sourceLossGuard = createSourceLossGuard({
      editor: editorInstance,
      getBlankLineMode: () => blankLineMode,
      openSourceView: () => window.dispatchEvent(new CustomEvent('openSourceView')),
    });

    // Set initial content as markdown (Tiptap v3 requires explicit contentType)
    if (initialContent) {
      // Prevent onUpdate from firing during initialization - this was causing
      // documents with frontmatter to be marked dirty even without user edits
      isUpdating = true;
      // Unedited blocks save with their authored Markdown, not TipTap's canonical form.
      // Opening the file is not an edit, so Undo must not be able to step back past it.
      sourceLossGuard.beforeLoad();
      setMarkdownContentPreservingSource(editor, initialContent, {
        addToHistory: false,
        hasFrontmatter,
      });
      sourceLossGuard.documentLoaded(initialContent);
      isUpdating = false;
    }

    // VS Code owns the Markdown and Feedback lifecycle. Restore only bounded
    // presentation coordinates after that exact document version initializes.
    restoreRichViewState(editorInstance);

    // The placeholder and drop hint are drawn by CSS; hand it their translated text.
    applyLocalizedCssText();

    // Create and insert formatting toolbar at top
    formattingToolbar = createFormattingToolbar(editorInstance);
    const editorContainer = document.querySelector('#editor') as HTMLElement;
    if (editorContainer && editorContainer.parentElement) {
      editorContainer.parentElement.insertBefore(formattingToolbar, editorContainer);
    }
    const editorDom = editorInstance.view.dom;
    const feedbackNodeViewGuards = createFeedbackNodeViewInteractionGuards(editorDom);
    feedbackReviewController = createFeedbackReviewController({
      editor: editorInstance,
      host: vscode,
      onReadOnlyChange: feedbackNodeViewGuards.setActive,
    });
    feedbackPeerLockController = createFeedbackPeerLockController({
      editor: editorInstance,
      toolbar: formattingToolbar,
      onGoToActiveFeedback: lockId => {
        vscode.postMessage({
          type: 'feedback.peer.reveal',
          requestId: `feedback-peer-reveal-${Date.now()}`,
          lockId,
          viewGeneration,
        } satisfies FeedbackWebviewMessage);
      },
    });
    if (pendingFeedbackPeerLock) {
      feedbackPeerLockController.lock(
        pendingFeedbackPeerLock.lockId,
        pendingFeedbackPeerLock.message
      );
    }
    signalFeedbackControllerReady();

    // Track editor focus state for toolbar and keep toolbar enabled while interacting with it
    editorDom.addEventListener('focus', () => {
      window.dispatchEvent(new CustomEvent('editorFocusChange', { detail: { focused: true } }));
    });
    editorDom.addEventListener('blur', (event: FocusEvent) => {
      const relatedTarget = event.relatedTarget as HTMLElement | null;
      const stayingInToolbar = Boolean(relatedTarget && formattingToolbar?.contains(relatedTarget));

      if (stayingInToolbar) {
        return;
      }

      // relatedTarget can be null; wait a tick to see where focus actually lands
      setTimeout(() => {
        const activeElement = document.activeElement as HTMLElement | null;
        if (activeElement && formattingToolbar?.contains(activeElement)) {
          return;
        }
        window.dispatchEvent(new CustomEvent('editorFocusChange', { detail: { focused: false } }));
      }, 0);
    });

    // Create table menu
    tableMenu = createTableMenu(editorInstance);

    // Setup image drag & drop handling
    setupImageDragDrop(editorInstance, vscode, viewGeneration, isFeedbackEditingLocked);

    // Initial outline push
    pushOutlineUpdate();
    try {
      const { from } = editorInstance.state.selection;
      vscode.postMessage({ type: 'selectionChange', pos: from });
    } catch (error) {
      console.warn('[MD4H] Initial selection sync failed:', error);
    }

    // Setup code block language badges
    // TODO: Re-implement this feature without interfering with TipTap's DOM
    // setupCodeBlockLanguageBadges(editor);

    // Store handler references for cleanup on editor destroy
    const contextMenuHandler = (e: MouseEvent) => {
      // Don't override the native textarea context menu inside the math modal.
      if (isEventInsideModalOverlay(e)) return;
      if (isFeedbackEditingLocked()) return;
      try {
        // The right-click has not moved the caret yet, so place it in the clicked
        // cell first; asking isActive('table') beforehand hid the menu on the first click.
        if (selectTableCellAtTarget(editorInstance, e.target as HTMLElement)) {
          e.preventDefault();
          updateAskAiTableItems(tableMenu, editorInstance);
          tableMenu.style.display = 'block';
          tableMenu.style.position = 'fixed';
          tableMenu.style.left = `${e.clientX}px`;
          tableMenu.style.top = `${e.clientY}px`;
        } else {
          tableMenu.style.display = 'none';
        }
      } catch (error) {
        console.error('[MD4H] Error in context menu:', error);
      }
    };

    const documentClickHandler = () => {
      tableMenu.style.display = 'none';
    };

    // Handle keyboard shortcuts
    let ctrlKPressed = false;
    let ctrlKTimer: number | null = null;

    const keydownHandler = (e: KeyboardEvent) => {
      // If the keystroke originated inside a self-contained modal (math
      // editor), don't run any document-level shortcuts. The modal owns
      // undo/redo, copy/paste, save, search, etc. for its own input.
      if (isEventInsideModalOverlay(e)) return;

      // The crop overlay owns its keyboard interaction. Prevent document and
      // VS Code chords, including Find, until capture completes or is canceled.
      if (document.body.classList.contains('feedback-capture-active')) {
        if (e.key !== 'Escape' && e.key !== 'Tab') {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }

      const isMod = e.metaKey || e.ctrlKey; // Cmd on Mac, Ctrl on Windows/Linux

      // Undo/redo inside the document: ProseMirror's own history handles it
      // (it runs before this bubble-phase listener). Left to propagate, VS Code's
      // webview host forwards the chord and the workbench undoes the TextDocument
      // a second time, which rewrites the file under the renderer and raises the
      // "file changed outside the rich editor" warning on every Ctrl+Z.
      // preventDefault stops the browser's native contenteditable undo too.
      if (isUndoRedoShortcut(e) && editor?.view.dom.contains(e.target as Node | null)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Save shortcut - immediate save
      // Save shortcut - immediate save
      if (isMod && e.key === 's') {
        e.preventDefault();
        e.stopPropagation();
        if (isFeedbackEditingLocked()) {
          return;
        }
        immediateUpdate();

        document.body.classList.add('saving-feedback');
        setTimeout(() => {
          document.body.classList.remove('saving-feedback');
        }, 150);

        return;
      }

      // Prevent VS Code from handling markdown formatting shortcuts
      // TipTap will handle these natively
      if (shouldInterceptFormattingShortcut(e.key, isMod, formattingShortcutsEnabled)) {
        e.stopPropagation(); // Stop event from reaching VS Code
        // TipTap will handle the formatting
        return;
      }

      // Handle Ctrl+K chord for link insertion
      if (isMod && e.key === 'k') {
        if (isFeedbackEditingLocked()) {
          ctrlKPressed = false;
          return;
        }
        // Start chord detection - set flag and timer
        ctrlKPressed = true;
        if (ctrlKTimer) {
          clearTimeout(ctrlKTimer);
        }
        ctrlKTimer = window.setTimeout(() => {
          ctrlKPressed = false;
          ctrlKTimer = null;
        }, 1000); // 1 second timeout for chord completion
        return;
      }

      // Check for Cmd/Ctrl+K Cmd/Ctrl+L chord completion
      if (ctrlKPressed && isMod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        e.stopPropagation();
        if (editor) {
          openLinkDialogWhenEditable(editor);
        }
        // Reset chord state
        ctrlKPressed = false;
        if (ctrlKTimer) {
          clearTimeout(ctrlKTimer);
          ctrlKTimer = null;
        }
        return;
      }

      // Reset chord state on any other key press
      if (ctrlKPressed && (!isMod || e.key !== 'l')) {
        ctrlKPressed = false;
        if (ctrlKTimer) {
          clearTimeout(ctrlKTimer);
          ctrlKTimer = null;
        }
      }

      // Intercept Cmd/Ctrl+F for in-document search
      if (isPlainFindShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        if (editor) {
          showSearchOverlay(editor);
        }
        return;
      }

      // Ctrl+Shift+E (Cmd+Shift+E on macOS) — Insert a display math block and
      // immediately open the math editor. No-op when math support is disabled.
      if (enableMath && isMod && e.shiftKey && (e.code === 'KeyE' || e.key.toLowerCase() === 'e')) {
        e.preventDefault();
        e.stopPropagation();
        if (editor) {
          void insertAndEditMath(editor, 'block');
        }
        return;
      }
    };

    // Register handlers
    document.addEventListener('contextmenu', contextMenuHandler);
    document.addEventListener('click', documentClickHandler);
    document.addEventListener('keydown', keydownHandler);

    // Add link click handler for navigation
    const handleLinkClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const link = target.closest('.markdown-link') as HTMLAnchorElement;
      if (!link) return;

      const href = link.getAttribute('href');
      console.log('[MD4H Webview] Link clicked:', href);

      if (!href) {
        console.warn('[MD4H Webview] Link has no href attribute');
        return;
      }

      // Always swallow the click so VS Code's own webview link handler never opens it.
      e.preventDefault();
      e.stopPropagation();

      // A plain click only places the caret, so the link text stays editable.
      if (!shouldOpenLinkFromClick(e)) return;

      // External URLs
      if (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:')) {
        console.log('[MD4H Webview] Sending openExternalLink message');
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const vscode = (window as any).vscode;
        if (vscode && typeof vscode.postMessage === 'function') {
          vscode.postMessage({
            type: 'openExternalLink',
            url: href,
          });
        } else {
          console.warn('[MD4H Webview] vscode.postMessage not available');
        }
        return;
      }

      // Anchor links (heading links)
      if (href.startsWith('#')) {
        console.log('[MD4H Webview] Handling anchor link:', href);
        const slug = href.slice(1);
        if (editorInstance) {
          const headingPos = findHeadingPos(editorInstance, slug);
          if (headingPos !== undefined) {
            console.log('[MD4H Webview] Scrolling to heading at position:', headingPos);
            scrollToHeading(editorInstance, headingPos);
          } else {
            console.warn('[MD4H Webview] Heading not found for slug:', slug);
          }
        }
        return;
      }

      // Detect image files - handle separately
      if (/\.(png|jpe?g|gif|svg|webp|bmp|ico|tiff?)$/i.test(href)) {
        e.preventDefault();
        e.stopPropagation();

        console.log('[MD4H Webview] Image link clicked, sending openImage message');
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const vscode = (window as any).vscode;
        if (vscode && typeof vscode.postMessage === 'function') {
          vscode.postMessage({
            type: 'openImage',
            path: href,
          });
        } else {
          console.warn('[MD4H Webview] vscode.postMessage not available');
        }
        return;
      }

      // Local file links (non-image)
      console.log('[MD4H Webview] Sending openFileLink message');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const vscode = (window as any).vscode;
      if (vscode && typeof vscode.postMessage === 'function') {
        vscode.postMessage({
          type: 'openFileLink',
          path: href,
        });
      } else {
        console.warn('[MD4H Webview] vscode.postMessage not available');
      }
    };

    // Add click handler to editor DOM
    editorInstance.view.dom.addEventListener('click', handleLinkClick);

    // Also handle links added dynamically by listening to editor updates
    const updateLinkHandlers = () => {
      const links = editorInstance.view.dom.querySelectorAll('.markdown-link');
      links.forEach(link => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (!(link as any)._linkHandlerAdded) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (link as any)._linkHandlerAdded = true;
          // Handler is on parent, so this is just for marking
        }
      });
    };

    editorInstance.on('update', updateLinkHandlers);
    updateLinkHandlers(); // Initial call

    console.log('[MD4H] Editor initialization complete');
  } catch (error) {
    console.error('[MD4H] Fatal error initializing editor:', error);
    const editorElement = document.querySelector('#editor') as HTMLElement;
    if (editorElement) {
      editorElement.innerHTML = `
        <div style="color: red; padding: 20px; font-family: monospace;">
          <h3>${l10n.html('Error Loading Editor')}</h3>
          <p>${error instanceof Error ? escapeHtmlText(error.message) : l10n.html('Unknown error')}</p>
          <p>${l10n.html('Please check the Debug Console for details.')}</p>
        </div>
      `;
    }
  }
}

/**
 * Handle messages from extension
 */
window.addEventListener('message', async (event: MessageEvent) => {
  const incomingType =
    typeof event.data === 'object' && event.data !== null
      ? (event.data as { type?: unknown }).type
      : undefined;
  if (typeof incomingType === 'string' && incomingType.startsWith('feedback.')) {
    // A host recovery message has higher authority than the delayed scroll
    // correction used while recreating an ordinary hidden editor.
    richViewStateController.cancelPendingRestore();
    if (!editor) feedbackRecoveryPrecedesInitialization = true;
  }

  const snapshotDisposition = handleFeedbackSnapshotMessage(event.data, {
    viewGeneration,
    getLocalRevision: () => localDocumentRevision,
    isDirty: () => documentSyncController?.hasPendingSync() === true,
    serialize: () => {
      if (!editor)
        throw new Error('Cannot inspect Feedback snapshot before editor initialization.');
      return getEditorMarkdownForSync(editor, blankLineMode);
    },
    applyAuthoritativeContent: (content, documentVersion) => {
      if (!editor || !updateEditorContentFromHost(content, true)) return false;
      documentSyncController?.acceptAuthoritativeState();
      resetHostReconciliation();
      acceptedDocumentVersion = documentVersion;
      return true;
    },
    enumerateCanonicalBlocks: () => {
      if (!editor)
        throw new Error('Cannot enumerate Feedback blocks before editor initialization.');
      return enumerateCanonicalFeedbackBlocks(editor);
    },
    postMessage: message => vscode.postMessage(message),
  });
  if (snapshotDisposition !== 'ignored') {
    if (snapshotDisposition === 'rejected') {
      console.warn('[MD4H] Rejected or failed Feedback snapshot renderer stage');
    }
    return;
  }

  const feedbackStatusQuery = parseFeedbackDeliveryStatusQuery(event.data);
  if (feedbackStatusQuery) {
    try {
      const appliedSession = feedbackReviewController?.getSession();
      const status: FeedbackDeliveryApplicationStatus = !appliedSession
        ? { kind: 'inactive' }
        : appliedSession.sessionId === feedbackStatusQuery.sessionEpoch
          ? { kind: 'applied', value: { messageType: 'feedback.started' } }
          : { kind: 'mismatch' };
      postFeedbackDeliveryStatus(feedbackStatusQuery, status);
    } catch (error) {
      console.error('[MD4H] Error reading Feedback renderer status:', error);
    }
    return;
  }

  const feedbackDelivery = parseFeedbackStartedDelivery(event.data);
  try {
    const message = (feedbackDelivery?.payload ?? event.data) as WebviewMessage;
    let validatedFeedbackMessage: FeedbackHostMessage | null = null;
    if (typeof message?.type === 'string' && message.type.startsWith('feedback.')) {
      validatedFeedbackMessage = parseFeedbackHostMessage(message);
      if (validatedFeedbackMessage === null) {
        console.warn('[MD4H] Rejected malformed Feedback host message');
        return;
      }
    }

    switch (message.type) {
      case 'update': {
        // Store skipResizeWarning setting if present
        if (typeof message.skipResizeWarning === 'boolean') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).skipResizeWarning = message.skipResizeWarning;
        }
        if (message.blankLineMode === 'preserve' || message.blankLineMode === 'strip') {
          blankLineMode = message.blankLineMode;
        }
        // Store imagePath setting if present
        if (typeof message.imagePath === 'string') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).imagePath = message.imagePath;
        }
        if (typeof message.imagePathBase === 'string') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).imagePathBase = message.imagePathBase;
        }
        applyEditorSettings(message);
        // Capture enableMath once before the editor is initialized so the math
        // extensions are registered (or skipped) consistently with the user's
        // setting. Toggles after init are handled in the settingsUpdate branch.
        if (typeof message.enableMath === 'boolean') {
          enableMath = message.enableMath;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).enableMath = message.enableMath;
        }
        if (
          !editor &&
          Number.isSafeInteger(message.documentVersion) &&
          message.documentVersion >= 0
        ) {
          // Establish the host identity before TipTap initialization so any
          // selection event raised by setContent cannot persist version 0.
          acceptedDocumentVersion = message.documentVersion;
        }
        // Initialize editor with first payload to seed undo history correctly
        if (!editor) {
          if (isDomReady) {
            initializeEditor(message.content, message.hasFrontmatter === true);
          } else {
            pendingInitialContent = message.content;
            pendingInitialFrontmatter = message.hasFrontmatter === true;
          }
          return;
        }
        if (message.force === true && rebaseUnacceptedLocalEdits(message.documentVersion)) {
          break;
        }
        if (message.savePolicyEcho === true) {
          // Save-time policy enforcement (e.g. strip blank lines) of this view's
          // Ctrl+S edit is shown at once, even after recent typing. Only the
          // host-tagged echo may do this; a save participant or external write
          // in the same round trip must respect the typing guard.
          allowNextHostSyncDespiteRecentEdit = true;
          allowNextHostSyncDespiteEchoHash = true;
        }
        const hostUpdateApplied = updateEditorContentFromHost(
          message.content,
          message.force === true,
          typeof message.hasFrontmatter === 'boolean' ? message.hasFrontmatter : undefined
        );
        if (hostUpdateApplied) {
          hostContentDeferred = false;
          if (message.force === true) {
            documentSyncController?.acceptAuthoritativeState();
            resetHostReconciliation();
          }
          if (Number.isSafeInteger(message.documentVersion) && message.documentVersion >= 0) {
            acceptedDocumentVersion = message.documentVersion;
          }
        }
        break;
      }
      case 'document.version': {
        // The host's content is unchanged from what it last delivered to or
        // accepted from this view; only its version moved (an echo, or a
        // blank-line change hidden by strip mode). Adopt it so the next edit
        // is not rejected as stale. A deferred visible change must instead be
        // settled by a forced replay.
        if (
          message.protocolVersion === DOCUMENT_SYNC_PROTOCOL_VERSION &&
          Number.isSafeInteger(message.documentVersion) &&
          message.documentVersion > acceptedDocumentVersion &&
          !hostContentDeferred
        ) {
          acceptedDocumentVersion = message.documentVersion;
        }
        break;
      }
      case 'document.edit.ack': {
        const acknowledgement = parseDocumentEditAck(message);
        if (!acknowledgement || acknowledgement.viewGeneration !== viewGeneration) {
          break;
        }
        const syncController = documentSyncController;
        if (
          !syncController ||
          !syncController.acknowledge(acknowledgement.editId, acknowledgement.localRevision)
        ) {
          break;
        }
        if (acknowledgement.accepted) {
          acceptedDocumentVersion = Math.max(
            acceptedDocumentVersion,
            acknowledgement.documentVersion
          );
          // The host now holds this view's content, so any earlier rejected
          // revision is included and reconciliation gets a fresh retry budget.
          localEditRejected = false;
          localEditHardRejected = false;
          hostReconciliationAttempts = 0;
          hostReconciliationFailed = false;
          hideOutOfSyncBanner();
          syncController.resume();
          resumeHostReconciliation();
        } else {
          // The host rejected this base-version lineage. Do not emit a newer
          // dirty revision until an authoritative replay resets its base. A
          // stale-base rejection keeps its text for that replay to rebase. A
          // rejection without a version change (read-only file, unknown image
          // marker) would fail again, so the replay is applied instead.
          localEditRejected = acknowledgement.documentVersion !== lastSentEditBaseVersion;
          localEditHardRejected = !localEditRejected;
          requestHostReconciliation(true);
        }
        break;
      }
      case 'settingsUpdate':
        // Update skipResizeWarning setting
        if (typeof message.skipResizeWarning === 'boolean') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).skipResizeWarning = message.skipResizeWarning;
        }
        if (message.blankLineMode === 'preserve' || message.blankLineMode === 'strip') {
          blankLineMode = message.blankLineMode;
        }
        // Update imagePath setting
        if (typeof message.imagePath === 'string') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).imagePath = message.imagePath;
        }
        if (typeof message.imagePathBase === 'string') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).imagePathBase = message.imagePathBase;
        }
        // Update showImageHoverOverlay setting
        if (typeof message.showImageHoverOverlay === 'boolean') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).showImageHoverOverlay = message.showImageHoverOverlay;
        }
        applyEditorSettings(message);
        if (typeof message.enableMath === 'boolean') {
          const previous = enableMath;
          enableMath = message.enableMath;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).enableMath = message.enableMath;
          // If the toggle changes after the editor is already initialised the
          // math extension registration cannot change without a reload.
          // Surface a one-time notice so the user knows to reopen the file.
          if (editor && previous !== enableMath && mathFeatureRegistered !== enableMath) {
            void import('./features/auditOverlay').then(({ showToast }) => {
              showToast(
                enableMath
                  ? l10n.t('Math rendering enabled. Reopen this file to apply.')
                  : l10n.t('Math rendering disabled. Reopen this file to apply.'),
                'info'
              );
            });
          }
        }
        break;
      case 'imageResized': {
        // Handle image resize completion
        if (message.success && message.imagePath && message.backupPath) {
          const timestamp = (message.timestamp as number) || Date.now();
          const newImagePath = message.newImagePath as string | undefined;
          const newWidth = message.newWidth as number | undefined;
          const newHeight = message.newHeight as number | undefined;

          // Cache-bust image reloads (especially important when the NodeView is recreated).
          const cacheBustMap =
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ((window as any)._imageCacheBust as Map<string, number> | undefined) ??
            new Map<string, number>();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any)._imageCacheBust = cacheBustMap;
          if (typeof message.imagePath === 'string') {
            cacheBustMap.set(message.imagePath, timestamp);
          }
          if (typeof newImagePath === 'string') {
            cacheBustMap.set(newImagePath, timestamp);
          }

          // Find the image element by path
          const images = document.querySelectorAll('.markdown-image');
          for (const img of images) {
            const imgElement = img as HTMLImageElement;
            const imgPath =
              imgElement.getAttribute('data-markdown-src') || imgElement.getAttribute('src') || '';
            if (imgPath === message.imagePath || imgPath.endsWith(message.imagePath)) {
              // Get old metadata before clearing cache
              const oldMetadata = getCachedImageMetadata(imgPath);

              // Clear metadata cache for both old and new paths
              clearImageMetadataCache(imgPath);
              if (newImagePath && newImagePath !== imgPath) {
                clearImageMetadataCache(newImagePath);
              }

              // Immediately update metadata cache with new dimensions if provided
              // This ensures correct dimensions are shown even before image fully loads
              if (newWidth !== undefined && newHeight !== undefined) {
                const metadataPath =
                  newImagePath && newImagePath !== imgPath ? newImagePath : imgPath;
                updateImageMetadataDimensions(
                  metadataPath,
                  { width: newWidth, height: newHeight },
                  oldMetadata
                );
              }

              handleImageResized(message.backupPath, imgElement);

              // Update TipTap node attributes if new path is provided (includes dimensions)
              if (newImagePath && editor) {
                // Find the wrapper and get position from it (imgElement is inside wrapper)
                const wrapper = imgElement.closest('.image-wrapper');
                if (wrapper) {
                  // Get position from wrapper (the actual ProseMirror node)
                  const pos = editor.view.posAtDOM(wrapper, 0);
                  if (pos !== undefined && pos !== null) {
                    // Get the node at this position
                    const node = editor.state.doc.nodeAt(pos);
                    if (node && node.type.name === 'image') {
                      // Update image node attributes with new path (includes dimensions)
                      // This will trigger onUpdate automatically, which syncs markdown
                      editor
                        .chain()
                        .setNodeSelection(pos)
                        .updateAttributes('image', {
                          src: newImagePath,
                          'markdown-src': newImagePath,
                        })
                        .run();
                    }
                  }
                }
              }

              // Update DOM attributes
              if (newImagePath) {
                imgElement.setAttribute('data-markdown-src', newImagePath);
              }

              // Force image reload with cache-busting to show resized version
              // The image file has been overwritten, but browser may have cached the old version
              const currentSrc = imgElement.src;
              if (currentSrc && !currentSrc.includes('?t=')) {
                // Add timestamp query parameter to force reload
                const separator = currentSrc.includes('?') ? '&' : '?';
                imgElement.src = `${currentSrc}${separator}t=${timestamp}`;
              } else {
                // Already has timestamp, replace it
                imgElement.src = currentSrc.replace(/[?&]t=\d+/, `?t=${timestamp}`);
              }

              // The file changed on disk: fetch its new size and date, and redraw a
              // footer that is already showing (the pointer may still be on the image)
              void refreshImageMetadata(imgElement, vscode);
              break;
            }
          }
        }
        break;
      }
      case 'imageUndoResized':
      case 'imageRedoResized':
        // Image undo/redo completed - image file already updated by extension
        // Just refresh the image src to show updated version
        if (message.success && message.imagePath) {
          const timestamp = Date.now();
          const images = document.querySelectorAll('.markdown-image');
          for (const img of images) {
            const imgElement = img as HTMLImageElement;
            const imgPath =
              imgElement.getAttribute('data-markdown-src') || imgElement.getAttribute('src') || '';
            if (imgPath === message.imagePath || imgPath.endsWith(message.imagePath)) {
              // Clear metadata cache to force fresh fetch with updated dimensions
              clearImageMetadataCache(imgPath);

              // Force image reload with cache-busting
              const currentSrc = imgElement.src;
              if (currentSrc) {
                const separator = currentSrc.includes('?') ? '&' : '?';
                imgElement.src = currentSrc.split(/[?&]t=/)[0] + `${separator}t=${timestamp}`;
              }
              break;
            }
          }
        }
        break;
      case 'imageWorkspaceCheck': {
        // Response to checkImageInWorkspace request
        const requestId = message.requestId as string;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const callbacks = (window as any)._workspaceCheckCallbacks;
        if (callbacks && callbacks.has(requestId)) {
          const callback = callbacks.get(requestId);
          callback({
            inWorkspace: message.inWorkspace as boolean,
            absolutePath: message.absolutePath as string | undefined,
          });
          callbacks.delete(requestId);
        }
        break;
      }
      case 'imageReferences': {
        const requestId = message.requestId as string;
        const callback = imageReferencesCallbacks.get(requestId);
        if (callback) {
          callback(message as unknown as ImageReferencesPayload);
          imageReferencesCallbacks.delete(requestId);
        }
        break;
      }
      case 'imageRenameCheck': {
        const requestId = message.requestId as string;
        const callback = imageRenameCheckCallbacks.get(requestId);
        if (callback) {
          callback(message as unknown as ImageRenameCheckPayload);
          imageRenameCheckCallbacks.delete(requestId);
        }
        break;
      }
      case 'auditCheckFileResult': {
        import('./features/auditDocument').then(({ handleAuditCheckResult }) => {
          handleAuditCheckResult(
            message.requestId as string,
            message.exists as boolean,
            message.suggestions as string[] | undefined
          );
        });
        break;
      }
      case 'auditCheckUrlResult': {
        import('./features/auditDocument').then(({ handleAuditUrlCheckResult }) => {
          handleAuditUrlCheckResult(message.requestId as string, message.reachable as boolean);
        });
        break;
      }
      case 'auditPickFileResult': {
        import('./features/auditDocument').then(({ handleAuditPickFileResult }) => {
          handleAuditPickFileResult(
            message.requestId as string,
            (message.selectedPath as string | null) ?? null
          );
        });
        break;
      }
      case 'imageMetadata': {
        // Response to getImageMetadata request
        const requestId = message.requestId as string;
        const metadata = message.metadata;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const callbacks = (window as any)._metadataCallbacks;
        if (callbacks && callbacks.has(requestId)) {
          const callback = callbacks.get(requestId);

          // Check if we already have cached metadata with dimensions (e.g., from resize)
          const imagePath = metadata?.path;
          const cachedMetadata = imagePath ? getCachedImageMetadata(imagePath) : null;
          const preservedDimensions =
            cachedMetadata &&
            cachedMetadata.dimensions.width > 0 &&
            cachedMetadata.dimensions.height > 0
              ? cachedMetadata.dimensions
              : null;

          // If metadata has dimensions 0x0, try to get from img element or use preserved dimensions
          if (metadata && metadata.dimensions && metadata.dimensions.width === 0) {
            // First, try to use preserved dimensions from cache (set during resize)
            if (preservedDimensions) {
              metadata.dimensions = preservedDimensions;
            } else {
              // Fall back to getting dimensions from img element
              const images = document.querySelectorAll('.markdown-image');
              for (const img of images) {
                const imgElement = img as HTMLImageElement;
                const imgPath =
                  imgElement.getAttribute('data-markdown-src') ||
                  imgElement.getAttribute('src') ||
                  '';
                // Match by exact path or if one ends with the other (handles relative path variations)
                if (
                  imgPath === imagePath ||
                  imgPath.endsWith(imagePath) ||
                  imagePath.endsWith(imgPath)
                ) {
                  // Prefer naturalWidth/naturalHeight (actual image file dimensions)
                  // These reflect the actual resized image dimensions after resize
                  const width = imgElement.naturalWidth || imgElement.width || 0;
                  const height = imgElement.naturalHeight || imgElement.height || 0;

                  if (width > 0 && height > 0) {
                    metadata.dimensions = {
                      width,
                      height,
                    };
                  }
                  break;
                }
              }
            }
          } else if (preservedDimensions && metadata) {
            // If we have preserved dimensions and metadata already has dimensions, prefer preserved (more recent)
            metadata.dimensions = preservedDimensions;
          }

          callback(metadata);
          callbacks.delete(requestId);
        }
        break;
      }
      case 'localImageCopied': {
        // Local image copied to workspace - update TipTap node and show resize modal
        if (!editor) break;
        handleLocalImageCopied(
          editor,
          {
            placeholderId: message.placeholderId as string,
            relativePath: message.relativePath as string,
            originalPath: message.originalPath as string,
          },
          vscode
        );
        break;
      }
      case 'localImageCopyError': {
        // Local image copy failed
        const error = message.error as string;
        console.error('[MD4H] Local image copy failed:', error);
        // Error already shown by extension, just clean up any pending state
        const images = document.querySelectorAll('.markdown-image');
        for (const img of images) {
          const imgElement = img as HTMLImageElement;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          if ((imgElement as any)._pendingDownloadPlaceholderId === message.placeholderId) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            delete (imgElement as any)._pendingDownloadPlaceholderId;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            delete (imgElement as any)._pendingResizeAfterDownload;
          }
        }
        break;
      }
      case 'imageUriResolved': {
        // Handle image URI resolution response
        const callback = uriResolveCallbacks.get(message.requestId);
        if (callback) {
          callback(message.webviewUri);
          uriResolveCallbacks.delete(message.requestId);
        }
        break;
      }
      case 'flushPendingEdit': {
        // Host needs the latest content NOW (autosave on focus/window change).
        // If a debounced edit is queued, fire it synchronously so the `edit`
        // message arrives at the host before the ack we send immediately
        // after — guaranteeing the host can rely on the buffer being current.
        const requestId = message.requestId as string;
        let ok = true;
        try {
          const barrier = parseDocumentFlushBarrier(message);
          const hasBarrierMetadata =
            message.protocolVersion !== undefined ||
            message.viewGeneration !== undefined ||
            message.documentVersion !== undefined;
          if (hasPendingImageSaves()) {
            // Save and Feedback are explicit user actions. Keep their bounded
            // host barrier open while an already-posted image write reaches a
            // terminal result instead of making the user retry the action.
            // Bounded: a late completion must not resume an abandoned barrier.
            await waitForPendingImageSaves(FLUSH_IMAGE_WAIT_TIMEOUT_MS);
          }
          if (hasPendingImageSaves()) {
            ok = false;
          } else if (hostReconciliationPending) {
            // A rejected edit may have newer local typing derived from a stale
            // base. Only an applied authoritative replay can establish a safe
            // base for that content; a flush barrier cannot do so by itself.
            ok = false;
          } else if (hasBarrierMetadata && !barrier) {
            ok = false;
          } else if (barrier) {
            if (
              barrier.viewGeneration !== viewGeneration ||
              barrier.documentVersion < acceptedDocumentVersion
            ) {
              ok = false;
            } else {
              documentSyncController?.acceptHostBarrier();
              acceptedDocumentVersion = barrier.documentVersion;
            }
          }
          if (ok && editor && documentSyncController?.hasPendingSync()) {
            const result = documentSyncController.flush();
            if (result.status === 'blocked' || result.status === 'disposed') ok = false;
          }
        } catch (error) {
          ok = false;
          console.error('[MD4H] flushPendingEdit failed:', error);
        }
        vscode.postMessage({
          type: 'flushPendingEditAck',
          protocolVersion: DOCUMENT_SYNC_PROTOCOL_VERSION,
          requestId,
          viewGeneration,
          documentVersion: acceptedDocumentVersion,
          ok,
        });
        break;
      }
      case 'feedback.drafts.available':
      case 'feedback.resume.available':
      case 'feedback.draft.discarded':
      case 'feedback.transition.locked':
      case 'feedback.updated':
      case 'feedback.finished':
      case 'feedback.finish.previewReady':
      case 'feedback.discarded':
      case 'feedback.close.release':
      case 'feedback.diagnosticsCopied':
      case 'feedback.invalidated':
      case 'feedback.error': {
        if (validatedFeedbackMessage) {
          feedbackReviewController?.handleHostMessage(validatedFeedbackMessage);
        }
        break;
      }
      case 'feedback.started': {
        if (validatedFeedbackMessage?.type !== 'feedback.started') break;
        const isCurrentControllerRestore =
          feedbackDelivery !== null &&
          feedbackControllerReadyRequestId === validatedFeedbackMessage.requestId;
        if (!isCurrentControllerRestore) {
          feedbackReviewController?.handleHostMessage(validatedFeedbackMessage);
          break;
        }

        const currentSession = feedbackReviewController?.getSession();
        if (currentSession?.sessionId === validatedFeedbackMessage.sessionId) break;
        if (
          !feedbackReviewController ||
          pendingFeedbackPeerLock?.lockId !== validatedFeedbackMessage.sessionId
        ) {
          break;
        }
        const restored = feedbackReviewController.restoreActiveSession({
          sessionId: validatedFeedbackMessage.sessionId,
          source: validatedFeedbackMessage.source,
          sourceSha256: validatedFeedbackMessage.sourceSha256,
          round: validatedFeedbackMessage.round,
          feedbackFile: validatedFeedbackMessage.feedbackFile,
          anchors: validatedFeedbackMessage.anchors,
          items: validatedFeedbackMessage.items,
        });
        if (!restored) break;

        // The application ACK covers both activation and removal of the
        // temporary peer lock, so a dropped follow-up message cannot strand or
        // prematurely expose the recreated renderer.
        pendingFeedbackPeerLock = null;
        feedbackPeerLockController?.unlock(validatedFeedbackMessage.sessionId);
        break;
      }
      case 'feedback.session.transfer': {
        if (validatedFeedbackMessage?.type === 'feedback.session.transfer') {
          feedbackSessionTransferClient.handle(validatedFeedbackMessage);
        }
        break;
      }
      case 'feedback.session.transferred': {
        if (validatedFeedbackMessage?.type !== 'feedback.session.transferred') break;
        const currentSession = feedbackReviewController?.getSession();
        if (!currentSession || currentSession.sessionId !== validatedFeedbackMessage.oldSessionId) {
          break;
        }
        feedbackReviewController?.handleHostMessage(validatedFeedbackMessage);
        pendingFeedbackPeerLock = {
          lockId: validatedFeedbackMessage.lockId,
          message: validatedFeedbackMessage.message,
        };
        feedbackPeerLockController?.lock(
          validatedFeedbackMessage.lockId,
          validatedFeedbackMessage.message
        );
        break;
      }
      case 'feedback.close.sync': {
        if (validatedFeedbackMessage?.type === 'feedback.close.sync') {
          feedbackReviewController?.applyCloseSync(validatedFeedbackMessage, content =>
            updateEditorContentFromHost(content, true)
          );
        }
        break;
      }
      case 'feedback.transition.sync': {
        if (validatedFeedbackMessage?.type === 'feedback.transition.sync') {
          feedbackReviewController?.applyTransitionSync(validatedFeedbackMessage, content =>
            updateEditorContentFromHost(content, true)
          );
        }
        break;
      }
      case 'feedback.peer.release': {
        if (validatedFeedbackMessage?.type === 'feedback.peer.release') {
          feedbackPeerReleaseClient.handle(validatedFeedbackMessage);
        }
        break;
      }
      case 'feedback.peer.lock.acquire': {
        if (validatedFeedbackMessage?.type === 'feedback.peer.lock.acquire') {
          feedbackPeerLockClient.handle(validatedFeedbackMessage);
        }
        break;
      }
      case 'feedback.peer.locked': {
        if (
          validatedFeedbackMessage?.type !== 'feedback.peer.locked' ||
          feedbackReviewController?.getSession()
        ) {
          break;
        }
        pendingFeedbackPeerLock = {
          lockId: validatedFeedbackMessage.lockId,
          message: validatedFeedbackMessage.message,
        };
        feedbackPeerLockController?.lock(
          validatedFeedbackMessage.lockId,
          validatedFeedbackMessage.message
        );
        break;
      }
      case 'feedback.peer.unlocked': {
        if (validatedFeedbackMessage?.type !== 'feedback.peer.unlocked') break;
        if (pendingFeedbackPeerLock?.lockId === validatedFeedbackMessage.lockId) {
          pendingFeedbackPeerLock = null;
        }
        feedbackReviewController?.completeClose?.(validatedFeedbackMessage.lockId);
        feedbackReviewController?.completeTransition?.(validatedFeedbackMessage.lockId);
        feedbackPeerLockController?.unlock(validatedFeedbackMessage.lockId);
        break;
      }
      case 'feedback.command': {
        if (!validatedFeedbackMessage || validatedFeedbackMessage.type !== 'feedback.command') {
          break;
        }
        if (feedbackPeerLockController?.isLocked()) {
          announcePeerFeedbackLock();
          break;
        }
        if (validatedFeedbackMessage.command === 'start') closeIncompatibleFeedbackSurfaces();
        if (validatedFeedbackMessage.command === 'captureArea') {
          if (editor && feedbackReviewController) {
            startFeedbackAreaCapture({
              editor,
              review: feedbackReviewController,
              rasterize: feedbackRasterizer,
            });
          }
        } else if (validatedFeedbackMessage.command === 'captureSelectedBlocks') {
          if (editor && feedbackReviewController) {
            captureSelectedFeedbackBlocks({
              editor,
              review: feedbackReviewController,
              rasterize: feedbackRasterizer,
            });
          }
        } else {
          feedbackReviewController?.handleHostMessage(validatedFeedbackMessage);
        }
        break;
      }
      case 'copyReferenceForAi':
        // Sent by the Copy Reference for AI command; same path as the toolbar button.
        window.dispatchEvent(new CustomEvent('copyReferenceForAi'));
        break;
      case 'copyReferenceForAi.result': {
        const text = typeof message.message === 'string' ? message.message : '';
        void import('./features/auditOverlay').then(({ showToast }) => {
          showToast(text, message.ok === true ? 'success' : 'info', {
            dedupeKey: 'copy-reference-for-ai',
          });
        });
        break;
      }
      case 'addToCopilot.result': {
        const text = typeof message.message === 'string' ? message.message : '';
        void import('./features/auditOverlay').then(({ showToast }) => {
          showToast(text, message.ok === true ? 'success' : 'info', {
            dedupeKey: 'add-to-copilot',
          });
        });
        break;
      }
      case 'askAi':
        // Sent by the Ask AI commands: the shortcut, right-click menu or palette.
        window.dispatchEvent(new CustomEvent('askAi', { detail: { target: message.target } }));
        break;
      case 'askAi.result': {
        // Success is silent: the quote in the chat is the feedback.
        const text = typeof message.message === 'string' ? message.message : '';
        if (text) showAskAiToast(text);
        break;
      }
      case 'copilotChatAvailability':
        // The host knows whether GitHub Copilot can take document context.
        // Until it can, the toolbar action stays out of sight.
        setToolbarCopilotVisible(message.available === true);
        break;
      case 'pastePlainText': {
        // Sent by the pastePlainText command (Ctrl/Cmd+Shift+V) with the
        // clipboard's text; VS Code keeps that chord from firing a paste event.
        if (!editor || typeof message.text !== 'string') break;
        if (isFeedbackEditingLocked() || isFocusInOwnField()) break;
        if (message.mode === undefined) {
          // Text that would be read as Markdown on the next load is not
          // inserted yet: the host asks how to paste it and sends it again
          // with a mode.
          if (readsAsMarkdown(editor, message.text)) {
            vscode.postMessage({ type: 'pastePlainText.choose', text: message.text });
          } else {
            insertPlainText(editor, message.text);
          }
        } else if (['plain', 'code', 'markdown'].includes(message.mode)) {
          insertPlainText(editor, message.text, message.mode);
        }
        break;
      }
      case 'toggleTocOutlineView':
        // Sent by the toggleTocOutlineView command; same path as the toolbar button.
        window.dispatchEvent(new CustomEvent('toggleTocOutline'));
        break;
      case 'navigateToHeading': {
        if (!editor) return;
        const pos = message.pos as number;
        scrollToHeading(editor, pos);
        break;
      }
      case 'fileSearchResults': {
        import('./features/linkDialog').then(({ handleFileSearchResults }) => {
          const results = message.results as Array<{ filename: string; path: string }>;
          const requestId = message.requestId as number;
          handleFileSearchResults(results, requestId);
        });
        break;
      }
      default:
        console.warn('[MD4H] Unknown message type:', message.type);
    }

    if (feedbackDelivery) {
      const appliedSession = feedbackReviewController?.getSession();
      postFeedbackDeliveryAcknowledgement(
        feedbackDelivery,
        appliedSession?.sessionId === feedbackDelivery.sessionEpoch
          ? { kind: 'applied', value: { messageType: 'feedback.started' } }
          : { kind: 'rejected', code: 'renderer-not-ready' }
      );
    }
  } catch (error) {
    console.error('[MD4H] Error handling message:', error);
    if (feedbackDelivery) {
      postFeedbackDeliveryAcknowledgement(feedbackDelivery, {
        kind: 'rejected',
        code: 'renderer-apply-failed',
      });
    }
  }
});

function postFeedbackDeliveryAcknowledgement(
  delivery: FeedbackStartedDelivery,
  outcome:
    | { readonly kind: 'applied'; readonly value: { readonly messageType: 'feedback.started' } }
    | { readonly kind: 'rejected'; readonly code: string }
): void {
  vscode.postMessage({
    type: 'feedback.delivery.ack',
    protocolVersion: FEEDBACK_DELIVERY_PROTOCOL_VERSION,
    messageId: delivery.messageId,
    operationEpoch: delivery.operationEpoch,
    sessionEpoch: delivery.sessionEpoch,
    stageRevision: delivery.stageRevision,
    outcome,
  });
}

function postFeedbackDeliveryStatus(
  query: FeedbackDeliveryStatusQuery,
  status: FeedbackDeliveryApplicationStatus
): void {
  vscode.postMessage({
    type: 'feedback.delivery.status.response',
    protocolVersion: FEEDBACK_DELIVERY_PROTOCOL_VERSION,
    messageId: query.messageId,
    operationEpoch: query.operationEpoch,
    sessionEpoch: query.sessionEpoch,
    stageRevision: query.stageRevision,
    status,
  });
}

/**
 * Update editor content from document with cursor preservation
 */
function updateEditorContent(markdown: string, hasFrontmatter?: boolean): boolean {
  if (!editor) {
    console.error('[MD4H] Editor not initialized');
    return false;
  }

  try {
    // Hash-based deduplication: skip if this is content we just sent
    const incomingHash = hashString(markdown);
    if (incomingHash === lastSentContentHash && !allowNextHostSyncDespiteEchoHash) {
      // Also check timestamp to allow legitimate identical content after a delay
      const timeSinceLastSend = Date.now() - lastSentTimestamp;
      if (timeSinceLastSend < SYNC_ECHO_TIMEOUT_MS) {
        console.log('[MD4H] Ignoring update (matches content we just sent)');
        return false;
      }
    }
    allowNextHostSyncDespiteEchoHash = false;

    // Don't update if user edited recently to prevent cursor jumping (m3)
    const timeSinceLastEdit = Date.now() - lastUserEditTime;
    if (timeSinceLastEdit < RECENT_EDIT_THRESHOLD_MS && !allowNextHostSyncDespiteRecentEdit) {
      console.log(`[MD4H] Skipping update - user recently edited (${timeSinceLastEdit}ms ago)`);
      hostContentDeferred = true;
      requestHostReconciliation();
      return false;
    }
    allowNextHostSyncDespiteRecentEdit = false;

    isUpdating = true;

    const startTime = performance.now();
    const docSize = markdown.length;

    console.log(`[MD4H] Updating content (${docSize} chars)...`);

    // Skip if content is already in sync
    const currentMarkdown = getEditorMarkdownForSync(editor, blankLineMode);
    const previouslyHadFrontmatter = editor.state.doc.firstChild?.attrs?.frontmatter === true;
    if (
      currentMarkdown === markdown &&
      (hasFrontmatter === undefined || hasFrontmatter === previouslyHadFrontmatter)
    ) {
      console.log('[MD4H] Update skipped (content unchanged)');
      return true;
    }

    // Save cursor position
    const { from, to } = editor.state.selection;
    console.log(`[MD4H] Saving cursor position: ${from}-${to}`);

    // Set content
    // A replacement the editor rejects leaves the guard off until the host's
    // reconciliation loads content again.
    sourceLossGuard?.beforeLoad();
    const setContentResult = setMarkdownContentPreservingSource(editor, markdown, {
      hasFrontmatter: hasFrontmatter ?? previouslyHadFrontmatter,
    });
    if (setContentResult !== false) sourceLossGuard?.documentLoaded(markdown);
    if (setContentResult === false) {
      console.error('[MD4H] Editor rejected host content replacement');
      hostContentDeferred = true;
      requestHostReconciliation();
      return false;
    }

    // Restore cursor position
    try {
      editor.commands.setTextSelection({ from, to });
      console.log(`[MD4H] Restored cursor position: ${from}-${to}`);
    } catch {
      console.warn('[MD4H] Could not restore exact cursor position, using safe position');
      // If exact position fails, move to end of document
      const endPos = editor.state.doc.content.size;
      editor.commands.setTextSelection(Math.min(from, endPos));
    }

    pushOutlineUpdate();

    const duration = performance.now() - startTime;
    console.log(`[MD4H] Content updated in ${duration.toFixed(2)}ms`);

    if (duration > 1000) {
      console.warn(`[MD4H] Slow update: ${duration.toFixed(2)}ms for ${docSize} chars`);
    }
    return true;
  } catch (error) {
    console.error('[MD4H] Error updating content:', error);
    console.error('[MD4H] Document size:', markdown.length, 'chars');
    hostContentDeferred = true;
    requestHostReconciliation();
    return false;
  } finally {
    isUpdating = false;
  }
}

/** Apply host-authoritative content, optionally bypassing ordinary echo guards. */
function updateEditorContentFromHost(
  markdown: string,
  force = false,
  hasFrontmatter?: boolean
): boolean {
  const peerController = feedbackPeerLockController;
  const peerLocked = peerController?.isLocked() === true;
  if (force || peerLocked) {
    // A sibling may flush the exact content that this split most recently
    // attempted to send, or a just-closed owner may still show its frozen
    // snapshot. The explicit host payload is authoritative in both cases.
    allowNextHostSyncDespiteEchoHash = true;
    allowNextHostSyncDespiteRecentEdit = true;
  }
  if (peerLocked && peerController) {
    return peerController.runHostUpdate(() => updateEditorContent(markdown, hasFrontmatter));
  }
  return updateEditorContent(markdown, hasFrontmatter);
}

/**
 * Answer this view's forced-replay request without discarding typing the host
 * has not accepted. The view keeps its content and resends it on the replayed
 * version. When a visible host change was deferred while the user typed, that
 * resend replaces it, so the host is asked to surface the conflict first.
 * After a hard rejection the replay is applied instead, because a resend would
 * be rejected again.
 *
 * @returns true when local edits were rebased and the replay must not be applied
 */
function rebaseUnacceptedLocalEdits(documentVersion: unknown): boolean {
  if (
    !hostReconciliationPending ||
    localEditHardRejected ||
    isFeedbackEditingLocked() ||
    !Number.isSafeInteger(documentVersion) ||
    (documentVersion as number) < 0 ||
    !(localEditRejected || documentSyncController?.hasPendingSync())
  ) {
    return false;
  }
  if (hostContentDeferred) {
    vscode.postMessage({
      type: 'document.sync.conflict',
      protocolVersion: DOCUMENT_SYNC_PROTOCOL_VERSION,
      viewGeneration,
      documentVersion,
    });
  }
  documentSyncController?.acceptAuthoritativeState();
  acceptedDocumentVersion = documentVersion as number;
  hostReconciliationPending = false;
  localEditRejected = false;
  hostContentDeferred = false;
  // The retry budget is kept: if this resend is rejected again, the next
  // replay request still counts toward the out-of-sync limit.
  debouncedUpdate();
  documentSyncController?.flush();
  return true;
}

/** Apply a peer barrier snapshot and advance the renderer's document lineage. */
function applyFeedbackPeerAuthoritativeContent(markdown: string, documentVersion: number): boolean {
  if (!updateEditorContentFromHost(markdown, true)) return false;
  documentSyncController?.acceptAuthoritativeState();
  resetHostReconciliation();
  acceptedDocumentVersion = documentVersion;
  return true;
}

/**
 * Detect whether paste is happening inside a code-oriented context.
 * `editor.isActive('codeBlock')` can be false in some node-selection/focus states
 * even though the visible target is a code block (e.g., HTML block UI).
 */
function isCodeContextForPaste(editorInstance: Editor, event: ClipboardEvent): boolean {
  if (editorInstance.isActive('codeBlock')) {
    return true;
  }

  const selection = editorInstance.state.selection as {
    node?: { type?: { name?: string } };
    $from?: { parent?: { type?: { name?: string } } };
    $anchor?: { parent?: { type?: { name?: string } } };
  };

  if (selection?.node?.type?.name === 'codeBlock') {
    return true;
  }

  if (selection?.$from?.parent?.type?.name === 'codeBlock') {
    return true;
  }

  if (selection?.$anchor?.parent?.type?.name === 'codeBlock') {
    return true;
  }

  const target = event.target as HTMLElement | null;
  if (target?.closest('pre.code-block-highlighted')) {
    return true;
  }

  const domSelection = window.getSelection?.();
  const anchorNode = domSelection?.anchorNode;
  const anchorElement =
    anchorNode instanceof HTMLElement ? anchorNode : (anchorNode?.parentElement ?? null);
  if (anchorElement?.closest('pre.code-block-highlighted')) {
    return true;
  }

  return false;
}

function insertRawCodeText(editorInstance: Editor, text: string): void {
  editorInstance.commands.insertContent({
    type: 'text',
    text,
  });
}

// Initialize when DOM is ready and content is available
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    isDomReady = true;
    signalReady();

    if (!editor && pendingInitialContent !== null) {
      initializeEditor(pendingInitialContent, pendingInitialFrontmatter);
      pendingInitialContent = null;
    }
  });
} else {
  isDomReady = true;
  signalReady();
  if (!editor && pendingInitialContent !== null) {
    initializeEditor(pendingInitialContent, pendingInitialFrontmatter);
    pendingInitialContent = null;
  }
}

// Handle custom event for TOC toggle from toolbar button
window.addEventListener('toggleTocOutline', () => {
  if (editor) {
    toggleTocOverlay(editor);
    updateToolbarStates();
  }
});

/**
 * Close transient editing surfaces without moving Feedback's invoking focus or scroll.
 * A focused More menu hands focus back to its More button, as Escape does.
 */
function closeIncompatibleFeedbackSurfaces(): void {
  if (editor && isSearchVisible()) {
    hideSearchOverlay(editor, false);
  }
  if (editor && isTocVisible()) {
    hideTocOverlay(editor, false);
  }
  const auditClose = document.querySelector<HTMLButtonElement>(
    '.audit-overlay.visible .audit-overlay-close'
  );
  auditClose?.click();
  if (editor && !editor.isDestroyed) {
    void import('./features/auditDocument')
      .then(({ auditPluginKey }) => {
        if (editor && !editor.isDestroyed) {
          editor.view.dispatch(editor.state.tr.setMeta(auditPluginKey, []));
        }
      })
      .catch(error => console.error('[MD4H] Failed to clear audit decorations:', error));
  }
  // Genuine dialogs keep their unfinished input; the review controller redirects
  // Start to that dialog instead of implicitly activating its Cancel action.
  document.querySelectorAll<HTMLElement>('.image-context-menu').forEach(menu => {
    menu.style.display = 'none';
  });
  document.querySelectorAll<HTMLElement>('.image-menu-button').forEach(button => {
    button.setAttribute('aria-expanded', 'false');
  });
  document
    .querySelectorAll<HTMLElement>('.mermaid-wrapper.highlighted, .md4h-math-block.highlighted')
    .forEach(node => node.classList.remove('highlighted'));
  document
    .querySelectorAll<HTMLElement>(
      '.image-caret-before, .image-caret-after, .image-caret-selected, .image-pending-delete'
    )
    .forEach(node => {
      node.classList.remove(
        'image-caret-before',
        'image-caret-after',
        'image-caret-selected',
        'image-pending-delete'
      );
    });
  document
    .querySelectorAll<HTMLElement>('.mermaid-tooltip, .md4h-math-block-tooltip')
    .forEach(tooltip => {
      tooltip.style.display = 'none';
    });
  document.querySelectorAll<HTMLElement>('.toolbar-dropdown-menu').forEach(menu => {
    menu.style.display = 'none';
  });
  // The More menu exists only during a session, where Start is a no-op.
  // Removing its focused menuitem would otherwise leave focus on BODY.
  closeFeedbackMoreMenu?.(Boolean(document.activeElement?.closest('.feedback-more-menu')));
}

function showFeedbackMoreMenu(): void {
  closeFeedbackMoreMenu?.(false);
  if (!feedbackReviewController?.getSession()) return;

  const trigger = document.querySelector<HTMLButtonElement>('[data-feedback-more]');

  const menu = document.createElement('div');
  menu.className = 'feedback-more-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', l10n.t('More feedback actions'));
  trigger?.setAttribute('aria-expanded', 'true');
  const actions: Array<{ label: string; action: () => void }> = [
    {
      label: l10n.t('Reveal feedback file'),
      action: () => feedbackReviewController?.reveal(),
    },
    {
      label: l10n.t('Copy diagnostics'),
      action: () => feedbackReviewController?.copyDiagnostics(),
    },
  ];
  for (const action of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'feedback-more-item';
    button.setAttribute('role', 'menuitem');
    button.textContent = action.label;
    button.addEventListener('click', () => {
      closeFeedbackMoreMenu?.(true);
      action.action();
    });
    menu.append(button);
  }
  const menuHost = getFeedbackToolbarMenuHost(trigger, formattingToolbar);
  menuHost.append(menu);
  menu.querySelector<HTMLButtonElement>('button')?.focus();

  const closeFromPointer = (event: Event): void => {
    if (
      event.target instanceof Node &&
      (menu.contains(event.target) || trigger?.contains(event.target))
    ) {
      return;
    }
    closeFeedbackMoreMenu?.(false);
  };
  // A Feedback toolbar re-render replaces the menu host without calling close.
  // It also removes the focused menuitem, so give focus to the new More button
  // unless the re-render already moved it elsewhere.
  const rerenderObserver = new MutationObserver(() => {
    if (menu.isConnected) return;
    const focusLost = !document.activeElement || document.activeElement === document.body;
    close(false);
    if (focusLost) document.querySelector<HTMLButtonElement>('[data-feedback-more]')?.focus();
  });
  const close = (restoreFocus: boolean): void => {
    rerenderObserver.disconnect();
    menu.remove();
    trigger?.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', closeFromPointer, true);
    closeFeedbackMoreMenu = null;
    // Returning focus to the sticky toolbar must not move the reading position.
    if (restoreFocus && trigger?.isConnected) trigger.focus({ preventScroll: true });
  };
  closeFeedbackMoreMenu = close;
  rerenderObserver.observe(menuHost.closest('.formatting-toolbar') ?? menuHost, {
    childList: true,
    subtree: true,
  });
  menu.addEventListener('keydown', event => {
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % items.length;
    else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = items.length - 1;
    else if (event.key === 'Tab') close(false);
    if (nextIndex !== null) {
      event.preventDefault();
      items[nextIndex]?.focus();
    }
  });
  window.setTimeout(() => {
    // The menu can close before this deferred registration runs.
    if (closeFeedbackMoreMenu === close) {
      document.addEventListener('pointerdown', closeFromPointer, true);
    }
  }, 0);
}

window.addEventListener('feedbackStartRequested', () => {
  if (feedbackPeerLockController?.isLocked()) {
    announcePeerFeedbackLock();
    return;
  }
  closeIncompatibleFeedbackSurfaces();
  feedbackReviewController?.start();
});

window.addEventListener('feedbackResumeRequested', closeIncompatibleFeedbackSurfaces);

window.addEventListener('feedbackFinishRequested', () => {
  feedbackReviewController?.finish();
});

window.addEventListener('feedbackCommentsToggleRequested', () => {
  feedbackReviewController?.toggleComments();
});

window.addEventListener('feedbackDiscardRequested', () => {
  feedbackReviewController?.discard();
});

window.addEventListener('feedbackCaptureRequested', () => {
  if (!editor || !feedbackReviewController) return;
  startFeedbackAreaCapture({
    editor,
    review: feedbackReviewController,
    rasterize: feedbackRasterizer,
  });
});

window.addEventListener('feedbackReplaceScreenshotRequested', event => {
  if (!editor || !feedbackReviewController) return;
  const detail = (event as CustomEvent<{ id?: string; feedback?: string }>).detail;
  if (!detail?.id) return;
  startFeedbackAreaCapture({
    editor,
    review: feedbackReviewController,
    rasterize: feedbackRasterizer,
    replaceId: detail.id,
    initialFeedback: detail.feedback,
  });
});

window.addEventListener('feedbackLocalError', event => {
  const detail = (event as CustomEvent<{ message?: string }>).detail;
  if (!detail?.message) return;
  void import('./features/auditOverlay').then(({ showToast }) => {
    showToast(detail.message ?? l10n.t('Feedback action failed.'), 'info', {
      dedupeKey: 'feedback-local-error',
    });
  });
});

window.addEventListener('feedbackMoreRequested', showFeedbackMoreMenu);

// Handle custom event for document audit from toolbar button
window.addEventListener('auditDocument', async () => {
  if (!editor || isFeedbackEditingLocked()) return;
  console.log('[MD4H] Running document audit...');
  let loadingToast: { id: string; dismiss: (toastId: string) => void } | undefined;
  try {
    const { runAudit, auditPluginKey } = await import('./features/auditDocument');
    const { showAuditOverlay, showToast, dismissToast } = await import('./features/auditOverlay');

    // Clear old decorations
    editor.view.dispatch(editor.state.tr.setMeta(auditPluginKey, []));

    // Show loading toast
    const loadingToastId = showToast(l10n.t('Auditing document...'), 'loading');
    loadingToast = { id: loadingToastId, dismiss: dismissToast };

    const auditEditor = editor;
    const issues = await runAudit(auditEditor);
    console.log('[MD4H] Audit complete, issues found:', issues.length);

    // Feedback may have frozen the document while the async audit was still
    // running. Do not let a stale result reopen chrome or decorations inside
    // the focused review surface.
    if (editor !== auditEditor || auditEditor.isDestroyed || isFeedbackEditingLocked()) return;

    showAuditOverlay(auditEditor, issues);

    // Apply decorations
    if (issues.length > 0) {
      auditEditor.view.dispatch(auditEditor.state.tr.setMeta(auditPluginKey, issues));
    }
  } catch (error) {
    console.error('[MD4H] Audit failed:', error);
  } finally {
    if (loadingToast) {
      loadingToast.dismiss(loadingToast.id);
    }
  }
});

// Handle copy as markdown from toolbar button
window.addEventListener('copyAsMarkdown', () => {
  if (!editor) return;
  copySelectionAsMarkdown(editor);
});

// Copy Reference for AI, from the command or the toolbar button. The view says
// where the selection is; the host reads the line numbers from the saved file,
// writes the clipboard and replies with the text for the toast.
window.addEventListener('copyReferenceForAi', () => {
  if (!editor) return;
  try {
    vscode.postMessage({
      type: 'copyReferenceForAi',
      selection: describeAiReferenceSelection(editor.state),
      blocks: enumerateCanonicalFeedbackBlocks(editor),
    });
  } catch (error) {
    console.error('[MD4H] Copy Reference for AI failed:', error);
    void import('./features/auditOverlay').then(({ showToast }) => {
      showToast(l10n.t('Could not copy a reference for AI.'), 'info');
    });
  }
});

// Add the selected lines to GitHub Copilot, from the toolbar button. The view
// says where the selection is exactly as for the AI reference; the host saves,
// resolves the lines and hands each press its own context to the chat.
window.addEventListener('addToCopilot', () => {
  if (!editor) return;
  try {
    vscode.postMessage({
      type: 'addToCopilot',
      selection: describeAiReferenceSelection(editor.state),
      blocks: enumerateCanonicalFeedbackBlocks(editor),
    });
  } catch (error) {
    console.error('[MD4H] Add to GitHub Copilot failed:', error);
    void import('./features/auditOverlay').then(({ showToast }) => {
      showToast(l10n.t('Could not add the selection to GitHub Copilot.'), 'info');
    });
  }
});

function showAskAiToast(text: string): void {
  void import('./features/auditOverlay').then(({ showToast }) => {
    showToast(text, 'info', { dedupeKey: 'ask-ai' });
  });
}

// Ask an AI, from a command or the table menu. The host puts the quote in the
// chat; nothing is sent until the user sends it.
window.addEventListener('askAi', (event: Event) => {
  if (!editor) return;
  try {
    const target: unknown = (event as CustomEvent).detail?.target;
    const request = buildAskAiRequest(editor, isAskAiTarget(target) ? target : undefined);
    if (request) {
      vscode.postMessage(request);
    } else {
      showAskAiToast(l10n.t('Select some text first.'));
    }
  } catch (error) {
    console.error('[MD4H] Ask AI failed:', error);
    showAskAiToast(l10n.t('Could not send the selection to the AI chat.'));
  }
});

// Handle insert-math from toolbar buttons
window.addEventListener('insertMath', (event: Event) => {
  if (!editor) return;
  const detail = (event as CustomEvent).detail as { mode?: 'inline' | 'block' } | undefined;
  const mode = detail?.mode === 'inline' ? 'inline' : 'block';
  if (!enableMath) {
    void import('./features/auditOverlay').then(({ showToast }) => {
      showToast(
        l10n.t(
          'Math rendering is disabled. Enable "{0}" in settings.',
          'markdownForHumans.enableMath'
        ),
        'info'
      );
    });
    return;
  }
  void insertAndEditMath(editor, mode);
});

// Handle open source view from toolbar button
window.addEventListener('openSourceView', () => {
  if (isFeedbackEditingLocked()) return;
  console.log('[MD4H] Opening source view...');
  vscode.postMessage({ type: 'openSourceView' });
});

// Handle settings button from toolbar -> open VS Code settings UI
window.addEventListener('openExtensionSettings', () => {
  vscode.postMessage({ type: 'openExtensionSettings' });
});

// Zoom: applies zoom level from markdownForHumans.zoom setting (percentage, 100 = default).
// We use a CSS calc() expression so the override stays live — if the user later changes
// their VS Code editor font size, --md-base-size-override recomputes automatically
// instead of being locked to the pixel value captured at call time.
// --md-editor-font-size is set only by the markdownForHumans.font.useEditorFont opt-in,
// so zoom scales the same base size the stylesheet uses.
function applyZoomLevel(percent: number) {
  const clamped = Math.max(50, Math.min(200, percent));
  if (clamped === 100) {
    document.documentElement.style.removeProperty('--md-base-size-override');
  } else {
    document.documentElement.style.setProperty(
      '--md-base-size-override',
      `calc(var(--md-editor-font-size, var(--vscode-editor-font-size, 14px)) * ${clamped / 100})`
    );
  }
}
const FORMATTING_SHORTCUT_KEYS = [
  'b', // Bold
  'i', // Italic
  'u', // Underline (some editors)
];

/**
 * Whether a Cmd/Ctrl+B/I/U keydown should be captured here (and its
 * propagation to VS Code stopped) so TipTap can handle it natively, per the
 * `markdownForHumans.formattingShortcuts.enabled` setting.
 */
function shouldInterceptFormattingShortcut(
  key: string,
  isMod: boolean,
  formattingShortcutsEnabled: boolean
): boolean {
  return (
    isMod && formattingShortcutsEnabled && FORMATTING_SHORTCUT_KEYS.includes(key.toLowerCase())
  );
}

/**
 * Whether a Cmd/Ctrl+B/I/U keydown must be swallowed inside TipTap (via
 * `editorProps.handleKeyDown`) because formatting shortcuts are disabled.
 * TipTap's StarterKit registers its own Mod-b/i/u keymaps that fire whenever
 * the editor has focus; without this gate, disabling the setting lets the
 * chord reach VS Code but STILL applies formatting, so both actions run.
 */
function shouldSuppressFormattingShortcut(
  key: string,
  isMod: boolean,
  formattingShortcutsEnabled: boolean
): boolean {
  return (
    isMod && !formattingShortcutsEnabled && FORMATTING_SHORTCUT_KEYS.includes(key.toLowerCase())
  );
}

/**
 * Applies paragraph spacing, zoom and reader typography settings from an
 * incoming message. Called from both the `update` and `settingsUpdate`
 * handlers, so a configuration change applies without reopening the file.
 * A message without a field leaves that setting as it is.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyEditorSettings(message: Record<string, any>) {
  if (
    isFrontmatterStyle(message.frontmatterStyle) &&
    message.frontmatterStyle !== frontmatterStyle
  ) {
    frontmatterStyle = message.frontmatterStyle;
    if (editor) {
      editor.view.dispatch(editor.state.tr.setMeta(frontmatterKey, { style: frontmatterStyle }));
    }
  }
  if (typeof message.paragraphSpacingBefore === 'number') {
    document.documentElement.style.setProperty(
      '--md-paragraph-spacing-before',
      `${message.paragraphSpacingBefore}pt`
    );
  }
  if (typeof message.paragraphSpacingAfter === 'number') {
    document.documentElement.style.setProperty(
      '--md-paragraph-spacing-after',
      `${message.paragraphSpacingAfter}pt`
    );
  }
  if (typeof message.zoom === 'number') {
    applyZoomLevel(message.zoom);
  }
  if (message.typography !== undefined) {
    applyTypographySettings(document.documentElement, message.typography);
  }
  if (typeof message.formattingShortcutsEnabled === 'boolean') {
    formattingShortcutsEnabled = message.formattingShortcutsEnabled;
  }
}

// Handle export document from toolbar button
window.addEventListener('exportDocument', async (event: Event) => {
  if (!editor) return;

  const customEvent = event as CustomEvent;
  const format = customEvent.detail?.format || 'pdf';

  console.log(`[MD4H] Exporting document as ${format}...`);

  try {
    // Collect content and convert Mermaid to PNG
    const exportData = await collectExportContent(editor);
    const title = getDocumentTitle(editor);

    // Send to extension for export
    vscode.postMessage({
      type: 'exportDocument',
      format,
      html: exportData.html,
      mermaidImages: exportData.mermaidImages,
      title,
    });
  } catch (error) {
    console.error('[MD4H] Export failed:', error);
    vscode.postMessage({
      type: 'showError',
      message: l10n.t('Failed to prepare document for export. See console for details.'),
    });
  }
});

const MODAL_OVERLAY_SELECTOR =
  '.math-editor-overlay, [data-md4h-modal], .feedback-annotation-dialog';

/**
 * Returns true when the event originated inside (or focus is currently inside)
 * a modal that owns its own keyboard/clipboard handling — currently the math
 * editor overlay. The document-level handlers below must opt out for these
 * events so Ctrl+Z / Ctrl+V / etc. stay scoped to the modal.
 */
function isEventInsideModalOverlay(event: Event): boolean {
  const target = event.target;
  if (target instanceof Element && target.closest(MODAL_OVERLAY_SELECTOR)) return true;
  const active = document.activeElement;
  if (active instanceof Element && active.closest(MODAL_OVERLAY_SELECTOR)) return true;
  return false;
}

/**
 * Whether a paste event is aimed at the document (TipTap's contenteditable)
 * rather than at an overlay input such as the Cmd/Ctrl+F search box or the
 * link dialog. The document-level capture handler below must leave those
 * pastes alone: a null target is treated as editor-bound for backwards
 * compatibility with synthetic events.
 */
function isPasteTargetedAtEditor(target: EventTarget | null): boolean {
  if (!editor || !target) return true;
  const editorDom = editor.view?.dom as Node | undefined;
  if (!editorDom || typeof editorDom.contains !== 'function') return true;
  const node = target as Node;
  if (typeof node.nodeType !== 'number') return true;
  return editorDom.contains(node);
}

/**
 * Whether keyboard focus is in a field of its own rather than in the document:
 * a modal, the search box, the link dialog. A paste that arrives as a host
 * command has no event target, so this stands in for the target check above.
 */
function isFocusInOwnField(): boolean {
  const active = document.activeElement;
  if (!active || typeof active.closest !== 'function') return false;
  if (active.closest(MODAL_OVERLAY_SELECTOR)) return true;
  return Boolean(active.closest('input, textarea, select')) && !isPasteTargetedAtEditor(active);
}

// Handle paste - convert markdown to HTML for proper TipTap rendering
// Must use capture phase to intercept BEFORE TipTap's default handling
document.addEventListener(
  'paste',
  (event: ClipboardEvent) => {
    if (!editor) return;
    // When the math editor modal is open and the user pastes into it, leave
    // the event entirely alone so the textarea's native paste runs.
    if (isEventInsideModalOverlay(event)) return;

    // Pastes into overlay inputs (search, link dialog) must reach that input:
    // rerouting them here inserted clipboard HTML/markdown into the document
    // instead of the focused field.
    if (!isPasteTargetedAtEditor(event.target)) return;
    if (isFeedbackEditingLocked()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    const clipboardData = event.clipboardData;
    if (!clipboardData) return;

    // If cursor is inside a code block, handle specially
    if (isCodeContextForPaste(editor, event)) {
      event.preventDefault();
      event.stopPropagation();

      const plainText = clipboardData.getData('text/plain') || '';

      // Check if pasted content is a fenced code block
      const fenced = parseFencedCode(plainText);
      const codeToInsert = fenced ? fenced.content : plainText;

      // Insert as a text node to prevent TipTap from parsing HTML/markdown inside code blocks.
      insertRawCodeText(editor, codeToInsert);
      return;
    }

    const result = processPasteContent(clipboardData);

    // Images handled by imageDragDrop - don't interfere
    if (result.isImage) {
      return;
    }

    // If we need to convert content (rich HTML or markdown), intercept early
    if (result.wasConverted && result.content && result.isHtml) {
      event.preventDefault();
      event.stopPropagation();
      // Insert HTML - TipTap parses it into proper nodes (tables, lists, etc.)
      editor.commands.insertContent(result.content);
    }
    // Otherwise: default paste behavior for plain text
  },
  true // Capture phase - runs BEFORE TipTap's handlers
);

// Global error handler
window.addEventListener('error', event => {
  console.error('[MD4H] Uncaught error:', describeUncaughtError(event));
});

window.addEventListener('unhandledrejection', event => {
  console.error('[MD4H] Unhandled promise rejection:', event.reason);
});

// Testing hooks (not used in production UI)
export const __testing = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setMockEditor(mockEditor: any) {
    editor = mockEditor;
  },
  setSourceLossGuardForTests(guard: SourceLossGuard | null) {
    sourceLossGuard = guard;
  },
  setFeedbackReviewControllerForTests(controller: FeedbackReviewController | null) {
    feedbackReviewController = controller;
  },
  setFeedbackPeerLockControllerForTests(controller: FeedbackPeerLockController | null) {
    feedbackPeerLockController = controller;
  },
  setFeedbackControllerReadyRequestForTests(requestId: string | null) {
    feedbackControllerReadyRequestId = requestId;
  },
  signalFeedbackControllerReadyForTests() {
    signalFeedbackControllerReady();
  },
  updateEditorContentForTests(markdown: string, force = false) {
    return updateEditorContentFromHost(markdown, force);
  },
  trackSentContentForTests(content: string) {
    trackSentContent(content);
  },
  getLastSentContentHash() {
    return lastSentContentHash;
  },
  resetSyncState() {
    lastSentContentHash = null;
    lastSentTimestamp = 0;
    resetHostReconciliation();
  },
  isCodeContextForPasteForTests(event: ClipboardEvent) {
    if (!editor) return false;
    return isCodeContextForPaste(editor, event);
  },
  insertRawCodeTextForTests(text: string) {
    if (!editor) return;
    insertRawCodeText(editor, text);
  },
  queueDebouncedUpdateForTests(_markdown?: string) {
    debouncedUpdate();
  },
  immediateUpdateForTests() {
    immediateUpdate();
  },
  flushRichViewBeforeTeardownForTests() {
    flushRichViewBeforeTeardown();
  },
  getDocumentSyncIdentityForTests() {
    return { viewGeneration, localRevision: localDocumentRevision, acceptedDocumentVersion };
  },
  markRecentUserEditForTests() {
    lastUserEditTime = Date.now();
  },
  openLinkDialogForTests(editorInstance: Editor) {
    return openLinkDialogWhenEditable(editorInstance);
  },
  insertAndEditMathForTests(editorInstance: Editor, mode: 'inline' | 'block') {
    return insertAndEditMath(editorInstance, mode);
  },
  isPlainFindShortcutForTests(event: {
    key: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    shiftKey?: boolean;
    altKey?: boolean;
  }) {
    return isPlainFindShortcut({
      key: event.key,
      ctrlKey: Boolean(event.ctrlKey),
      metaKey: Boolean(event.metaKey),
      shiftKey: Boolean(event.shiftKey),
      altKey: Boolean(event.altKey),
    });
  },
  isFormattingShortcutsEnabledForTests() {
    return formattingShortcutsEnabled;
  },
  shouldInterceptFormattingShortcutForTests(key: string, isMod: boolean) {
    return shouldInterceptFormattingShortcut(key, isMod, formattingShortcutsEnabled);
  },
  shouldSuppressFormattingShortcutForTests(key: string, isMod: boolean) {
    return shouldSuppressFormattingShortcut(key, isMod, formattingShortcutsEnabled);
  },
  isPasteTargetedAtEditorForTests(target: EventTarget | null) {
    return isPasteTargetedAtEditor(target);
  },
};
