import type { PollMessageRef } from './parse-message-ref.js';
import type {
  PollSourcePort,
  PollVoter,
  ReadPollResult,
  ReadPollVotersResult,
  TgaPollSummary,
} from './poll-source-port.js';

type StoredPoll = {
  guildId: string;
  poll: TgaPollSummary;
  votersByAnswer: Map<number, PollVoter[]>;
};

export class FakePollSource implements PollSourcePort {
  readonly polls = new Map<string, StoredPoll>();
  readonly readErrors = new Map<
    string,
    'not-found' | 'not-a-poll' | 'unreadable'
  >();

  setPoll(
    guildId: string,
    poll: TgaPollSummary,
    votersByAnswer: Record<number, readonly (string | PollVoter)[]>,
  ): void {
    this.polls.set(keyOf(poll), {
      guildId,
      poll,
      votersByAnswer: new Map(
        Object.entries(votersByAnswer).map(([id, voters]) => [
          Number(id),
          voters.map((voter) =>
            typeof voter === 'string'
              ? { userId: voter, label: voter }
              : { ...voter },
          ),
        ]),
      ),
    });
  }

  async readPoll(
    guildId: string,
    ref: PollMessageRef,
  ): Promise<ReadPollResult> {
    const key = keyOf(ref);
    const forced = this.readErrors.get(key);
    if (forced) {
      return { ok: false, reason: forced };
    }
    const stored = this.polls.get(key);
    if (!stored || stored.guildId !== guildId) {
      return { ok: false, reason: 'not-found' };
    }
    return {
      ok: true,
      poll: {
        ...stored.poll,
        answers: stored.poll.answers.map((answer) => ({ ...answer })),
      },
    };
  }

  async readAnswerVoters(
    guildId: string,
    ref: PollMessageRef,
    answerId: number,
  ): Promise<ReadPollVotersResult> {
    const key = keyOf(ref);
    const forced = this.readErrors.get(key);
    if (forced) {
      return { ok: false, reason: forced };
    }
    const stored = this.polls.get(key);
    if (!stored || stored.guildId !== guildId) {
      return { ok: false, reason: 'not-found' };
    }
    const answer = stored.poll.answers.find(
      (candidate) => candidate.id === answerId,
    );
    if (!answer) {
      return { ok: false, reason: 'answer-not-found' };
    }
    return {
      ok: true,
      answerText: answer.text,
      voters: (stored.votersByAnswer.get(answerId) ?? []).map((voter) => ({
        ...voter,
      })),
    };
  }
}

function keyOf(ref: PollMessageRef): string {
  return `${ref.channelId}:${ref.messageId}`;
}
