import { describe, expect, it } from 'vitest';
import {
  formatCreatePost,
  formatInviteDm,
  formatJoined,
  formatPollImported,
  formatPollImportPreview,
  formatShow,
  formatStatus,
  formatTgaError,
} from './copy.js';

const entry = {
  userId: '111',
  steamId64: '76561198000000001',
  wishlistUrl:
    'https://store.steampowered.com/wishlist/profiles/76561198000000001',
  dmDelivered: true,
  giftBought: false,
};

describe('formatStatus', () => {
  it('links each person to a wishlist instead of printing a steam id', () => {
    const table = formatStatus({
      eventName: 'Natal',
      status: 'drawn',
      roleId: '555',
      entries: [entry],
    });

    expect(table.title).toBe('Natal — sorteada');
    expect(table.description).toBe('Cargo: <@&555>');
    expect(table.columns.map((column) => column.name)).toEqual([
      'Pessoa',
      'Wishlist',
      'Situação',
    ]);
    expect(table.columns[0]?.value).toBe('<@111>');
    expect(table.columns[1]?.value).toBe(`[wishlist](${entry.wishlistUrl})`);
    expect(table.columns[2]?.value).toBe('DM enviada · não comprou');
    expect(table.columns.some((column) => column.value.includes('`'))).toBe(
      false,
    );
  });

  it('omits the draw column while signups are still open', () => {
    const table = formatStatus({
      eventName: 'Natal',
      status: 'open',
      roleId: null,
      entries: [entry],
    });

    expect(table.columns.map((column) => column.name)).toEqual([
      'Pessoa',
      'Wishlist',
    ]);
  });

  it('says when nobody has joined', () => {
    expect(
      formatStatus({
        eventName: 'Natal',
        status: 'open',
        roleId: null,
        entries: [],
      }),
    ).toMatchObject({
      title: 'Natal — aberta',
      description: 'Ninguém entrou ainda.',
      columns: [],
    });
  });

  it('marks pending Steam participants and summarizes how many are missing', () => {
    const table = formatStatus({
      eventName: 'Natal',
      status: 'open',
      roleId: '555',
      entries: [
        entry,
        {
          userId: '222',
          steamId64: null,
          wishlistUrl: null,
          dmDelivered: false,
          giftBought: false,
        },
      ],
    });

    expect(table.description).toBe(
      'Cargo: <@&555>\n1 de 2 ainda não mandou a Steam.',
    );
    expect(table.columns[0]?.value).toBe('<@111>\n<@222>');
    expect(table.columns[1]?.value).toBe(`[wishlist](${entry.wishlistUrl})\npendente`);
  });
});

describe('poll import copy', () => {
  it('formats pending-steam error with singular and plural counts', () => {
    expect(formatTgaError('pending-steam', 1)).toContain('1 pessoa');
    expect(formatTgaError('pending-steam', 4)).toContain('4 pessoas');
    expect(formatTgaError('not-invited')).toContain('enquete');
  });

  it('formats invite DM with message jump link and budget', () => {
    const dm = formatInviteDm({
      eventName: 'Natal',
      budgetCents: 5000,
      guildId: '1',
      channelId: '2',
      messageId: '3',
    });
    expect(dm).toContain('Teto de R$ 50.');
    expect(dm).toContain('https://discord.com/channels/1/2/3');
  });

  it('formats poll import summary with failed DM mentions, excluded count, and role', () => {
    const text = formatPollImported({
      eventId: 'e1',
      eventName: 'Natal',
      channelId: '2',
      messageId: '3',
      roleId: '555',
      budgetCents: null,
      added: 3,
      alreadyIn: 1,
      excluded: 2,
      total: 4,
      pending: 3,
      dmDelivered: 2,
      dmFailed: 1,
      dmFailedUserIds: ['999'],
      roleFailed: 0,
    });
    expect(text).toContain('3 pessoas novas entraram (1 já estava, 2 excluídas)');
    expect(text).toContain('4 no total (3 aguardando Steam)');
    expect(text).toContain('<@999>');
    expect(text).toContain('Cargo: <@&555>');

    const missingRole = formatPollImported({
      eventId: 'e1',
      eventName: 'Natal',
      channelId: '2',
      messageId: '3',
      roleId: null,
      budgetCents: null,
      added: 1,
      alreadyIn: 0,
      excluded: 0,
      total: 1,
      pending: 1,
      dmDelivered: 1,
      dmFailed: 0,
      dmFailedUserIds: [],
      roleFailed: 0,
    });
    expect(missingRole).toContain('Gerenciar Cargos');
    expect(formatCreatePost('Natal', null, true, '555')).toContain(
      'Cargo: <@&555>',
    );
  });

  it('formats poll import preview with included and excluded mentions', () => {
    const text = formatPollImportPreview({
      id: 'd1',
      guildId: 'g1',
      eventId: 'e1',
      eventName: 'Natal',
      organizerId: 'org',
      answerText: 'Sim',
      voters: [
        { userId: '1', label: 'Alice' },
        { userId: '2', label: 'Bob' },
        { userId: '3', label: 'Carol' },
      ],
      excludedUserIds: new Set(['2']),
    });
    expect(text).toContain('Incluir (2): <@1>, <@3>');
    expect(text).toContain('Excluídos (1): <@2>');
  });

  it('formats pending show and linked join confirmation', () => {
    expect(
      formatShow({ kind: 'pending-steam', eventName: 'Natal' }),
    ).toContain('ainda não mandou sua Steam');
    expect(
      formatJoined({
        eventName: 'Natal',
        wishlistUrl: entry.wishlistUrl,
        updated: false,
        linked: true,
      }),
    ).toContain('Steam confirmada em **Natal**.');
  });
});
