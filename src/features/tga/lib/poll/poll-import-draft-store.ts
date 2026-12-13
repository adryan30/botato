import { randomUUID } from 'node:crypto';
import type { PollVoter } from './poll-source-port.js';

const DEFAULT_TTL_MS = 15 * 60 * 1000;

export type PollImportDraft = {
  id: string;
  guildId: string;
  eventId: string;
  eventName: string;
  organizerId: string;
  answerText: string;
  voters: PollVoter[];
  excludedUserIds: Set<string>;
};

type StoredDraft = PollImportDraft & {
  expiresAt: number;
};

export class PollImportDraftStore {
  readonly #drafts = new Map<string, StoredDraft>();
  readonly #ttlMs: number;
  readonly #now: () => number;

  constructor(options?: { ttlMs?: number; now?: () => number }) {
    this.#ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
    this.#now = options?.now ?? Date.now;
  }

  create(input: {
    guildId: string;
    eventId: string;
    eventName: string;
    organizerId: string;
    answerText: string;
    voters: readonly PollVoter[];
  }): PollImportDraft {
    this.#prune();
    const id = randomUUID();
    const draft: StoredDraft = {
      id,
      guildId: input.guildId,
      eventId: input.eventId,
      eventName: input.eventName,
      organizerId: input.organizerId,
      answerText: input.answerText,
      voters: input.voters.map((voter) => ({ ...voter })),
      excludedUserIds: new Set(),
      expiresAt: this.#now() + this.#ttlMs,
    };
    this.#drafts.set(id, draft);
    return snapshot(draft);
  }

  get(
    id: string,
    owner: { guildId: string; organizerId: string },
  ): PollImportDraft | null {
    const draft = this.#readOwned(id, owner);
    return draft ? snapshot(draft) : null;
  }

  setExcluded(
    id: string,
    owner: { guildId: string; organizerId: string },
    excludedUserIds: readonly string[],
  ): PollImportDraft | null {
    const draft = this.#readOwned(id, owner);
    if (!draft) {
      return null;
    }
    const validIds = new Set(draft.voters.map((voter) => voter.userId));
    draft.excludedUserIds = new Set(
      excludedUserIds.filter((userId) => validIds.has(userId)),
    );
    draft.expiresAt = this.#now() + this.#ttlMs;
    return snapshot(draft);
  }

  take(
    id: string,
    owner: { guildId: string; organizerId: string },
  ): PollImportDraft | null {
    const draft = this.#readOwned(id, owner);
    if (!draft) {
      return null;
    }
    this.#drafts.delete(id);
    return snapshot(draft);
  }

  delete(id: string, owner: { guildId: string; organizerId: string }): boolean {
    const draft = this.#readOwned(id, owner);
    if (!draft) {
      return false;
    }
    this.#drafts.delete(id);
    return true;
  }

  #readOwned(
    id: string,
    owner: { guildId: string; organizerId: string },
  ): StoredDraft | null {
    const draft = this.#drafts.get(id);
    if (!draft) {
      return null;
    }
    if (draft.expiresAt <= this.#now()) {
      this.#drafts.delete(id);
      return null;
    }
    if (
      draft.guildId !== owner.guildId ||
      draft.organizerId !== owner.organizerId
    ) {
      return null;
    }
    return draft;
  }

  #prune(): void {
    const now = this.#now();
    for (const [id, draft] of this.#drafts) {
      if (draft.expiresAt <= now) {
        this.#drafts.delete(id);
      }
    }
  }
}

export function includedVoterIds(draft: PollImportDraft): string[] {
  return draft.voters
    .filter((voter) => !draft.excludedUserIds.has(voter.userId))
    .map((voter) => voter.userId);
}

function snapshot(draft: StoredDraft): PollImportDraft {
  return {
    id: draft.id,
    guildId: draft.guildId,
    eventId: draft.eventId,
    eventName: draft.eventName,
    organizerId: draft.organizerId,
    answerText: draft.answerText,
    voters: draft.voters.map((voter) => ({ ...voter })),
    excludedUserIds: new Set(draft.excludedUserIds),
  };
}
