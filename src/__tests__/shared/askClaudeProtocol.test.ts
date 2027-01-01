/** @jest-environment node */

import { parseAskClaudeRequest } from '../../shared/askClaudeProtocol';

const POINT = { ordinal: 0, steps: [] };
const VALID = {
  type: 'askClaude',
  markdown: 'First',
  selection: { start: POINT, end: POINT },
  blocks: [{ ordinal: 0, kind: 'paragraph', markdown: 'First', contentSize: 5 }],
};

describe('parseAskClaudeRequest', () => {
  it('accepts a complete request', () => {
    expect(parseAskClaudeRequest(VALID)).toEqual(VALID);
  });

  it.each([
    ['null', null],
    ['another type', { ...VALID, type: 'addToCopilot' }],
    ['no text', { ...VALID, markdown: undefined }],
    ['blank text', { ...VALID, markdown: ' \n ' }],
    ['a bad selection', { ...VALID, selection: {} }],
    ['bad blocks', { ...VALID, blocks: 'x' }],
  ])('rejects %s', (_name, value) => {
    expect(parseAskClaudeRequest(value)).toBeNull();
  });
});
