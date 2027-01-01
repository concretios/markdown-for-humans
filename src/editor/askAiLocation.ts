/**
 * Copyright (c) 2025-2026 Concret.io
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file askAiLocation.ts - Exact characters of a selection in the Markdown file
 * @description The rich view shows text without its Markdown signs and does not
 *              remember where each character came from. This reads the block in
 *              the file again, walks over its signs, and pairs every shown
 *              character with its place. The whole block must match what the
 *              view shows; otherwise there is no location, never a guess.
 */

import MarkdownIt from 'markdown-it';
import {
  SHOWN_OBJECT,
  shownCharacters,
  type AskAiPlacePoint,
  type AskAiRequest,
} from '../shared/askAiProtocol';
import { resolveAiReferenceBlockLines, type AiReferenceLineRange } from './aiReference';
import { collectMarkdownReferences } from './feedbackSnapshotService';

type Token = ReturnType<MarkdownIt['parse']>[number];
type InlineRule = Parameters<MarkdownIt['inline']['ruler']['at']>[1];

/** A place in the file: 1-based line, 0-based character. An emoji code point is one character. */
export interface AskAiPosition {
  line: number;
  character: number;
}

/** The selected piece of the file. `end` is the first character after it. */
export interface AskAiLocation {
  start: AskAiPosition;
  end: AskAiPosition;
  /** The file's own text between the two, line breaks as `\n`. */
  text: string;
}

const HTML_PIECE =
  /<!--[\s\S]*?-->|<\/?([a-z][\w-]*)(?:[^>"']|"[^"]*"|'[^']*')*>|&#?\w+;|[^<&]+|[<&]/gi;
/** Same rule as the editor's inlineMath extension. */
const INLINE_MATH = /\$(?![\s$])(?:\\.|[^$\n])+?(?<!\s)\$(?!\d)/y;
// Forms the editor reads as links and images, but markdown-it reads as text.
const LOOSE_IMAGE = /!\[[^\]\n]*\]\([^)\n]*\)/y;
const LOOSE_LINK_END = /\]\([^)\n]*\)/y;
const FRONTMATTER = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?=\n|$)/;
/** Shown by the editor as a check box or as the alert's title. */
const HIDDEN_PREFIX = /^\[(?:[ xX]|!\w+)\](?=\s|$)/;

/**
 * A parser whose tokens say where they end, in `meta.end`. Its own text joining
 * is off because it hides how escaped characters were written.
 */
function createParser(): MarkdownIt {
  const parser = new MarkdownIt({ html: true });
  parser.core.ruler.disable('text_join');
  for (const name of ['link', 'image', 'autolink', 'backticks']) {
    const single = new MarkdownIt();
    single.inline.ruler.enableOnly([name]);
    const rule = single.inline.ruler.getRules('')[0] as InlineRule;
    parser.inline.ruler.at(name, (state, silent) => {
      const count = state.tokens.length;
      if (!rule(state, silent)) return false;
      const last = state.tokens[state.tokens.length - 1];
      if (!silent && state.tokens.length > count) last.meta = { end: state.pos };
      return true;
    });
  }
  parser.inline.ruler.before('escape', 'inline_math', (state, silent) => {
    INLINE_MATH.lastIndex = state.pos;
    const raw = state.env.hasObjects ? INLINE_MATH.exec(state.src)?.[0] : undefined;
    if (!raw) return false;
    if (!silent) state.push('inline_math', '', 0).content = raw;
    state.pos += raw.length;
    return true;
  });
  return parser;
}

const parser = createParser();

/** The text does not match what the view shows. */
class Mismatch extends Error {}

/** A pair of signs, such as `**`, around the shown characters `first` up to `last`. */
interface Wrap {
  from: number;
  to: number;
  first: number;
  last: number;
}

/** Where a piece of parsed text sits in the source: one offset per character, plus the end. */
type Offsets = readonly number[];

/** Pairs every shown character of a block or document with its place in the source. */
class SourceMatcher {
  /** Source range of each shown character. */
  readonly from: number[] = [];
  readonly to: number[] = [];
  readonly wraps: Wrap[] = [];
  private readonly open: Array<{ key: string; from: number; first: number }> = [];
  private readonly lineStarts: number[] = [0];
  private readonly lines: string[];

  constructor(
    private readonly source: string,
    private readonly shown: string
  ) {
    this.lines = source.split('\n');
    for (const line of this.lines) {
      this.lineStarts.push(this.lineStarts[this.lineStarts.length - 1] + line.length + 1);
    }
  }

  match(references: object | undefined): void {
    if (shownCharacters(this.source) === this.shown) {
      // Code, frontmatter and plain text: every character is shown.
      this.literal(this.source, 0);
    } else if (this.shown === SHOWN_OBJECT && /^\s*\$\$/.test(this.source)) {
      this.object(0, this.source.length);
    } else {
      const env = { references, hasObjects: this.shown.includes(SHOWN_OBJECT) };
      const frontmatter = FRONTMATTER.exec(this.source)?.[0] ?? '';
      const isShown = frontmatter !== '' && this.shown.startsWith(shownCharacters(frontmatter));
      if (isShown) this.literal(frontmatter, 0);
      // Keep the line count, so that every token still names its own lines.
      const body = isShown ? this.source.replace(frontmatter, () => '\n\n') : this.source;
      this.blocks(parser.parse(body, env));
    }
    if (this.from.length !== this.shown.length) throw new Mismatch();
  }

  private next(): string | undefined {
    return this.shown[this.from.length];
  }

  /** Take `text` as shown by the source range, if the view shows it here. */
  private take(text: string, from: number, to: number): boolean {
    const characters = shownCharacters(text);
    if (!this.shown.startsWith(characters, this.from.length)) return false;
    for (let i = 0; i < characters.length; i++) {
      this.from.push(from);
      this.to.push(to);
    }
    return true;
  }

  /** Text shown exactly as written, starting at a source offset. */
  private literal(text: string, start: number): void {
    for (let i = 0; i < text.length; i++) {
      if (!this.take(text[i], start + i, start + i + 1)) throw new Mismatch();
    }
  }

  /** An image, formula or other object, shown in place of its whole source. */
  private object(from: number, to: number): void {
    const raw = this.source.slice(from, to);
    const start = from + raw.length - raw.trimStart().length;
    if (!this.take(SHOWN_OBJECT, start, from + raw.trimEnd().length)) throw new Mismatch();
  }

  private openWrap(key: string, from: number): void {
    this.open.push({ key, from, first: this.from.length });
  }

  private closeWrap(key: string, to: number): void {
    for (let i = this.open.length - 1; i >= 0; i--) {
      if (this.open[i].key !== key) continue;
      const { from, first } = this.open[i];
      this.open.length = i;
      if (this.from.length > first) this.wraps.push({ from, to, first, last: this.from.length });
      return;
    }
  }

  private blocks(tokens: readonly Token[]): void {
    let opener: Token | undefined;
    let row = 0;
    let line = 0;
    for (const token of tokens) {
      const [firstLine, endLine] = token.map ?? [0, 0];
      if (token.level === 0 && token.map) {
        this.unparsed(line, firstLine);
        line = endLine;
      }
      switch (token.type) {
        case 'heading_open':
        case 'paragraph_open':
        case 'th_open':
        case 'td_open':
          opener = token;
          break;
        case 'tr_open': {
          const prefix = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)*/.exec(this.lines[firstLine] ?? '');
          row = this.lineStarts[firstLine] + (prefix?.[0].length ?? 0);
          break;
        }
        case 'inline':
          if (opener?.tag === 'th' || opener?.tag === 'td') {
            row = this.cell(token, row);
          } else if (opener?.markup.startsWith('#')) {
            const raw = this.lines[firstLine];
            const signs = raw.indexOf('#') + opener.markup.length;
            const start = raw.indexOf(token.content, signs);
            if (start < 0) throw new Mismatch();
            this.inline(token, this.offsets(firstLine, token.content, start));
          } else {
            this.paragraph(token, firstLine);
          }
          break;
        case 'fence':
        case 'code_block':
          if (this.next() === SHOWN_OBJECT) {
            this.object(this.lineStarts[firstLine], this.lineStarts[endLine] - 1);
          } else {
            const start = token.type === 'fence' ? firstLine + 1 : firstLine;
            token.content
              .split('\n')
              .forEach((line, i) => line.trim() && this.lineOf(start + i, line));
          }
          break;
        case 'html_block':
          this.htmlBlock(this.lineStarts[firstLine], this.lineStarts[endLine] - 1);
          break;
        case 'hr':
          this.object(this.lineStarts[firstLine], this.lineStarts[endLine] - 1);
          break;
      }
    }
    this.unparsed(line, this.lines.length);
  }

  /** Link definitions, which markdown-it gives no token. The view shows each as an object. */
  private unparsed(fromLine: number, toLine: number): void {
    for (let line = fromLine; line < toLine; line++) {
      if (!this.lines[line].trim()) continue;
      if (this.next() === SHOWN_OBJECT) {
        this.object(this.lineStarts[line], this.lineStarts[line + 1] - 1);
      }
    }
  }

  /** Offset in a source line of text that ends the line, after quote marks and indentation. */
  private startInLine(line: number, text: string): number {
    const raw = (this.lines[line] ?? '').trimEnd();
    if (!raw.endsWith(text.trim())) throw new Mismatch();
    return raw.length - text.trim().length;
  }

  private lineOf(line: number, text: string): void {
    this.literal(text.trim(), this.lineStarts[line] + this.startInLine(line, text));
  }

  private offsets(line: number, text: string, start: number): number[] {
    const base = this.lineStarts[line] + start;
    return Array.from({ length: text.length + 1 }, (_, i) => base + i);
  }

  private paragraph(token: Token, firstLine: number): void {
    if (this.next() === SHOWN_OBJECT && /^\$\$[\s\S]*\$\$$/.test(token.content)) {
      const endLine = firstLine + token.content.split('\n').length;
      const from = this.lineStarts[firstLine] + this.lines[firstLine].indexOf('$$');
      this.object(from, this.lineStarts[endLine] - 1);
      return;
    }
    const offsets: number[] = [];
    token.content.split('\n').forEach((text, i) => {
      const leading = text.length - text.trimStart().length;
      const start = this.startInLine(firstLine + i, text) - leading;
      offsets.push(...this.offsets(firstLine + i, text, start));
    });
    const startsWithText = token.children?.[0]?.type === 'text';
    const prefix = (startsWithText && HIDDEN_PREFIX.exec(token.content)?.[0]) || '';
    const isShown = this.shown.startsWith(shownCharacters(prefix), this.from.length);
    this.inline(token, offsets, isShown ? 0 : prefix.length);
  }

  /** One table cell. `\|` in the source is `|` in its text. Returns the offset after it. */
  private cell(token: Token, start: number): number {
    let at = start;
    if (token.content === '') {
      // Only the line on the left: the next cell skips the rest.
      const empty = /\|?[ \t]*(?=\||$)/my;
      empty.lastIndex = at;
      return at + (empty.exec(this.source)?.[0].length ?? 0);
    }
    const lead = /[ \t]*\|?[ \t]*/y;
    lead.lastIndex = at;
    at += lead.exec(this.source)?.[0].length ?? 0;
    const offsets: number[] = [];
    for (const character of token.content.split('')) {
      offsets.push(at);
      if (character === '|' && this.source.startsWith('\\|', at)) at++;
      if (this.source[at] !== character) throw new Mismatch();
      at++;
    }
    offsets.push(at);
    this.inline(token, offsets);
    while (this.source[at] === ' ' || this.source[at] === '\t') at++;
    return at;
  }

  /** Walk the inline tokens of one text, with `at` as the position in that text. */
  private inline(block: Token, offsets: Offsets, hiddenPrefix = 0): void {
    const text = block.content;
    const tokens = block.children ?? [];
    let at = 0;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const expect = (written: string): number => {
        if (!text.startsWith(written, at)) throw new Mismatch();
        return at + written.length;
      };
      let end: number = token.meta?.end ?? at;
      switch (token.type) {
        case 'text':
          end = expect(token.content);
          this.text(text, Math.max(at, hiddenPrefix), end, offsets);
          break;
        case 'text_special':
          end = expect(token.markup);
          if (token.content === token.markup) {
            // A backslash before a letter escapes nothing: both are shown.
            this.written(text, at, end, offsets);
          } else if (
            !this.take(token.content, offsets[at], offsets[end]) &&
            !this.take(token.markup, offsets[at], offsets[end])
          ) {
            throw new Mismatch();
          }
          break;
        case 'code_inline': {
          const inner = expect(token.markup);
          this.openWrap('code', offsets[at]);
          this.written(text, inner, end - token.markup.length, offsets);
          this.closeWrap('code', offsets[end]);
          break;
        }
        case 'link_open':
          if (token.markup === 'autolink') {
            // The shown address is the written one; the parser's may be decoded.
            i += 2;
            end = tokens[i].meta.end;
            this.openWrap('link', offsets[at]);
            this.written(text, at + 1, end - 1, offsets);
            this.closeWrap('link', offsets[end]);
          } else {
            this.openWrap('link', offsets[at]);
            end = expect('[');
          }
          break;
        case 'link_close':
          this.closeWrap('link', offsets[end]);
          break;
        case 'image':
          this.object(offsets[at], offsets[end]);
          break;
        case 'inline_math':
          end = expect(token.content);
          if (this.next() === SHOWN_OBJECT) this.object(offsets[at], offsets[end]);
          else this.written(text, at, end, offsets);
          break;
        case 'html_inline':
          end = expect(token.content);
          this.html(offsets[at], offsets[end]);
          break;
        case 'softbreak':
        case 'hardbreak': {
          const lineBreak = /[ \t]*\\?\n[ \t]*/y;
          lineBreak.lastIndex = at;
          end = at + (lineBreak.exec(text)?.[0].length ?? 0);
          break;
        }
        default:
          // Opening and closing signs: bold, italic, strikethrough.
          end = expect(token.markup);
          if (token.nesting === 1) this.openWrap(token.markup, offsets[at]);
          else this.closeWrap(token.markup, offsets[end]);
      }
      at = end;
    }
  }

  private written(text: string, from: number, to: number, offsets: Offsets): void {
    for (let i = from; i < to; i++) {
      if (!this.take(text[i], offsets[i], offsets[i + 1])) throw new Mismatch();
    }
  }

  /**
   * Plain text. Where the view does not show a sign that is in the file, the
   * editor read it as formatting and markdown-it did not, so step over it.
   * Letters and digits must always match.
   */
  private text(text: string, from: number, to: number, offsets: Offsets): void {
    for (let i = from; i < to;) {
      if (this.take(text[i], offsets[i], offsets[i + 1])) {
        i++;
        continue;
      }
      LOOSE_IMAGE.lastIndex = i;
      LOOSE_LINK_END.lastIndex = i;
      const image = this.next() === SHOWN_OBJECT && LOOSE_IMAGE.exec(text);
      const linkEnd = LOOSE_LINK_END.exec(text);
      if (image) {
        this.object(offsets[i], offsets[i + image[0].length]);
        i += image[0].length;
      } else if (linkEnd) {
        i += linkEnd[0].length;
        this.closeWrap('loose link', offsets[i]);
      } else if (text[i] === '[') {
        this.openWrap('loose link', offsets[i]);
        i++;
      } else if (/[*_~]/.test(text[i])) {
        i++;
      } else {
        throw new Mismatch();
      }
    }
  }

  /** Shown as its text and images, or as one object when it only wraps what follows. */
  private htmlBlock(from: number, to: number): void {
    const count = this.from.length;
    const startsWithObject = this.next() === SHOWN_OBJECT;
    try {
      this.html(from, to);
      if (!startsWithObject || this.from.length > count) return;
    } catch (error) {
      if (!startsWithObject || !(error instanceof Mismatch)) throw error;
    }
    this.from.length = this.to.length = count;
    this.object(from, to);
  }

  private html(from: number, to: number): void {
    for (const piece of this.source.slice(from, to).matchAll(HTML_PIECE)) {
      const raw = piece[0];
      const start = from + piece.index;
      const end = start + raw.length;
      const tag = piece[1]?.toLowerCase();
      const isHidden = tag !== undefined || raw.startsWith('<!--');
      if (this.next() === SHOWN_OBJECT && (tag === 'img' || (isHidden && !tag))) {
        this.object(start, end);
      } else if (isHidden && !this.take(raw, start, end)) {
        if (raw.startsWith('</')) this.closeWrap(`<${tag}>`, end);
        else this.openWrap(`<${tag}>`, start);
      } else if (!isHidden && /^&.+;$/.test(raw)) {
        const decoded = parser.utils.unescapeAll(raw);
        if (!this.take(decoded, start, end) && !this.take(raw, start, end)) throw new Mismatch();
      } else if (!isHidden) {
        this.literal(raw, start);
      }
    }
  }

  /**
   * Source range of the shown characters `first` up to `last`. Signs around a
   * part of the selection belong to it (`the **old**`); signs around all of it
   * do not (`old` in `**old**`).
   */
  range(first: number, last: number, isWholeSelection: boolean): [number, number] {
    let from = this.from[first];
    let to = this.to[last - 1];
    for (const wrap of this.wraps) {
      if (wrap.first < first || wrap.last > last) continue;
      if (isWholeSelection && wrap.first === first && wrap.last === last) continue;
      from = Math.min(from, wrap.from);
      to = Math.max(to, wrap.to);
    }
    return [from, to];
  }
}

/** Lines of every top-level block in the file; each link definition is one block. */
function sourceBlocks(lines: readonly string[]): AiReferenceLineRange[] {
  const source = lines.join('\n');
  const frontmatter = FRONTMATTER.exec(source)?.[0];
  const frontmatterLines = frontmatter?.split('\n').length ?? 0;
  const body = source.split('\n').map((line, i) => (i < frontmatterLines ? '' : line));
  const found: AiReferenceLineRange[] = [];
  const add = (from: number, to: number): void => {
    while (to > from && !body[to - 1].trim()) to--;
    if (to > from) found.push({ startLine: from + 1, endLine: to });
  };
  if (frontmatterLines) found.push({ startLine: 1, endLine: frontmatterLines });
  let line = frontmatterLines;
  const addSkipped = (to: number): void => {
    for (; line < to; line++) add(line, line + 1);
  };
  for (const token of parser.parse(body.join('\n'), {})) {
    if (token.level !== 0 || !token.map) continue;
    addSkipped(token.map[0]);
    add(token.map[0], token.map[1]);
    line = token.map[1];
  }
  addSkipped(lines.length);
  return found;
}

/**
 * Pair shown blocks with source blocks when a part of the document cannot be
 * matched. Blocks above that part are paired from the top and blocks below it
 * from the bottom. Between two such parts, a block must fit in exactly one
 * place and be shown once; anything else would be a guess.
 */
function pairBlocks(
  sourceText: string,
  shownBlocks: readonly string[],
  references: object | undefined,
  ordinals: readonly number[]
): Array<AiReferenceLineRange | null> {
  const lines = sourceText.split(/\r?\n/);
  const sources = sourceBlocks(lines);
  const fits = (shown: string, { startLine, endLine }: AiReferenceLineRange): boolean => {
    const source = lines.slice(startLine - 1, endLine).join('\n');
    return [references, undefined].some(known => {
      try {
        new SourceMatcher(source, shown).match(known);
        return true;
      } catch (error) {
        if (error instanceof Mismatch) return false;
        throw error;
      }
    });
  };

  const shown = shownBlocks.flatMap((text, ordinal) => (text ? [ordinal] : []));
  const pairs = new Map<number, AiReferenceLineRange>();
  /** Pair from one end until something does not fit. */
  const pairFrom = (side: 'shift' | 'pop'): void => {
    const edge = side === 'shift' ? 0 : -1;
    while (shown.length > 0 && sources.length > 0) {
      const ordinal = shown.at(edge) as number;
      const source = sources.at(edge) as AiReferenceLineRange;
      if (fits(shownBlocks[ordinal], source)) {
        pairs.set(ordinal, source);
        shown[side]();
      } else if (!fits('', source)) {
        return;
      }
      sources[side]();
    }
  };
  pairFrom('shift');
  pairFrom('pop');

  return ordinals.map(ordinal => {
    const paired = pairs.get(ordinal);
    if (paired) return paired;
    const text = shownBlocks[ordinal];
    if (shown.filter(other => shownBlocks[other] === text).length !== 1) return null;
    const candidates = sources.filter(source => fits(text, source));
    return candidates.length === 1 ? candidates[0] : null;
  });
}

/**
 * Find the characters of the Markdown file that the selection shows.
 *
 * @param sourceText - The saved text that the AI will read
 * @param request - The selection as the rich view described it
 * @returns The location, or null when the view cannot be matched to the text
 */
export function locateAskAiSelection(
  sourceText: string,
  request: Pick<AskAiRequest, 'blocks' | 'place'>
): AskAiLocation | null {
  const { place, blocks } = request;
  if (!place) return null;
  const { start, end } = place;
  const lines = sourceText.split(/\r?\n/);
  const references = collectMarkdownReferences(sourceText);

  /** Source range of the shown characters `first` up to `last` of some whole lines. */
  const find = (
    shown: string,
    { startLine, endLine }: AiReferenceLineRange,
    first: number,
    last: number,
    isWholeSelection: boolean
  ): [AskAiPosition, AskAiPosition] => {
    const source = lines.slice(startLine - 1, endLine).join('\n');
    let matcher = new SourceMatcher(source, shown);
    try {
      matcher.match(references);
    } catch (error) {
      if (!(error instanceof Mismatch) || !references) throw error;
      // The editor does not resolve link definitions everywhere, for example in tasks.
      matcher = new SourceMatcher(source, shown);
      matcher.match(undefined);
    }
    const position = (offset: number): AskAiPosition => {
      const before = source.slice(0, offset).split('\n');
      const character = [...before[before.length - 1]].length;
      return { line: startLine + before.length - 1, character };
    };
    const [from, to] = matcher.range(first, last, isWholeSelection);
    return [position(from), position(to)];
  };

  const ordinals = [start.ordinal, end.ordinal];

  /** Match only the blocks at both ends, so that no other block can stop it. */
  const findInBlocks = ([startLines, endLines]: ReadonlyArray<AiReferenceLineRange | null>): [
    AskAiPosition,
    AskAiPosition,
  ] => {
    if (!startLines || !endLines) throw new Mismatch();
    const startShown = place.blocks[start.ordinal];
    if (start.ordinal === end.ordinal) {
      return find(startShown, startLines, start.offset, end.offset, true);
    }
    const [from] = find(startShown, startLines, start.offset, startShown.length, false);
    const [, to] = find(place.blocks[end.ordinal], endLines, 0, end.offset, false);
    return [from, to];
  };

  /** HTML blocks can keep the blocks from being told apart; the whole text still matches. */
  const findInDocument = (): [AskAiPosition, AskAiPosition] => {
    const offset = (point: AskAiPlacePoint): number =>
      place.blocks.slice(0, point.ordinal).join('').length + point.offset;
    const all = { startLine: 1, endLine: lines.length };
    return find(place.blocks.join(''), all, offset(start), offset(end), true);
  };

  const attempts = [
    () => findInBlocks(resolveAiReferenceBlockLines(sourceText, blocks, ordinals)),
    findInDocument,
    // Something in the document cannot be matched, such as a script.
    () => findInBlocks(pairBlocks(sourceText, place.blocks, references, ordinals)),
  ];
  for (const attempt of attempts) {
    try {
      const [from, to] = attempt();
      return { start: from, end: to, text: textBetween(lines, from, to) };
    } catch (error) {
      if (!(error instanceof Mismatch)) throw error;
    }
  }
  return null;
}

function textBetween(lines: readonly string[], start: AskAiPosition, end: AskAiPosition): string {
  const selected = lines.slice(start.line - 1, end.line);
  const last = selected.length - 1;
  selected[last] = [...selected[last]].slice(0, end.character).join('');
  selected[0] = [...selected[0]].slice(start.character).join('');
  return selected.join('\n');
}
