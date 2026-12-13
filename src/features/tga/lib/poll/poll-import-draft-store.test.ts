import { describe, expect, it } from 'vitest';
import {
  includedVoterIds,
  PollImportDraftStore,
} from './poll-import-draft-store.js';

describe('PollImportDraftStore', () => {
  it('stores exclusions filtered to actual poll voters and consumes on take', () => {
    let now = 1_000;
    const store = new PollImportDraftStore({ ttlMs: 5_000, now: () => now });
    const owner = { guildId: 'g1', organizerId: 'org1' };

    const draft = store.create({
      ...owner,
      eventId: 'ev1',
      eventName: 'Natal',
      answerText: 'Sim',
      voters: [
        { userId: 'a', label: 'Alice' },
        { userId: 'b', label: 'Bob' },
        { userId: 'c', label: 'Carol' },
      ],
    });

    expect(includedVoterIds(draft)).toEqual(['a', 'b', 'c']);

    const updated = store.setExcluded(draft.id, owner, ['b', 'not-a-voter']);
    expect(updated).not.toBeNull();
    expect([...(updated?.excludedUserIds ?? [])]).toEqual(['b']);
    expect(includedVoterIds(updated!)).toEqual(['a', 'c']);

    expect(
      store.get(draft.id, { guildId: 'g1', organizerId: 'other' }),
    ).toBeNull();

    const taken = store.take(draft.id, owner);
    expect(taken?.id).toBe(draft.id);
    expect(store.get(draft.id, owner)).toBeNull();
  });

  it('expires drafts after TTL', () => {
    let now = 1_000;
    const store = new PollImportDraftStore({ ttlMs: 5_000, now: () => now });
    const owner = { guildId: 'g1', organizerId: 'org1' };
    const draft = store.create({
      ...owner,
      eventId: 'ev1',
      eventName: 'Natal',
      answerText: 'Sim',
      voters: [{ userId: 'a', label: 'Alice' }],
    });

    now += 5_000;
    expect(store.get(draft.id, owner)).toBeNull();
  });
});
