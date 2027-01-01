import { describe, expect, it } from 'vitest';
import { CITATION, toBibTeX, toText } from '@/utils/citation';

const ACCESSED = new Date(2027, 0, 5);
const WITH_DOI = { ...CITATION, doi: '10.1234/example' };

describe('Citation', () => {
  it('gives a BibTeX entry without DOI or year as long as they are unknown', () => {
    expect(toBibTeX(ACCESSED)).toBe(`@misc{polymer-graph-sketcher,
  author = {Bernhard, Tim},
  title = {{Polymer Graph Sketcher}},
  url = {https://github.com/GenieTim/polymer-graph-sketcher},
  note = {Web application: https://genietim.github.io/polymer-graph-sketcher/, accessed 2027-01-05}
}`);
  });

  it('gives plain text', () => {
    expect(toText(ACCESSED)).toBe(
      'Tim Bernhard, Polymer Graph Sketcher, https://github.com/GenieTim/polymer-graph-sketcher (accessed 2027-01-05).'
    );
  });

  it('includes the DOI once there is one', () => {
    expect(toBibTeX(ACCESSED, WITH_DOI)).toContain('\n  doi = {10.1234/example},\n');
    expect(toText(ACCESSED, WITH_DOI)).toContain('https://doi.org/10.1234/example');
  });
});
