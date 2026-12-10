import type { PollMessageRef } from './parse-message-ref.js';

export type PollAnswerOption = {
  id: number;
  text: string;
  voteCount: number;
};

export type TgaPollSummary = {
  channelId: string;
  messageId: string;
  question: string;
  answers: PollAnswerOption[];
};

export type ReadPollResult =
  | { ok: true; poll: TgaPollSummary }
  | { ok: false; reason: 'not-found' | 'not-a-poll' | 'unreadable' };

export type ReadPollVotersResult =
  | { ok: true; userIds: string[] }
  | {
      ok: false;
      reason: 'not-found' | 'not-a-poll' | 'answer-not-found' | 'unreadable';
    };

export type PollSourcePort = {
  readPoll(guildId: string, ref: PollMessageRef): Promise<ReadPollResult>;
  readAnswerVoters(
    guildId: string,
    ref: PollMessageRef,
    answerId: number,
  ): Promise<ReadPollVotersResult>;
};
