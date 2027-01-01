import { describe, expect, it } from 'vitest';
import type { Block } from 'appkit-ui/markdown';
import { learnText, openedBy, type Known } from './learnText';
import { placeOf } from './linkedFiles';

const ids: Known = {
  area: 'garden',
  tasks: new Set(['garden/water-pump', 'kitchen/boiler']),
  paths: new Set(['garden/path-soil']),
  points: new Set(['w1-t1']),
};

/** The references of the first paragraph, by route. */
const refs = (blocks: Block[]) =>
  blocks.flatMap((b) => (b.t === 'p' ? b.children : [])).flatMap((c) => (c.t === 'ref' ? [c.href] : []));
const read = (text: string) => {
  const { blocks, files } = learnText(text, ids);
  return { refs: refs(blocks), files };
};

describe('learnText', () => {
  it('makes a link of an id the phone knows, in the text and as code', () => {
    expect(read('see `garden/water-pump` and `garden/path-soil`').refs).toEqual(['#task=garden%2Fwater-pump', '#path=garden%2Fpath-soil']);
    expect(read('see `garden/unknown` and `tools/list`')).toEqual({ refs: [], files: [] });
  });

  it('finds the task or the path behind the address of its file', () => {
    expect(read('[a](../tasks/water-pump.md)').refs).toEqual(['#task=garden%2Fwater-pump']);
    expect(read('[a](../../../kitchen/ROADMAP/tasks/boiler.md#notes)').refs).toEqual(['#task=kitchen%2Fboiler']);
    expect(read('[a](path-soil.md)').refs).toEqual(['#path=garden%2Fpath-soil']);
  });

  it('leads to a point of the same path by its key', () => {
    expect(read('[a](#w1-t1), [b](#w9)').refs).toEqual(['#point=w1-t1']);
    expect(openedBy('#point=w1-t1')).toEqual({ kind: 'point', id: 'w1-t1' });
  });

  it('names a file on the PC with its page, once, and makes no link of it', () => {
    const book = '../../../../Literatur/01/Linux/Shotts_2024.pdf';
    expect(read(`[Shotts](${book}#page=68), again [Shotts](${book}#page=68), [cover](${book})`)).toEqual({
      refs: [],
      files: [
        { path: 'Literatur/01/Linux/Shotts_2024.pdf', page: 68 },
        { path: 'Literatur/01/Linux/Shotts_2024.pdf', page: null },
      ],
    });
  });

  it('leaves web addresses, places in the text and odd paths alone', () => {
    for (const to of ['https://example.org/a.pdf', '#w1', '/etc/passwd', '../a/../../b.md', 'assets/x.svg', '..']) {
      expect(read(`[a](${to})`), to).toEqual({ refs: [], files: [] });
    }
  });

  it('reads its own routes back, and no other', () => {
    expect(openedBy('#task=garden%2Fwater-pump')).toEqual({ kind: 'task', id: 'garden/water-pump' });
    expect(openedBy('#path=garden%2Fpath-soil')).toEqual({ kind: 'path', id: 'garden/path-soil' });
    expect(openedBy('#report=x')).toBeNull();
    expect(openedBy('#task=%E0%A4%A')).toBeNull();
  });

  it('makes a reference of a file the hub lists, with its place, and a picture the page can load', () => {
    const book = { link: '../../../../Literatur/A%20b.pdf', size: 5, github: null };
    const drawing = { link: './assets/x.svg', size: 9, github: null };
    const text = '[A](<../../../../Literatur/A b.pdf#page=7>), [B](../../../../Literatur/B.pdf)\n\n- ![Pump](assets/x.svg) ![no](assets/y.svg)';
    const { blocks, files, pictures } = learnText(text, { ...ids, linked: [book, drawing] });
    const [href] = refs(blocks);
    const to = openedBy(href!);
    expect(to?.kind).toBe('file');
    expect(placeOf([book, drawing], to!.id)).toEqual({ file: book, place: 'page=7' });
    expect(files).toEqual([{ path: 'Literatur/B.pdf', page: null }]);
    expect(pictures).toEqual([{ src: 'assets/x.svg', alt: 'Pump', file: drawing }]);
  });
});
