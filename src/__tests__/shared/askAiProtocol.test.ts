/** @jest-environment node */

import { parseAskAiRequest } from '../../shared/askAiProtocol';

const POINT = { ordinal: 0, steps: [] };
const VALID = {
  type: 'askAi',
  target: 'codex',
  markdown: 'First',
  before: 'The',
  after: '',
  selection: { start: POINT, end: POINT },
  blocks: [{ ordinal: 0, kind: 'paragraph', markdown: 'First', contentSize: 5 }],
};

describe('parseAskAiRequest', () => {
  it('accepts a complete request', () => {
    expect(parseAskAiRequest(VALID)).toEqual(VALID);
  });

  it('accepts a request that leaves the choice of AI to the host', () => {
    const withoutTarget = { ...VALID, target: undefined };
    expect(parseAskAiRequest(withoutTarget)).toEqual(withoutTarget);
  });

  it.each([
    ['an unknown AI', { ...VALID, target: 'other' }],
    ['null', null],
    ['another type', { ...VALID, type: 'addToCopilot' }],
    ['no text', { ...VALID, markdown: undefined }],
    ['blank text', { ...VALID, markdown: ' \n ' }],
    ['no text before', { ...VALID, before: undefined }],
    ['bad text after', { ...VALID, after: 5 }],
    ['a bad selection', { ...VALID, selection: {} }],
    ['bad blocks', { ...VALID, blocks: 'x' }],
  ])('rejects %s', (_name, value) => {
    expect(parseAskAiRequest(value)).toBeNull();
  });
});
