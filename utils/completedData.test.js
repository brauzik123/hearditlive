import { describe, expect, it } from 'vitest';
import { ignoredNames } from './completedData';

describe('ignoredNames', () => {
  const catalog = [
    { credits: ['Dreamville', 'JID', 'J. Cole', 'Kenny Mason', 'Sheck Wes'] },
    { credits: ['Migos', 'Gucci Mane'] },
  ];

  it('starts from the automatic guess', () => {
    expect([...ignoredNames(catalog, new Map())]).toEqual(['dreamville']);
  });

  it('lets your choices win either way', () => {
    const choices = new Map([
      ['dreamville', true], // counts after all
      ['gucci mane', false], // doesn't count
    ]);
    expect([...ignoredNames(catalog, choices)]).toEqual(['gucci mane']);
  });
});
