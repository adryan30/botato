import { DiscordAPIError, RESTJSONErrorCodes, type Client, type Message } from 'discord.js';
import type { PollMessageRef } from './parse-message-ref.js';
import type {
  PollSourcePort,
  PollVoter,
  ReadPollResult,
  ReadPollVotersResult,
} from './poll-source-port.js';

const VOTERS_PAGE_SIZE = 100;
const MAX_VOTER_PAGES = 50;

export class DiscordPollSource implements PollSourcePort {
  readonly #client: Client;

  constructor(client: Client) {
    this.#client = client;
  }

  async readPoll(
    guildId: string,
    ref: PollMessageRef,
  ): Promise<ReadPollResult> {
    const fetched = await this.#fetchPollMessage(guildId, ref);
    if (!fetched.ok) {
      return fetched;
    }

    const { poll } = fetched;
    return {
      ok: true,
      poll: {
        channelId: ref.channelId,
        messageId: ref.messageId,
        question: poll.question.text?.trim() || 'Enquete',
        answers: [...poll.answers.values()].map((answer) => ({
          id: answer.id,
          text: answer.text?.trim() || `Opção ${answer.id}`,
          voteCount: answer.voteCount,
        })),
      },
    };
  }

  async readAnswerVoters(
    guildId: string,
    ref: PollMessageRef,
    answerId: number,
  ): Promise<ReadPollVotersResult> {
    const fetched = await this.#fetchPollMessage(guildId, ref);
    if (!fetched.ok) {
      return fetched;
    }

    const answer = fetched.poll.answers.get(answerId);
    if (!answer) {
      return { ok: false, reason: 'answer-not-found' };
    }

    const answerText = answer.text?.trim() || `Opção ${answer.id}`;
    const guild = this.#client.guilds.cache.get(guildId);

    try {
      const seen = new Set<string>();
      const voters: PollVoter[] = [];
      let after: string | undefined;

      for (let page = 0; page < MAX_VOTER_PAGES; page += 1) {
        const batch = await answer.voters.fetch(
          after
            ? { limit: VOTERS_PAGE_SIZE, after }
            : { limit: VOTERS_PAGE_SIZE },
        );
        if (batch.size === 0) {
          break;
        }

        let lastId: string | undefined;
        for (const user of batch.values()) {
          lastId = user.id;
          if (!user.bot && !seen.has(user.id)) {
            seen.add(user.id);
            const memberName = guild?.members.cache.get(user.id)?.displayName;
            const label =
              memberName?.trim() || user.displayName?.trim() || user.username;
            voters.push({
              userId: user.id,
              label,
              username: user.username,
            });
          }
        }

        if (batch.size < VOTERS_PAGE_SIZE || !lastId || lastId === after) {
          break;
        }
        after = lastId;
      }

      return { ok: true, answerText, voters };
    } catch (error) {
      return { ok: false, reason: classifyDiscordError(error) };
    }
  }

  async #fetchPollMessage(
    guildId: string,
    ref: PollMessageRef,
  ): Promise<
    | { ok: true; poll: NonNullable<Message['poll']> }
    | { ok: false; reason: 'not-found' | 'not-a-poll' | 'unreadable' }
  > {
    try {
      const channel = await this.#client.channels.fetch(ref.channelId);
      if (
        !channel ||
        !channel.isTextBased() ||
        channel.isDMBased() ||
        channel.guildId !== guildId
      ) {
        return { ok: false, reason: 'not-found' };
      }

      const message = await channel.messages.fetch(ref.messageId);
      if (!message.poll) {
        return { ok: false, reason: 'not-a-poll' };
      }

      return { ok: true, poll: message.poll };
    } catch (error) {
      return { ok: false, reason: classifyDiscordError(error) };
    }
  }
}

function classifyDiscordError(error: unknown): 'not-found' | 'unreadable' {
  if (error instanceof DiscordAPIError) {
    if (
      error.code === RESTJSONErrorCodes.UnknownChannel ||
      error.code === RESTJSONErrorCodes.UnknownMessage
    ) {
      return 'not-found';
    }
  }
  return 'unreadable';
}
