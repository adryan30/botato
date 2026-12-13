const JOIN_BUTTON_PREFIX = 'tga:join:';
const JOIN_MODAL_PREFIX = 'tga:join-modal:';
const POLL_SELECT_PREFIX = 'tga:poll:';
const POLL_EXCLUDE_PREFIX = 'tga:poll-exclude:';
const POLL_CONFIRM_PREFIX = 'tga:poll-confirm:';
const POLL_CANCEL_PREFIX = 'tga:poll-cancel:';

export type PollSelectTarget = {
  eventId: string;
  channelId: string;
  messageId: string;
};

export type PollActionTarget = {
  action: 'confirm' | 'cancel';
  draftId: string;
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

export function pollExcludeSelectCustomId(draftId: string): string {
  return `${POLL_EXCLUDE_PREFIX}${draftId}`;
}

export function pollConfirmButtonCustomId(draftId: string): string {
  return `${POLL_CONFIRM_PREFIX}${draftId}`;
}

export function pollCancelButtonCustomId(draftId: string): string {
  return `${POLL_CANCEL_PREFIX}${draftId}`;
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

export function parsePollExcludeSelectCustomId(customId: string): string | null {
  return suffix(customId, POLL_EXCLUDE_PREFIX);
}

export function parsePollActionButtonCustomId(
  customId: string,
): PollActionTarget | null {
  const confirmDraft = suffix(customId, POLL_CONFIRM_PREFIX);
  if (confirmDraft) {
    return { action: 'confirm', draftId: confirmDraft };
  }
  const cancelDraft = suffix(customId, POLL_CANCEL_PREFIX);
  if (cancelDraft) {
    return { action: 'cancel', draftId: cancelDraft };
  }
  return null;
}

function suffix(customId: string, prefix: string): string | null {
  if (!customId.startsWith(prefix)) {
    return null;
  }
  const value = customId.slice(prefix.length);
  return value.length > 0 ? value : null;
}
