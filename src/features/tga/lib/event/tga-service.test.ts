import { describe, expect, it } from 'vitest';
import { FakeDirectMessage } from '../delivery/fake-direct-message.js';
import { FakePollSource } from '../poll/fake-poll-source.js';
import { FakeEventRole } from '../role/fake-event-role.js';
import { FakeSteamWishlist } from '../steam/fake-steam-wishlist.js';
import { FakeTgaStore } from './fake-tga-store.js';
import { TgaError, TgaService } from './tga-service.js';

const guildId = '111111111111111111';
const channelId = '222222222222222222';
const pollMessageId = '333333333333333333';
const organizerId = 'organizer';
const steamA = '76561198000000001';
const steamB = '76561198000000002';
const steamC = '76561198000000003';
const steamD = '76561198000000004';
const wishlist = (steamId: string) =>
  `https://store.steampowered.com/wishlist/profiles/${steamId}`;

function setup(random: () => number = () => 0) {
  const store = new FakeTgaStore();
  const steam = new FakeSteamWishlist();
  const dms = new FakeDirectMessage();
  const polls = new FakePollSource();
  const roles = new FakeEventRole();
  const service = new TgaService(store, steam, dms, polls, roles, random);
  return { store, steam, dms, polls, roles, service };
}

function allow(steam: FakeSteamWishlist, steamId: string) {
  steam.visibility.set(steamId, { ok: true });
}

describe('TgaService', () => {
  it('refuses a second open event in the same guild', async () => {
    const { service } = setup();
    await create(service);

    await expect(create(service)).rejects.toMatchObject({
      code: 'event-already-open',
    });
  });

  it('rejects a hidden wishlist and does not sign the member up', async () => {
    const { service, store } = setup();
    const event = await create(service);

    await expect(join(service, 'a', steamA)).rejects.toBeInstanceOf(TgaError);
    await expect(join(service, 'a', steamA)).rejects.toMatchObject({
      code: 'wishlist-not-public',
    });
    expect(await store.listParticipants(event.id)).toEqual([]);
  });

  it('resolves a vanity URL only when the wishlist is public', async () => {
    const { service, steam } = setup();
    await create(service);
    steam.vanities.set('ada', { ok: true, steamId64: steamA });

    await expect(join(service, 'a', 'ada')).rejects.toMatchObject({
      code: 'wishlist-not-public',
    });

    allow(steam, steamA);
    await expect(join(service, 'a', 'https://steamcommunity.com/id/ada')).resolves.toMatchObject({
      steamId64: steamA,
      wishlistUrl: wishlist(steamA),
      updated: false,
    });
  });

  it('replaces a signup steam id and rejects one already taken', async () => {
    const { service, steam } = setup();
    await create(service);
    allow(steam, steamA);
    allow(steam, steamB);
    await join(service, 'a', steamA);
    await join(service, 'b', steamB);

    await expect(join(service, 'a', steamB)).rejects.toMatchObject({
      code: 'steam-taken',
    });

    allow(steam, steamC);
    await expect(join(service, 'a', steamC)).resolves.toMatchObject({
      steamId64: steamC,
      updated: true,
    });
    await expect(join(service, 'b', steamC)).rejects.toMatchObject({
      code: 'steam-taken',
    });
  });

  it('draws a cycle, skips the organizer who did not join, and keeps a failed DM readable', async () => {
    const { service, steam, dms } = setup();
    await create(service);
    allow(steam, steamA);
    allow(steam, steamB);
    allow(steam, steamC);
    await join(service, 'a', steamA);
    await join(service, 'b', steamB);
    await join(service, 'c', steamC);
    dms.fail.add('a');

    await expect(
      service.draw({ guildId, organizerId: 'someone-else' }),
    ).rejects.toMatchObject({ code: 'not-organizer' });
    expect(dms.sent).toEqual([]);

    const drawn = await service.draw({ guildId, organizerId });
    expect(drawn).toMatchObject({ delivered: 2, failed: 1 });
    expect(dms.sent.map((message) => message.userId)).toEqual(['b', 'c']);
    expect(dms.sent[0]?.content).toBe(
      [
        '🎁 **Natal**',
        '',
        'Você tirou <@c>.',
        `Wishlist: ${wishlist(steamC)}`,
        '',
        'Não consegui listar os preços agora.',
        '',
        'Se perder esta mensagem, use `/tga show`.',
      ].join('\n'),
    );

    await expect(service.show({ guildId, userId: 'b' })).resolves.toEqual({
      kind: 'drawn',
      eventName: 'Natal',
      targetUserId: 'c',
      wishlistUrl: wishlist(steamC),
      budgetCents: null,
      ideas: { budgetMiss: false, ideas: [] },
    });
    await expect(service.show({ guildId, userId: 'a' })).resolves.toMatchObject({
      kind: 'drawn',
      targetUserId: 'b',
    });

    const status = await service.status({ guildId, organizerId });
    expect(status.entries.map((entry) => Object.keys(entry).sort())).toEqual([
      ['dmDelivered', 'giftBought', 'steamId64', 'userId', 'wishlistUrl'],
      ['dmDelivered', 'giftBought', 'steamId64', 'userId', 'wishlistUrl'],
      ['dmDelivered', 'giftBought', 'steamId64', 'userId', 'wishlistUrl'],
    ]);
    expect(
      status.entries.map((entry) => [entry.userId, entry.dmDelivered, entry.giftBought]),
    ).toEqual([
      ['a', false, false],
      ['b', true, false],
      ['c', true, false],
    ]);
    expect(JSON.stringify(status).includes('targetUserId')).toBe(false);
  });

  it('keeps new signups closed after the draw and repairs a leave', async () => {
    const { service, steam } = setup();
    await create(service);
    allow(steam, steamA);
    await join(service, 'a', steamA);

    await expect(service.show({ guildId, userId: 'a' })).resolves.toEqual({
      kind: 'waiting',
      eventName: 'Natal',
      steamId64: steamA,
      wishlistUrl: wishlist(steamA),
    });
    await expect(service.draw({ guildId, organizerId })).rejects.toMatchObject({
      code: 'too-few-participants',
    });

    allow(steam, steamB);
    allow(steam, steamC);
    await join(service, 'b', steamB);
    await join(service, 'c', steamC);
    await service.draw({ guildId, organizerId });

    await expect(service.leave({ guildId, userId: 'a' })).resolves.toMatchObject({
      eventName: 'Natal',
      repaired: true,
    });
    await expect(
      service.join({
        guildId,
        userId: 'd',
        steamInput: steamA,
        eventId: 'stale-event',
      }),
    ).rejects.toMatchObject({ code: 'roster-locked' });
  });

  it('cancels an open event and then allows another', async () => {
    const { service, steam } = setup();
    const first = await create(service);
    allow(steam, steamA);
    await join(service, 'a', steamA);

    await expect(
      service.cancel({ guildId, organizerId: 'someone-else' }),
    ).rejects.toMatchObject({ code: 'not-organizer' });

    await expect(
      service.cancel({ guildId, organizerId }),
    ).resolves.toMatchObject({ id: first.id, name: 'Natal' });
    await expect(service.join({
      guildId,
      userId: 'a',
      steamInput: steamA,
      eventId: first.id,
    })).rejects.toMatchObject({ code: 'no-open-event' });

    await expect(create(service, 'Natal 2')).resolves.toMatchObject({
      name: 'Natal 2',
    });
    await expect(
      service.join({
        guildId,
        userId: 'a',
        steamInput: steamA,
        eventId: first.id,
      }),
    ).rejects.toMatchObject({ code: 'signup-closed' });
  });

  it('ends a drawn event so show and status stop following it', async () => {
    const { service, steam } = setup();
    await create(service);
    allow(steam, steamA);
    allow(steam, steamB);
    allow(steam, steamC);
    await join(service, 'a', steamA);
    await join(service, 'b', steamB);
    await join(service, 'c', steamC);
    await service.draw({ guildId, organizerId });

    await expect(
      service.end({ guildId, organizerId: 'someone-else' }),
    ).rejects.toMatchObject({ code: 'not-organizer' });
    await expect(service.show({ guildId, userId: 'a' })).resolves.toMatchObject({
      kind: 'drawn',
      eventName: 'Natal',
    });

    await expect(service.end({ guildId, organizerId })).resolves.toMatchObject({
      name: 'Natal',
    });
    await expect(service.show({ guildId, userId: 'a' })).rejects.toMatchObject({
      code: 'no-current-event',
    });
    await expect(service.status({ guildId, organizerId })).rejects.toMatchObject({
      code: 'no-current-event',
    });
    await expect(service.end({ guildId, organizerId })).rejects.toMatchObject({
      code: 'no-drawn-event',
    });
    await expect(create(service, 'Natal 2')).resolves.toMatchObject({
      name: 'Natal 2',
    });
  });

  it('pings only the people who have not marked the gift bought', async () => {
    const { service, steam, dms } = setup();
    await create(service);
    allow(steam, steamA);
    allow(steam, steamB);
    allow(steam, steamC);
    await join(service, 'a', steamA);
    await join(service, 'b', steamB);
    await join(service, 'c', steamC);
    await service.draw({ guildId, organizerId });
    await service.toggleBought({ guildId, userId: 'c' });
    dms.fail.add('b');
    dms.sent.length = 0;

    await expect(
      service.ping({ guildId, organizerId: 'someone-else' }),
    ).rejects.toMatchObject({ code: 'not-organizer' });

    await expect(service.ping({ guildId, organizerId })).resolves.toEqual({
      notified: ['a'],
      failed: ['b'],
    });
    expect(dms.sent).toHaveLength(1);
    expect(dms.sent[0]).toMatchObject({ userId: 'a' });
    expect(dms.sent[0]?.content).toContain('Você ainda não comprou o presente.');
    expect(dms.sent[0]?.content).toContain(`Wishlist: ${wishlist(steamB)}`);
    expect(dms.sent.some((entry) => entry.userId === 'c')).toBe(false);
  });

  it('refuses to ping before the draw', async () => {
    const { service } = setup();
    await create(service);

    await expect(service.ping({ guildId, organizerId })).rejects.toMatchObject({
      code: 'draw-not-done',
    });
  });

  it('refuses to end an event that has not been drawn', async () => {
    const { service } = setup();
    await create(service);

    await expect(service.end({ guildId, organizerId })).rejects.toMatchObject({
      code: 'no-drawn-event',
    });
  });

  it('rejects steam input that is not a profile or wishlist', async () => {
    const { service, steam } = setup();
    await create(service);

    await expect(join(service, 'a', 'nope!')).rejects.toMatchObject({
      code: 'steam-unrecognized',
    });
    expect(steam.visibilityCalls).toBe(0);
    expect(steam.resolveCalls).toBe(0);
  });

  it('hides status from anyone who did not create the event', async () => {
    const { service } = setup();
    await create(service);

    await expect(
      service.status({ guildId, organizerId: 'someone-else' }),
    ).rejects.toMatchObject({ code: 'not-organizer' });
  });

  it('lists prices under the budget and lets the giver mark the gift bought', async () => {
    const { service, steam, dms } = setup();
    await service.createEvent({
      guildId,
      organizerId,
      name: 'Natal',
      channelId: 'channel-1',
      budgetCents: 5000,
    });
    allow(steam, steamA);
    allow(steam, steamB);
    allow(steam, steamC);
    steam.lists.set(steamC, [
      { appId: 1, priority: 1, dateAdded: 1 },
      { appId: 2, priority: 2, dateAdded: 1 },
    ]);
    steam.prices.set(1, {
      appId: 1,
      name: 'Caro',
      priceCents: 8000,
      formattedPrice: 'R$ 80,00',
      discountPercent: 0,
    });
    steam.prices.set(2, {
      appId: 2,
      name: 'Barato',
      priceCents: 2000,
      formattedPrice: 'R$ 20,00',
      discountPercent: 40,
    });
    await join(service, 'a', steamA);
    await join(service, 'b', steamB);
    await join(service, 'c', steamC);

    await service.draw({ guildId, organizerId });
    const message = dms.sent.find((entry) => entry.userId === 'b');
    expect(message?.content).toContain('Até R$ 50:');
    expect(message?.content).toContain('• Barato — R$ 20,00 — em promoção (-40%)');
    expect(message?.content).not.toContain('Caro');

    await expect(service.toggleBought({ guildId, userId: 'b' })).resolves.toEqual({
      eventName: 'Natal',
      bought: true,
    });
    const status = await service.status({ guildId, organizerId });
    expect(status.entries.find((entry) => entry.userId === 'b')?.giftBought).toBe(
      true,
    );
    expect(JSON.stringify(status)).not.toContain('targetUserId');
    await expect(service.toggleBought({ guildId, userId: 'b' })).resolves.toMatchObject({
      bought: false,
    });
  });

  it('repairs the cycle when someone leaves after the draw and clears the old purchase', async () => {
    const { service, steam, dms } = setup();
    await create(service);
    allow(steam, steamA);
    allow(steam, steamB);
    allow(steam, steamC);
    steam.lists.set(steamB, [{ appId: 9, priority: 1, dateAdded: 1 }]);
    steam.prices.set(9, {
      appId: 9,
      name: 'Portal 2',
      priceCents: 3399,
      formattedPrice: 'R$ 33,99',
      discountPercent: 0,
    });
    await join(service, 'a', steamA);
    await join(service, 'b', steamB);
    await join(service, 'c', steamC);
    await service.draw({ guildId, organizerId });
    await service.toggleBought({ guildId, userId: 'c' });

    const left = await service.leave({ guildId, userId: 'a' });
    expect(left).toMatchObject({ repaired: true, dmDelivered: true });
    const repair = dms.sent.find(
      (entry) => entry.userId === 'c' && entry.content.includes('Seu sorteio mudou.'),
    );
    expect(repair?.content).toContain('Você tirou <@b>.');
    expect(repair?.content).toContain('• Portal 2 — R$ 33,99');

    await expect(service.show({ guildId, userId: 'c' })).resolves.toMatchObject({
      targetUserId: 'b',
    });
    await expect(service.show({ guildId, userId: 'a' })).rejects.toMatchObject({
      code: 'not-participant',
    });
    const status = await service.status({ guildId, organizerId });
    expect(status.entries.find((entry) => entry.userId === 'c')).toMatchObject({
      giftBought: false,
      dmDelivered: true,
    });
    expect(JSON.stringify(status)).not.toContain('targetUserId');

    await expect(service.leave({ guildId, userId: 'b' })).rejects.toMatchObject({
      code: 'too-few-after-drop',
    });
  });

  it('imports poll voters as pending Steam, locks the roster, nudges via DM, and blocks draw until linked', async () => {
    const { service, steam, dms, polls } = setup();
    const event = await create(service);
    await service.attachSignupMessage(event.id, '444444444444444444');
    polls.setPoll(
      guildId,
      {
        channelId,
        messageId: pollMessageId,
        question: 'Você participaria da TGA?',
        answers: [
          { id: 1, text: 'Sim', voteCount: 3 },
          { id: 2, text: 'Não', voteCount: 0 },
        ],
      },
      { 1: ['a', 'b', 'c'], 2: [] },
    );
    dms.fail.add('b');

    const prepared = await service.preparePollImport({
      guildId,
      organizerId,
      channelId,
      pollInput: `https://discord.com/channels/${guildId}/${channelId}/${pollMessageId}`,
    });
    expect(prepared.poll.answers).toHaveLength(2);

    const imported = await service.importPollAnswer({
      guildId,
      organizerId,
      eventId: event.id,
      ref: { channelId, messageId: pollMessageId },
      answerId: 1,
    });
    expect(imported).toMatchObject({
      added: 3,
      alreadyIn: 0,
      total: 3,
      pending: 3,
      dmDelivered: 2,
      dmFailed: 1,
      dmFailedUserIds: ['b'],
    });
    expect(dms.sent.map((entry) => entry.userId)).toEqual(['a', 'c']);
    expect(dms.sent[0]?.content).toContain(
      `https://discord.com/channels/${guildId}/${channelId}/444444444444444444`,
    );

    await expect(join(service, 'outsider', steamD)).rejects.toMatchObject({
      code: 'not-invited',
    });
    expect(steam.visibilityCalls).toBe(0);

    await expect(service.show({ guildId, userId: 'a' })).resolves.toEqual({
      kind: 'pending-steam',
      eventName: 'Natal',
    });

    await expect(service.draw({ guildId, organizerId })).rejects.toMatchObject({
      code: 'pending-steam',
      count: 3,
    });

    allow(steam, steamA);
    allow(steam, steamB);
    allow(steam, steamC);
    await expect(join(service, 'a', steamA)).resolves.toMatchObject({
      steamId64: steamA,
      linked: true,
      updated: false,
    });
    await expect(join(service, 'b', steamB)).resolves.toMatchObject({
      steamId64: steamB,
      linked: true,
      updated: false,
    });
    await expect(service.draw({ guildId, organizerId })).rejects.toMatchObject({
      code: 'pending-steam',
      count: 1,
    });

    const status = await service.status({ guildId, organizerId });
    expect(status.entries.find((entry) => entry.userId === 'c')).toMatchObject({
      steamId64: null,
      wishlistUrl: null,
    });

    await join(service, 'c', steamC);
    const drawn = await service.draw({ guildId, organizerId });
    expect(drawn).toMatchObject({ delivered: 2, failed: 1 });
  });

  it('keeps poll re-imports idempotent without wiping Steam or double-DMing', async () => {
    const { service, steam, dms, polls } = setup();
    const event = await create(service);
    allow(steam, steamA);
    await join(service, 'a', steamA);

    polls.setPoll(
      guildId,
      {
        channelId,
        messageId: pollMessageId,
        question: 'Participa?',
        answers: [{ id: 1, text: 'Sim', voteCount: 2 }],
      },
      { 1: ['a', 'b'] },
    );

    const first = await service.importPollAnswer({
      guildId,
      organizerId,
      eventId: event.id,
      ref: { channelId, messageId: pollMessageId },
      answerId: 1,
    });
    expect(first).toMatchObject({
      added: 1,
      alreadyIn: 1,
      total: 2,
      pending: 1,
      dmDelivered: 1,
      dmFailed: 0,
    });
    expect(dms.sent.map((entry) => entry.userId)).toEqual(['b']);
    await expect(service.show({ guildId, userId: 'a' })).resolves.toMatchObject({
      kind: 'waiting',
      steamId64: steamA,
    });

    polls.setPoll(
      guildId,
      {
        channelId,
        messageId: pollMessageId,
        question: 'Participa?',
        answers: [{ id: 1, text: 'Sim', voteCount: 3 }],
      },
      { 1: ['a', 'b', 'c'] },
    );

    const second = await service.importPollAnswer({
      guildId,
      organizerId,
      eventId: event.id,
      ref: { channelId, messageId: pollMessageId },
      answerId: 1,
    });
    expect(second).toMatchObject({
      added: 1,
      alreadyIn: 2,
      total: 3,
      pending: 2,
      dmDelivered: 1,
    });
    expect(dms.sent.map((entry) => entry.userId)).toEqual(['b', 'c']);
  });

  it('allows pending poll participants to leave or be removed before the draw', async () => {
    const { service, steam, polls } = setup();
    const event = await create(service);
    polls.setPoll(
      guildId,
      {
        channelId,
        messageId: pollMessageId,
        question: 'Participa?',
        answers: [{ id: 1, text: 'Sim', voteCount: 4 }],
      },
      { 1: ['a', 'b', 'c', 'd'] },
    );
    await service.importPollAnswer({
      guildId,
      organizerId,
      eventId: event.id,
      ref: { channelId, messageId: pollMessageId },
      answerId: 1,
    });
    allow(steam, steamA);
    allow(steam, steamB);
    allow(steam, steamC);
    await join(service, 'a', steamA);
    await join(service, 'b', steamB);
    await join(service, 'c', steamC);

    await expect(
      service.remove({ guildId, organizerId, userId: 'd' }),
    ).resolves.toMatchObject({ repaired: false });

    await expect(service.draw({ guildId, organizerId })).resolves.toMatchObject({
      delivered: 3,
      failed: 0,
    });
  });

  it('validates organizer, guild, poll format, and empty answers on poll import', async () => {
    const { service, polls } = setup();
    const event = await create(service);
    polls.setPoll(
      guildId,
      {
        channelId,
        messageId: pollMessageId,
        question: 'Participa?',
        answers: [{ id: 2, text: 'Não', voteCount: 0 }],
      },
      { 2: [] },
    );

    await expect(
      service.preparePollImport({
        guildId,
        organizerId: 'someone-else',
        channelId,
        pollInput: pollMessageId,
      }),
    ).rejects.toMatchObject({ code: 'not-organizer' });

    await expect(
      service.preparePollImport({
        guildId,
        organizerId,
        channelId,
        pollInput: 'not-a-link',
      }),
    ).rejects.toMatchObject({ code: 'poll-ref-invalid' });

    await expect(
      service.preparePollImport({
        guildId,
        organizerId,
        channelId,
        pollInput:
          'https://discord.com/channels/999999999999999999/222222222222222222/333333333333333333',
      }),
    ).rejects.toMatchObject({ code: 'poll-wrong-guild' });

    await expect(
      service.importPollAnswer({
        guildId,
        organizerId,
        eventId: event.id,
        ref: { channelId, messageId: pollMessageId },
        answerId: 2,
      }),
    ).rejects.toMatchObject({ code: 'poll-no-voters' });

    await expect(
      service.importPollAnswer({
        guildId,
        organizerId,
        eventId: 'other-event',
        ref: { channelId, messageId: pollMessageId },
        answerId: 2,
      }),
    ).rejects.toMatchObject({ code: 'signup-closed' });
  });

  it('previews poll voters, excludes chosen people before importing or DMing, and locks them out', async () => {
    const { service, steam, dms, polls, store } = setup();
    const event = await create(service);
    polls.setPoll(
      guildId,
      {
        channelId,
        messageId: pollMessageId,
        question: 'Participa?',
        answers: [{ id: 1, text: 'Sim', voteCount: 4 }],
      },
      {
        1: [
          { userId: 'a', label: 'Alice', username: 'alice' },
          { userId: 'b', label: 'Bob', username: 'bob' },
          { userId: 'c', label: 'Carol', username: 'carol' },
          { userId: 'd', label: 'Dave', username: 'dave' },
        ],
      },
    );

    const draft = await service.startPollImportReview({
      guildId,
      organizerId,
      eventId: event.id,
      ref: { channelId, messageId: pollMessageId },
      answerId: 1,
    });
    expect(draft.voters.map((voter) => voter.userId)).toEqual(['a', 'b', 'c', 'd']);
    expect(dms.sent).toEqual([]);
    expect(await store.listParticipants(event.id)).toEqual([]);

    const allExcluded = service.updatePollImportExclusions({
      guildId,
      organizerId,
      draftId: draft.id,
      excludedUserIds: ['a', 'b', 'c', 'd'],
    });
    expect(allExcluded.excludedUserIds.size).toBe(4);
    await expect(
      service.confirmPollImport({ guildId, organizerId, draftId: draft.id }),
    ).rejects.toMatchObject({ code: 'poll-all-excluded' });

    const updated = service.updatePollImportExclusions({
      guildId,
      organizerId,
      draftId: draft.id,
      excludedUserIds: ['b', 'd'],
    });
    expect([...updated.excludedUserIds]).toEqual(['b', 'd']);

    const result = await service.confirmPollImport({
      guildId,
      organizerId,
      draftId: draft.id,
    });
    expect(result).toMatchObject({
      added: 2,
      alreadyIn: 0,
      excluded: 2,
      total: 2,
      pending: 2,
      dmDelivered: 2,
      dmFailed: 0,
    });
    expect(dms.sent.map((entry) => entry.userId)).toEqual(['a', 'c']);
    expect((await store.listParticipants(event.id)).map((p) => p.userId)).toEqual([
      'a',
      'c',
    ]);

    allow(steam, steamB);
    await expect(join(service, 'b', steamB)).rejects.toMatchObject({
      code: 'not-invited',
    });

    await expect(
      service.confirmPollImport({ guildId, organizerId, draftId: draft.id }),
    ).rejects.toMatchObject({ code: 'poll-draft-expired' });
  });

  it('cancels a poll import review without importing or locking the event', async () => {
    const { service, steam, dms, polls } = setup();
    const event = await create(service);
    polls.setPoll(
      guildId,
      {
        channelId,
        messageId: pollMessageId,
        question: 'Participa?',
        answers: [{ id: 1, text: 'Sim', voteCount: 2 }],
      },
      { 1: ['a', 'b'] },
    );

    const draft = await service.startPollImportReview({
      guildId,
      organizerId,
      eventId: event.id,
      ref: { channelId, messageId: pollMessageId },
      answerId: 1,
    });
    service.cancelPollImport({ guildId, organizerId, draftId: draft.id });

    await expect(
      service.confirmPollImport({ guildId, organizerId, draftId: draft.id }),
    ).rejects.toMatchObject({ code: 'poll-draft-expired' });
    expect(dms.sent).toEqual([]);

    allow(steam, steamC);
    await expect(join(service, 'c', steamC)).resolves.toMatchObject({
      steamId64: steamC,
    });
  });

  it('creates an ephemeral role, syncs join/import/leave/remove, and deletes it on end or cancel', async () => {
    const { service, steam, polls, roles } = setup();
    const event = await create(service, 'Natal');
    expect(event.roleId).toBe('role-1');
    expect(roles.roles.get('role-1')?.name).toBe('TGA — Natal');

    polls.setPoll(
      guildId,
      {
        channelId,
        messageId: pollMessageId,
        question: 'Participa?',
        answers: [{ id: 1, text: 'Sim', voteCount: 4 }],
      },
      { 1: ['a', 'b', 'c', 'd'] },
    );

    const draft = await service.startPollImportReview({
      guildId,
      organizerId,
      eventId: event.id,
      ref: { channelId, messageId: pollMessageId },
      answerId: 1,
    });
    service.updatePollImportExclusions({
      guildId,
      organizerId,
      draftId: draft.id,
      excludedUserIds: ['d'],
    });
    const imported = await service.confirmPollImport({
      guildId,
      organizerId,
      draftId: draft.id,
    });
    expect(imported.roleId).toBe('role-1');
    expect(imported.roleFailed).toBe(0);
    expect([...(roles.roles.get('role-1')?.members ?? [])]).toEqual([
      'a',
      'b',
      'c',
    ]);

    await service.remove({ guildId, organizerId, userId: 'c' });
    expect([...(roles.roles.get('role-1')?.members ?? [])]).toEqual(['a', 'b']);

    await service.cancel({ guildId, organizerId });
    expect(roles.roles.has('role-1')).toBe(false);
    expect(roles.deletedRoleIds).toEqual(['role-1']);

    // New event: open signups -> draw -> post-draw leave -> end
    const second = await create(service, 'TGA 2026');
    expect(second.roleId).toBe('role-2');
    expect(roles.roles.get('role-2')?.name).toBe('TGA 2026');

    allow(steam, steamA);
    allow(steam, steamB);
    allow(steam, steamC);
    await join(service, 'a', steamA);
    await join(service, 'b', steamB);
    await join(service, 'c', steamC);
    expect([...(roles.roles.get('role-2')?.members ?? [])]).toEqual([
      'a',
      'b',
      'c',
    ]);

    await service.draw({ guildId, organizerId });
    expect(roles.roles.has('role-2')).toBe(true);

    await service.leave({ guildId, userId: 'b' });
    expect([...(roles.roles.get('role-2')?.members ?? [])]).toEqual([
      'a',
      'c',
    ]);

    const status = await service.status({ guildId, organizerId });
    expect(status.roleId).toBe('role-2');

    await service.end({ guildId, organizerId });
    expect(roles.roles.has('role-2')).toBe(false);
    expect(roles.deletedRoleIds).toEqual(['role-1', 'role-2']);
  });

  it('degrades gracefully when role creation fails and backfills if permissions are granted later', async () => {
    const { service, steam, roles } = setup();
    roles.failCreate = true;

    const event = await create(service, 'Natal');
    expect(event.roleId).toBeNull();

    allow(steam, steamA);
    allow(steam, steamB);
    await join(service, 'a', steamA);
    expect(roles.roles.size).toBe(0);

    // Permissions granted later: next join creates role and backfills existing participants
    roles.failCreate = false;
    await join(service, 'b', steamB);
    expect(roles.roles.size).toBe(1);
    const createdRole = [...roles.roles.values()][0];
    expect(createdRole?.members).toEqual(new Set(['a', 'b']));
  });
});

function create(service: TgaService, name = 'Natal') {
  return service.createEvent({
    guildId,
    organizerId,
    name,
    channelId,
  });
}

function join(service: TgaService, userId: string, steamInput: string) {
  return service.join({ guildId, userId, steamInput });
}
