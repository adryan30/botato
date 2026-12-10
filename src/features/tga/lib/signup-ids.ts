const JOIN_BUTTON_PREFIX = 'tga:join:';
const JOIN_MODAL_PREFIX = 'tga:join-modal:';
const POLL_SELECT_PREFIX = 'tga:poll:';

export type PollSelectTarget = {
  eventId: string;
  channelId: string;
  messageId: string;
};

export function joinButtonCustomId(eventId: string): string {
  return `${JOIN_BUTTON_PREFIX}${eventId}`;
}

export function joinModalCustomId(eventId: string): string {
  return `${JOIN_MODAL_PREFIX}${eventId}`;
}

export function pollSelectCustomId(target: PollSelectTarget): string {
  return `${POLL_SELECT_PREFIX}${target.eventId}:${target.channelId}:${target.messageId}`;
}

export function parseJoinButtonCustomId(customId: string): string | null {
  return suffix(customId, JOIN_BUTTON_PREFIX);
}

export function parseJoinModalCustomId(customId: string): string | null {
  return suffix(customId, JOIN_MODAL_PREFIX);
}

export function parsePollSelectCustomId(
  customId: string,
): PollSelectTarget | null {
  const rest = suffix(customId, POLL_SELECT_PREFIX);
  if (!rest) {
    return null;
  }
  const parts = rest.split(':');
  if (parts.length !== 3) {
    return null;
  }
  const [eventId, channelId, messageId] = parts;
  if (!eventId || !channelId || !messageId) {
    return null;
  }
  return { eventId, channelId, messageId };
}

function suffix(customId: string, prefix: string): string | null {
  if (!customId.startsWith(prefix)) {
    return null;
  }
  const eventId = customId.slice(prefix.length);
  return eventId.length > 0 ? eventId : null;
}
