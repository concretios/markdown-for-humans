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

const PLACE = {
  blocks: ['First', 'Second'],
  start: { ordinal: 0, offset: 1 },
  end: { ordinal: 1, offset: 6 },
};

describe('parseAskAiRequest', () => {
  it('accepts a complete request', () => {
    expect(parseAskAiRequest(VALID)).toEqual(VALID);
  });

  it('accepts a request that leaves the choice of AI to the host', () => {
    const withoutTarget = { ...VALID, target: undefined };
    expect(parseAskAiRequest(withoutTarget)).toEqual(withoutTarget);
  });

  it('accepts the place of the selection', () => {
    expect(parseAskAiRequest({ ...VALID, place: PLACE })).toEqual({ ...VALID, place: PLACE });
  });

  it.each([
    ['no blocks', { ...PLACE, blocks: undefined }],
    ['a block that is no text', { ...PLACE, blocks: ['First', 2] }],
    ['a block that does not exist', { ...PLACE, end: { ordinal: 2, offset: 1 } }],
    ['a start after the last character', { ...PLACE, start: { ordinal: 0, offset: 5 } }],
    ['an end after the last character', { ...PLACE, end: { ordinal: 1, offset: 7 } }],
    ['a negative offset', { ...PLACE, start: { ordinal: 0, offset: -1 } }],
    ['an end at the very start', { ...PLACE, end: { ordinal: 1, offset: 0 } }],
    ['an end before the start', { ...PLACE, end: { ordinal: 0, offset: 1 } }],
    ['null', null],
  ])('rejects a place with %s', (_name, place) => {
    expect(parseAskAiRequest({ ...VALID, place })).toBeNull();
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
