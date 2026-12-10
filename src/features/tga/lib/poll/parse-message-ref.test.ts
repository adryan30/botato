import { describe, expect, it } from 'vitest';
import { parseMessageRef } from './parse-message-ref.js';

const context = {
  guildId: '111111111111111111',
  channelId: '222222222222222222',
};

describe('parseMessageRef', () => {
  it('accepts a raw message snowflake in the current channel', () => {
    expect(parseMessageRef('333333333333333333', context)).toEqual({
      ok: true,
      ref: {
        channelId: '222222222222222222',
        messageId: '333333333333333333',
      },
    });
  });

  it('parses discord.com, ptb, canary, and discordapp message links', () => {
    expect(
      parseMessageRef(
        'https://discord.com/channels/111111111111111111/444444444444444444/555555555555555555',
        context,
      ),
    ).toEqual({
      ok: true,
      ref: {
        channelId: '444444444444444444',
        messageId: '555555555555555555',
      },
    });

    expect(
      parseMessageRef(
        '  https://canary.discord.com/channels/111111111111111111/444444444444444444/555555555555555555/  ',
        context,
      ),
    ).toEqual({
      ok: true,
      ref: {
        channelId: '444444444444444444',
        messageId: '555555555555555555',
      },
    });
  });

  it('rejects links from another guild or DMs', () => {
    expect(
      parseMessageRef(
        'https://discord.com/channels/999999999999999999/444444444444444444/555555555555555555',
        context,
      ),
    ).toEqual({ ok: false, reason: 'wrong-guild' });

    expect(
      parseMessageRef(
        'https://discord.com/channels/@me/444444444444444444/555555555555555555',
        context,
      ),
    ).toEqual({ ok: false, reason: 'wrong-guild' });
  });

  it('rejects invalid strings', () => {
    expect(parseMessageRef('', context)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseMessageRef('12345', context)).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(parseMessageRef('https://example.com/poll/1', context)).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });
});
