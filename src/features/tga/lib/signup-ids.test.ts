import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  parsePollSelectCustomId,
  pollSelectCustomId,
} from './signup-ids.js';

describe('pollSelectCustomId', () => {
  it('roundtrips event, channel, and message ids within Discord customId limit', () => {
    const target = {
      eventId: randomUUID(),
      channelId: '12345678901234567890',
      messageId: '98765432109876543210',
    };
    const customId = pollSelectCustomId(target);
    expect(customId.length).toBeLessThanOrEqual(100);
    expect(parsePollSelectCustomId(customId)).toEqual(target);
  });

  it('returns null for malformed customIds', () => {
    expect(parsePollSelectCustomId('tga:join:123')).toBeNull();
    expect(parsePollSelectCustomId('tga:poll:only-one')).toBeNull();
    expect(parsePollSelectCustomId('tga:poll:a::c')).toBeNull();
  });
});
