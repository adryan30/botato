export type PollMessageRef = {
  channelId: string;
  messageId: string;
};

export type ParseMessageRefResult =
  | { ok: true; ref: PollMessageRef }
  | { ok: false; reason: 'invalid' | 'wrong-guild' };

const SNOWFLAKE = /^\d{17,22}$/;
const MESSAGE_LINK =
  /^https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(\d{17,22}|@me)\/(\d{17,22})\/(\d{17,22})(?:\/)?(?:\?.*)?(?:#.*)?$/i;

export function parseMessageRef(
  raw: string,
  context: { guildId: string; channelId: string },
): ParseMessageRefResult {
  const input = raw.trim();
  if (!input) {
    return { ok: false, reason: 'invalid' };
  }

  if (SNOWFLAKE.test(input)) {
    return {
      ok: true,
      ref: { channelId: context.channelId, messageId: input },
    };
  }

  const match = MESSAGE_LINK.exec(input);
  if (!match) {
    return { ok: false, reason: 'invalid' };
  }

  const [, linkGuildId, channelId, messageId] = match;
  if (!linkGuildId || !channelId || !messageId) {
    return { ok: false, reason: 'invalid' };
  }
  if (linkGuildId !== context.guildId) {
    return { ok: false, reason: 'wrong-guild' };
  }

  return { ok: true, ref: { channelId, messageId } };
}
