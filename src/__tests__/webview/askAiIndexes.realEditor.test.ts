/** @jest-environment jsdom */

/**
 * Ask an AI, end to end without VS Code: text selected in a real editor must
 * resolve to its exact characters in the Markdown source, also when the same
 * text repeats. Without proof there must be no indexes at all.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Editor } from '@tiptap/core';
import CodeBlock from '@tiptap/extension-code-block';
import { ListKit } from '@tiptap/extension-list';
import { TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import { AllSelection, NodeSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import StarterKit from '@tiptap/starter-kit';
import { locateAskAiSelection, type AskAiLocation } from '../../editor/askAiLocation';
import { parseAskAiRequest } from '../../shared/askAiProtocol';
import { BlankLinePreservation } from '../../webview/extensions/blankLinePreservation';
import { CustomImage } from '../../webview/extensions/customImage';
import { GitHubAlerts } from '../../webview/extensions/githubAlerts';
import { HtmlComment, HtmlCommentInline } from '../../webview/extensions/htmlComment';
import { HtmlPreservingTable } from '../../webview/extensions/htmlPreservingTable';
import { HtmlKbd, HtmlSub, HtmlSup } from '../../webview/extensions/inlineHtmlMarks';
import { InlineMath } from '../../webview/extensions/inlineMath';
import { MarkdownCode, MarkdownLink } from '../../webview/extensions/markdownCompatibilityMarks';
import { MarkdownListItem } from '../../webview/extensions/markdownListItem';
import { MarkdownParagraph } from '../../webview/extensions/markdownParagraph';
import { MarkdownTaskList } from '../../webview/extensions/markdownTaskList';
import { MathBlock } from '../../webview/extensions/mathBlock';
import { OrderedListMarkdownFix } from '../../webview/extensions/orderedListMarkdownFix';
import {
  parsePreservedCodeBlock,
  renderPreservedCodeBlock,
} from '../../webview/extensions/preservedCodeBlock';
import { PreservedMarkdownLiteral } from '../../webview/extensions/preservedMarkdownLiteral';
import { SpaceFriendlyImagePaths } from '../../webview/extensions/spaceFriendlyImagePaths';
import { buildAskAiRequest } from '../../webview/features/askAi';
import { installBlankLineLexerNormalizer } from '../../webview/utils/markedLexerNormalizer';
import { setMarkdownContentPreservingSource } from '../../webview/utils/markdownSerialization';

const PreservedCodeBlock = CodeBlock.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      'indent-prefix': { default: null },
      'fence-marker': { default: null },
    };
  },
  parseMarkdown: parsePreservedCodeBlock,
  renderMarkdown: renderPreservedCodeBlock,
});

let editor: Editor | undefined;

/** What the host sends the webview: leading YAML frontmatter inside a yaml fence. */
function wrapFrontmatter(source: string): string {
  const match = source.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/);
  if (!match) return source;
  const body = source.slice(match[0].length).replace(/^\r?\n/, '');
  return ['```yaml', match[0].trimEnd(), '```', '', body].join('\n');
}

/** The same Markdown extensions as the real editor, in the same order. */
function open(source: string): Editor {
  editor?.destroy();
  const element = document.createElement('div');
  document.body.replaceChildren(element);
  editor = new Editor({
    element,
    extensions: [
      InlineMath,
      MathBlock,
      SpaceFriendlyImagePaths,
      GitHubAlerts,
      StarterKit.configure({
        paragraph: false,
        code: false,
        codeBlock: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        link: false,
      }),
      MarkdownParagraph,
      HtmlComment,
      HtmlCommentInline,
      HtmlKbd,
      HtmlSub,
      HtmlSup,
      MarkdownCode,
      PreservedMarkdownLiteral,
      PreservedCodeBlock,
      BlankLinePreservation,
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      HtmlPreservingTable,
      TableRow,
      TableHeader,
      TableCell,
      ListKit.configure({
        listItem: false,
        orderedList: false,
        taskList: false,
        taskItem: { nested: true },
      }),
      MarkdownTaskList,
      MarkdownListItem,
      OrderedListMarkdownFix,
      MarkdownLink.configure({ openOnClick: false }),
      CustomImage,
    ],
    content: '',
    contentType: 'markdown',
  });
  installBlankLineLexerNormalizer(
    (editor as unknown as { markdown: { instance: unknown } }).markdown.instance
  );
  setMarkdownContentPreservingSource(editor, wrapFrontmatter(source));
  return editor;
}

/** Every shown character with its position; text blocks and hard breaks are separated by a newline. */
function shown(view: Editor): { text: string; at: number[] } {
  let text = '';
  const at: number[] = [];
  view.state.doc.descendants((node, pos) => {
    if (node.isTextblock && text) {
      text += '\n';
      at.push(pos);
    }
    const piece = node.isText ? (node.text ?? '') : node.type.name === 'hardBreak' ? '\n' : '';
    for (let i = 0; i < piece.length; i++) {
      text += piece[i];
      at.push(pos + i);
    }
  });
  return { text, at };
}

function select(view: Editor, words: string, occurrence = 1): void {
  const { text, at } = shown(view);
  let index = -1;
  for (let i = 0; i < occurrence; i++) index = text.indexOf(words, index + 1);
  if (index < 0) throw new Error(`"${words}" #${occurrence} is not shown in ${text}`);
  view.commands.setTextSelection({ from: at[index], to: at[index + words.length - 1] + 1 });
}

/** The request goes through the real message check, as it does between view and host. */
function locate(view: Editor, source: string): AskAiLocation | null {
  const request = parseAskAiRequest(JSON.parse(JSON.stringify(buildAskAiRequest(view))));
  if (!request) throw new Error('The request was refused');
  return locateAskAiSelection(source, request);
}

/** Cut the source the way an AI would with Python: lines, then code points. */
function slice(source: string, { start, end }: AskAiLocation): string {
  const lines = source.split(/\r?\n/).map(line => [...line]);
  if (start.line === end.line) {
    return lines[start.line - 1].slice(start.character, end.character).join('');
  }
  return [
    lines[start.line - 1].slice(start.character).join(''),
    ...lines.slice(start.line, end.line - 1).map(line => line.join('')),
    lines[end.line - 1].slice(0, end.character).join(''),
  ].join('\n');
}

/** `«` and `»` mark the expected place and are not part of the source. */
function expectPlace(marked: string, words: string, occurrence = 1): void {
  const source = marked.replace(/[«»]/g, '');
  const view = open(source);
  select(view, words, occurrence);
  expectLocation(marked, locate(view, source));
}

function expectLocation(marked: string, location: AskAiLocation | null): void {
  const point = (before: string): { line: number; character: number } => {
    const lines = before.replace('«', '').split(/\r?\n/);
    return { line: lines.length, character: [...lines[lines.length - 1]].length };
  };
  const start = point(marked.slice(0, marked.indexOf('«')));
  const end = point(marked.slice(0, marked.indexOf('»')));
  const text = marked.slice(marked.indexOf('«') + 1, marked.indexOf('»')).replace(/\r\n/g, '\n');
  // The source is part of the comparison so that a failure shows it.
  expect({ marked, ...location }).toEqual({ marked, start, end, text });
  expect(slice(marked.replace(/[«»]/g, ''), location as AskAiLocation)).toBe(text);
}

afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

describe('Ask an AI: indexes of the selected text', () => {
  // [name, source with the expected place marked, selected words, which occurrence]
  it.each<[string, string, string, number?]>([
    ['plain text', 'The old man and the «old» dog', 'old', 2],
    ['the middle one of three equal words', 'the very «very» very old door', 'very', 2],
    ['the start of a line', '«The» old man', 'The'],
    ['the end of a line', 'an old «man»', 'man'],
    ['part of a word', 'the o«the»r other', 'the', 2],
    ['a whole paragraph', 'One\n\n«Two and two»\n\nOne', 'Two and two'],
    ['punctuation', 'no«,» no, no', ','],
    ['spaces around the words', 'an old «man» old', ' man '],

    ['bold', 'The **«old»** man', 'old'],
    ['text after bold', 'The **old** «old» man', 'old', 2],
    ['bold with underscores', 'The __«old»__ old', 'old'],
    ['italic', 'The *old* _«old»_ man', 'old', 2],
    ['bold italic', 'The ***«old»*** old', 'old'],
    ['italic inside bold', '**old *«old»* old**', 'old', 2],
    ['strikethrough', 'old ~~«old»~~ old', 'old', 2],
    ['strikethrough with one tilde', 'old ~«old»~ old', 'old', 2],
    ['bold next to text without a space', 'old**old**«old»', 'old', 3],
    ['bold and the text around it', 'the «big **old** house» here', 'big old house'],
    ['text up to the end of bold, with its signs', 'the «big **old**» house', 'big old'],
    ['text from the start of bold, with its signs', 'the «**old** house»', 'old house'],
    ['text that ends inside bold', 'the «big **old» house** here', 'big old'],
    ['lone stars and underscores', '2 * 3 * «3» snake_case_3', '3', 2],
    ['quotes, dashes and dots', '"old" -- «old»... (old)', 'old', 2],

    ['inline code', 'old `«old»` old', 'old', 2],
    ['signs inside inline code', '`**old**` **«old»**', 'old', 2],
    ['inline code with a backtick', '``a ` old`` «old»', 'old', 2],
    ['a backslash inside inline code', '`\\*old` \\*«old»', 'old', 2],

    ['a link whose address repeats the word', '[key](key.md) «key»', 'key', 2],
    ['the text of a link', 'key [«key»](key.md "key") key', 'key', 2],
    ['text after a link title', '[key](key.md "key key") «key»', 'key', 2],
    ['bold inside a link', 'key [a **«key»**](key.md)', 'key', 2],
    ['a link inside bold', 'key **[«key»](key.md)**', 'key', 2],
    ['an address with brackets', '[key](https://a.b/key_(key)) «key»', 'key', 2],
    ['a link that the view shows as text', '[key](my key.md) «key»', 'key', 3],
    ['an address in angle brackets', '[key](<my key.md>) «key»', 'key', 2],
    ['a reference link', '[key][id] «key»\n\n[id]: key.md', 'key', 2],
    ['a short reference link', '[key] «key»\n\n[key]: key.md', 'key', 2],
    ['square brackets that are no link', '[key] «key»', 'key', 2],
    ['an autolink', '<https://key.io> «key»', 'key', 2],
    ['a bare address', 'https://key.io/key «key»', 'key', 3],
    ['a link and the text before it', 'see «the [key](key.md)» now', 'the key'],

    ['an escaped star', '\\*old\\* «old»', 'old', 2],
    ['a Windows path', 'C:\\old\\«old»', 'old', 2],
    ['the escaped star itself', 'a «\\*» b', '*'],
    ['an entity', 'old &amp; «old»', 'old', 2],
    ['the entity itself', 'Tom «&amp;» Jerry', '&'],
    ['numeric entities', '&#65;old &#x42; «old»', 'old', 2],
    ['a non-breaking space entity', 'old&nbsp;«old»', 'old', 2],
    ['something that only looks like an entity', 'old &unknown; & «old»', 'old', 2],

    ['HTML tags', 'old <kbd>«old»</kbd> old', 'old', 2],
    ['HTML tags inside the selection', 'press «<kbd>Ctrl</kbd> now»', 'Ctrl now'],
    ['underlined text', '<u>old</u> «old»', 'old', 2],
    ['an HTML block', '<div>old «old»</div>\n\nold', 'old', 2],
    [
      'an HTML block over several lines',
      '<details>\n<summary>old</summary>\n«old»\n</details>',
      'old',
      2,
    ],
    [
      'text in a file with an HTML block',
      '# old\n\n<p align="center">old <b>old</b></p>\n\n- old\n- «old»',
      'old',
      5,
    ],
    [
      'frontmatter and definitions above HTML',
      '---\na: old\n---\n\n[a]: old\n\n<div>old</div>\n\n**«old»**',
      'old',
      3,
    ],
    ['a formula below HTML', '<div>x</div>\n\n$$\nx\n$$\n\n«x»', 'x', 2],
    [
      'text inside a details block',
      '<div>old</div>\n\n<details>\n<summary>old</summary>\n\n- old «old»\n\n</details>',
      'old',
      3,
    ],
    [
      'text below a centered image',
      '<p align="center">\n  <img src="old.png">\n</p>\n\n«old»',
      'old',
    ],
    ['text between HTML tags', '<div>\n\n**«old»**\n\n</div>', 'old'],
    ['an HTML table', '<table><tr><td>old</td><td>«old»</td></tr></table>', 'old', 2],
    ['a footnote', 'old[^1] «old»\n\n[^1]: old', 'old', 2],
    ['sub and sup', 'H<sub>2</sub>O x<sup>«2»</sup>', '2', 2],
    ['an HTML tag with attributes', 'old <span class="old">«old»</span>', 'old', 2],
    ['an inline comment', 'old <!-- old --> «old»', 'old', 2],
    ['an inline image', 'cat ![cat](cat.png "cat") «cat»', 'cat', 2],
    ['an image that the view shows as text', 'cat ![cat](my cat.png) «cat»', 'cat', 4],
    ['an image on its own line, with spaces', '![cat](my cat.png)\n\n«cat»', 'cat'],
    ['an HTML image', 'cat <img src="cat.png" alt="cat"> «cat»', 'cat', 2],
    ['a linked image', 'cat [![cat](cat.png)](cat.md) «cat»', 'cat', 2],
    ['inline math', 'x $x + x$ «x»', 'x', 2],
    ['inline math with signs', 'a $a_1 * a_2 * a$ *«a»*', 'a', 2],
    ['prices that are no math', 'costs $5 and $«5»', '5', 2],

    ['a heading', '## old «old»', 'old', 2],
    ['a heading with closing signs', '## old «old» ##', 'old', 2],
    ['a heading with numbers and signs', '### 3. C# **«C#»**', 'C#', 2],
    ['an underlined heading', 'old «old»\n=======', 'old', 2],
    ['a word that an earlier block also has', '# old\n\nold\n\nan «old» one', 'old', 3],

    ['the second line of a paragraph', 'old one\nthe «old» two\nold', 'old', 2],
    ['a selection over a line break', 'old «one\ntwo» old', 'one\ntwo'],
    ['a line that ends in two spaces', 'old  \n«old»', 'old', 2],
    ['a line that ends in a backslash', 'old\\\n«old»', 'old', 2],
    ['an HTML line break', 'old<br>«old»', 'old', 2],
    ['indented continuation lines', 'old\n   «old»', 'old', 2],

    ['a bullet list', '- old\n- «old»\n- old', 'old', 2],
    ['a star list', '* old\n* *«old»*', 'old', 2],
    ['a nested list', '- old\n  - old\n    - «old»\n- old', 'old', 3],
    ['a numbered list', '1. 1 old\n2. «2» old', '2'],
    ['a numbered list with brackets', '1) old\n2) «old»', 'old', 2],
    ['a list item with two paragraphs', '- old\n\n  «old»\n\n- old', 'old', 2],
    ['a list item over two lines', '- old\n  «old»', 'old', 2],
    ['a task list', '- [ ] x\n- [x] «x»', 'x', 2],
    [
      'a reference link in a task, shown as text',
      '- [ ] [old][id] «old»\n\n[id]: old.md',
      'old',
      2,
    ],
    ['a nested task list', '- [ ] old\n  - [x] **«old»**', 'old', 2],
    ['code inside a list item', '- old\n\n  ```js\n  old\n  «old»\n  ```', 'old', 3],
    ['list items together', '- a «one\n- two» b', 'one\ntwo'],

    ['a quote', '> old **«old»**', 'old', 2],
    ['the second line of a quote', '> old\n> «old»', 'old', 2],
    ['a quote without the second sign', '> old\n«old»', 'old', 2],
    ['a nested quote', '> old\n>\n> > «old»', 'old', 2],
    ['a list inside a quote', '> - old\n> - «old»', 'old', 2],
    ['a heading inside a quote', '> ## old «old»', 'old', 2],
    ['an alert', '> [!NOTE]\n> old «old» NOTE', 'old', 2],

    ['a code block', '```js\nold\n  «old» js\n```', 'old', 2],
    ['signs inside a code block', '```\n**old** [«old»](old)\n```', 'old', 2],
    ['a code block with tildes', '~~~old\nold «old»\n~~~', 'old', 2],
    ['an indented code block', '    old\n    «old»', 'old', 2],
    ['code over several lines', '```\n«a\n\n  b»\n```', 'a\n\n  b'],

    ['a table', '| old | old |\n| --- | --- |\n| «old» | old |', 'old', 3],
    ['the last cell of a table', '| old | old |\n| --- | --- |\n| old | **«old»** |', 'old', 4],
    ['a table without outer lines', 'old | old\n--- | ---\nold | «old»', 'old', 4],
    ['a table with empty cells', '| a | b |\n|---|---|\n|  | «b» |\n| b | |', 'b', 2],
    ['an escaped line in a cell', '| a | b |\n|---|---|\n| a \\| b | «b» |', 'b', 3],
    ['code and a link in a cell', '| k |\n|---|\n| `k` [k](k.md) «k» |', 'k', 4],
    ['a break in a cell', '| a |\n|---|\n| old<br>«old» |', 'old', 2],
    ['an aligned table', '| a   |   a |\n|:----|----:|\n| a   |   «a» |', 'a', 4],

    ['frontmatter', '---\ntitle: old\nname: «old»\n---\n\nold', 'old', 2],
    ['text below frontmatter', '---\ntitle: old\n---\n\nthe «old» one', 'old', 2],
    ['text below extra blank lines', 'old\n\n\n\n\n«old»', 'old', 2],

    ['emoji before the word', '😀 old 👨‍👩‍👧 «old»', 'old', 2],
    ['an emoji itself', '😀 and «😀»', '😀', 2],
    ['letters with accents', 'café naïve «café»', 'café', 2],
    ['Chinese text', '老人看老房子，«老»狗看老人', '老', 3],
    ['right-to-left text', 'שלום «שלום»', 'שלום', 2],
    ['tabs', 'old\told\t«old»', 'old', 3],
  ])('finds %s', (...[, marked, words, occurrence]) => {
    expectPlace(marked, words, occurrence);
  });

  it('counts in the saved lines of a Windows file', () => {
    expectPlace('old\r\n\r\n- old\r\n- the **«old»** one\r\n\r\nold\r\n', 'old', 3);
  });

  it.each<[string, string, string, number?]>([
    ['two paragraphs', 'old «old\n\nold» old', 'old\nold'],
    ['a heading and a paragraph', '# The «title\n\nold **old**» x', 'title\nold old'],
    ['several table cells', '| a | «b |\n|---|---|\n| c» | d |', 'b\nc'],
    ['a list and a table', '- a\n- «b\n\n| c | d |\n|---|---|\n| e» | f |', 'b\nc\nd\ne'],
  ])('finds a selection over %s', (...[, marked, words, occurrence]) => {
    expectPlace(marked, words, occurrence);
  });

  it('does not count the edge of a neighboring block', () => {
    const source = 'old\n\nold\n\nold';
    const view = open(source);
    // From the very end of the first block to the very start of the third.
    view.commands.setTextSelection({ from: 4, to: 11 });
    expectLocation('old\n\n«old»\n\nold', locate(view, source));
  });

  it('finds everything when all is selected', () => {
    const source = '# old\n\nold **old**\n';
    const view = open(source);
    view.view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
    expectLocation('# «old\n\nold **old**»\n', locate(view, source));
  });

  it.each([
    ['an image', 'cat «![cat](cat.png)» cat', 'image'],
    ['inline math', 'x «$x^2$» x', 'inlineMath'],
    ['a math block', 'x\n\n«$$\nx^2\n$$»\n\nx', 'mathBlock'],
    ['a comment', 'x\n\n«<!-- x -->»\n\nx', 'htmlComment'],
    ['a line', 'x\n\n«---»\n\nx', 'horizontalRule'],
    ['a link definition', '[x] [y]\n\n[x]: x.md\n«[y]: y.md»\n\nx', 'htmlComment'],
  ])('finds the whole code of %s', (_name, marked, type) => {
    const source = marked.replace(/[«»]/g, '');
    const view = open(source);
    let position = -1;
    view.state.doc.descendants((node, pos) => {
      if (node.type.name === type) position = pos;
    });
    view.view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, position)));
    expectLocation(marked, locate(view, source));
  });

  describe('selected table cells', () => {
    const source = '| a | b |\n| --- | --- |\n| a | b |\n| a | b |';
    function selectCells(first: number, last: number): Editor {
      const view = open(source);
      const cells: number[] = [];
      view.state.doc.descendants((node, pos) => {
        if (/^table(Cell|Header)$/.test(node.type.name)) cells.push(pos);
      });
      view.view.dispatch(
        view.state.tr.setSelection(
          CellSelection.create(view.state.doc, cells[first], cells[last]) as never
        )
      );
      return view;
    }

    it('finds one row', () => {
      expectLocation(
        '| a | b |\n| --- | --- |\n| «a | b» |\n| a | b |',
        locate(selectCells(2, 3), source)
      );
    });

    it('finds several whole rows', () => {
      expectLocation(
        '| a | b |\n| --- | --- |\n| «a | b |\n| a | b» |',
        locate(selectCells(2, 5), source)
      );
    });

    it('finds a column from its first to its last cell', () => {
      expectLocation(
        '| a | b |\n| --- | --- |\n| «a | b |\n| a» | b |',
        locate(selectCells(2, 4), source)
      );
    });
  });

  describe('a file with HTML that cannot be matched', () => {
    const form = '<form>\n  <input value="old">\n  <textarea>old</textarea> old\n</form>';
    const script = '<script>\n  const old = "old";\n</script>';

    it.each([
      ['above it', `old\n\n«old»\n\n${form}\n\nend`, 2],
      ['below it', `${script}\n\n${form}\n\nold **old**\n\n«old»`, -1],
      ['between two of them', `start\n\n${form}\n\nthe «old» one\n\n${form}\n\nend`, 0],
    ])('finds text %s', (_name, marked, occurrence) => {
      const source = marked.replace(/[«»]/g, '');
      const view = open(source);
      const count = shown(view).text.split('old').length - 1;
      const inMiddle = shown(view).text.slice(0, shown(view).text.indexOf('the old one'));
      const middle = inMiddle.split('old').length;
      select(view, 'old', occurrence > 0 ? occurrence : occurrence < 0 ? count : middle);
      expectLocation(marked, locate(view, source));
    });

    it('does not guess between equal blocks', () => {
      const source = `start\n\n${script}\n\nsame\n\n${script}\n\nsame\n\n${script}\n\nend`;
      const view = open(source);
      select(view, 'same', 1);
      expect(locate(view, source)).toBeNull();
    });

    it('never names a wrong place in a document full of HTML', () => {
      const source = readFileSync(resolve(__dirname, '../fixtures/tricky-html.md'), 'utf8').replace(
        /\r\n/g,
        '\n'
      );
      const view = open(source);
      const count = shown(view).text.split('old').length - 1;
      let found = 0;
      let last = 0;
      for (let i = 1; i <= count; i++) {
        select(view, 'old', i);
        const location = locate(view, source);
        if (!location) continue;
        found++;
        expect(slice(source, location)).toBe('old');
        const order = location.start.line * 10_000 + location.start.character;
        expect(order).toBeGreaterThan(last);
        last = order;
      }
      expect({ found, count }).toEqual({ found: count, count });
    });
  });

  it.each([
    ['the file says something else', 'The new man', 'The old man'],
    ['the file has one more word', 'The old old man', 'The old man'],
    ['the file is empty', '', 'The old man'],
  ])('gives no indexes when %s', (_name, source, view) => {
    const other = open(view);
    select(other, 'old');
    expect(locate(other, source)).toBeNull();
  });

  /**
   * The same document twice: once with a different word in every place, where a
   * plain text search is the answer, and once with the same word everywhere.
   */
  it('finds every word of random documents in which all words are equal', () => {
    let seed = 20270101;
    const random = (limit: number): number => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return (seed >> 8) % limit;
    };
    const pick = <T>(items: readonly T[]): T => items[random(items.length)];
    let count = 0;
    const word = (): string => `w${String(count++).padStart(3, '0')}`;
    const inline = [
      word,
      word,
      () => `${word()} ${word()}`,
      () => `**${word()} ${word()}**`,
      () => `*${word()}*`,
      () => `***${word()}***`,
      () => `**${word()} *${word()}***`,
      () => `~~${word()}~~`,
      () => `\`${word()}\``,
      () => `[${word()}](old.md "old old")`,
      () => `[${word()} **${word()}**](<old old.md>)`,
      () => `![old](old.png) ${word()}`,
      () => `<kbd>${word()}</kbd>`,
      () => `${word()} &amp; ${word()}`,
      () => `\\*${word()}\\_`,
      () => `$old_1$ ${word()}`,
      () => `😀 ${word()}`,
      () => `<!-- old --> ${word()}`,
    ];
    const line = (): string =>
      [word(), ...Array.from({ length: 1 + random(5) }, () => pick(inline)())].join(' ');
    const block = [
      line,
      () => `${line()}\n${line()}`,
      () => `## ${line()}`,
      () => `- ${line()}\n- ${line()}\n  - ${line()}\n- ${line()}`,
      () => `1. ${line()}\n2. ${line()}`,
      () => `- [ ] ${line()}\n- [x] ${line()}`,
      () => `> ${line()}\n> ${line()}`,
      () => `> [!TIP]\n> ${line()}`,
      () => `\`\`\`js\n${word()} ${word()}\n  ${word()}\n\`\`\``,
      () => `| ${line()} | ${line()} |\n| --- | --- |\n| ${line()} | ${line()} |`,
    ];

    for (let round = 0; round < 12; round++) {
      count = 0;
      const unique = Array.from({ length: 8 }, () => pick(block)()).join('\n\n');
      const places = [...unique.matchAll(/w\d{3}/g)].map(match => match.index);
      const source = unique.replace(/w\d{3}/g, 'same');
      const view = open(source);
      places.forEach((place, index) => {
        select(view, 'same', index + 1);
        const marked = `${source.slice(0, place)}«same»${source.slice(place + 4)}`;
        expectLocation(marked, locate(view, source));
      });
    }
  });
});
