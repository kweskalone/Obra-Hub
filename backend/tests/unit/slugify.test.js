const { slugifyBase } = require('../../src/utils/slugify');

describe('slugifyBase', () => {
  it('lowercases and hyphenates a name', () => {
    expect(slugifyBase('Kofi Mensah')).toBe('kofi-mensah');
  });

  it('strips punctuation', () => {
    expect(slugifyBase("Ama's Beadwork!")).toBe('amas-beadwork');
  });

  it('collapses repeated whitespace', () => {
    expect(slugifyBase('Kwame   Boateng')).toBe('kwame-boateng');
  });
});
