import { randomUUID } from 'node:crypto';
import type { DirectMessagePort } from '../delivery/direct-message-port.js';
import { formatDrawDm, formatInviteDm, formatPingDm } from '../copy.js';
import {
  parseMessageRef,
  type PollMessageRef,
} from '../poll/parse-message-ref.js';
import {
  includedVoterIds,
  PollImportDraftStore,
  type PollImportDraft,
} from '../poll/poll-import-draft-store.js';
import type {
  PollSourcePort,
  TgaPollSummary,
} from '../poll/poll-source-port.js';
import {
  formatEventRoleName,
  type EventRolePort,
} from '../role/event-role-port.js';
import { repairCycle } from './repair-cycle.js';
import {
  parseGiftIdeas,
  priceLookupLimit,
  selectGiftIdeas,
  wishlistRank,
  type GiftIdeaList,
} from '../steam/gift-ideas.js';
import {
  parseSteamInput,
  wishlistUrlFor,
} from '../steam/parse-steam-input.js';
import type { SteamWishlistPort } from '../steam/steam-wishlist-port.js';
import { assignCycle } from './assign-cycle.js';
import {
  TgaConflictError,
  type TgaEventRecord,
  type TgaParticipantRecord,
  type TgaStore,
} from './tga-store.js';

export type TgaErrorCode =
  | 'name-required'
  | 'event-already-open'
  | 'no-open-event'
  | 'no-current-event'
  | 'signup-closed'
  | 'not-organizer'
  | 'not-invited'
  | 'not-participant'
  | 'participant-missing'
  | 'roster-locked'
  | 'too-few-participants'
  | 'too-few-after-drop'
  | 'pending-steam'
  | 'draw-not-done'
  | 'no-drawn-event'
  | 'budget-invalid'
  | 'steam-unrecognized'
  | 'steam-not-found'
  | 'steam-taken'
  | 'wishlist-not-public'
  | 'wishlist-unreachable'
  | 'match-missing'
  | 'poll-ref-invalid'
  | 'poll-wrong-guild'
  | 'poll-not-found'
  | 'not-a-poll'
  | 'poll-answer-not-found'
  | 'poll-unreadable'
  | 'poll-no-voters'
  | 'poll-draft-expired'
  | 'poll-all-excluded';

export class TgaError extends Error {
  readonly code: TgaErrorCode;
  readonly count?: number;

  constructor(code: TgaErrorCode, count?: number) {
    super(code);
    this.name = 'TgaError';
    this.code = code;
    this.count = count;
  }
}

export type TgaEventSummary = {
  id: string;
  name: string;
  channelId: string;
  messageId: string | null;
  roleId: string | null;
};

export type TgaJoinResult = {
  eventName: string;
  steamId64: string;
  wishlistUrl: string;
  updated: boolean;
  linked: boolean;
};

export type TgaRosterChange = {
  eventName: string;
  repaired: boolean;
  dmDelivered: boolean | null;
};

export type TgaBoughtResult = {
  eventName: string;
  bought: boolean;
};

export type TgaShow =
  | {
      kind: 'pending-steam';
      eventName: string;
    }
  | {
      kind: 'waiting';
      eventName: string;
      steamId64: string;
      wishlistUrl: string;
    }
  | {
      kind: 'drawn';
      eventName: string;
      targetUserId: string;
      wishlistUrl: string;
      budgetCents: number | null;
      ideas: GiftIdeaList;
    };

export type TgaStatusEntry = {
  userId: string;
  steamId64: string | null;
  wishlistUrl: string | null;
  dmDelivered: boolean;
  giftBought: boolean;
};

export type TgaStatus = {
  eventName: string;
  status: 'open' | 'drawn';
  roleId: string | null;
  entries: TgaStatusEntry[];
};

export type TgaImportResult = {
  eventId: string;
  eventName: string;
  channelId: string;
  messageId: string | null;
  roleId: string | null;
  budgetCents: number | null;
  added: number;
  alreadyIn: number;
  excluded: number;
  total: number;
  pending: number;
  dmDelivered: number;
  dmFailed: number;
  dmFailedUserIds: string[];
  roleFailed: number;
};

export type TgaDrawResult = {
  eventName: string;
  channelId: string;
  messageId: string | null;
  delivered: number;
  failed: number;
};

const MINIMUM_SIGNUPS = 3;
const EMPTY_IDEAS: GiftIdeaList = { budgetMiss: false, ideas: [] };

export class TgaService {
  readonly #store: TgaStore;
  readonly #steam: SteamWishlistPort;
  readonly #dms: DirectMessagePort;
  readonly #polls: PollSourcePort;
  readonly #roles: EventRolePort;
  readonly #pollDrafts: PollImportDraftStore;
  readonly #random: () => number;

  constructor(
    store: TgaStore,
    steam: SteamWishlistPort,
    dms: DirectMessagePort,
    polls: PollSourcePort,
    roles: EventRolePort,
    random: () => number = Math.random,
    pollDrafts: PollImportDraftStore = new PollImportDraftStore(),
  ) {
    this.#store = store;
    this.#steam = steam;
    this.#dms = dms;
    this.#polls = polls;
    this.#roles = roles;
    this.#pollDrafts = pollDrafts;
    this.#random = random;
  }

  async createEvent(input: {
    guildId: string;
    organizerId: string;
    name: string;
    channelId: string;
    budgetCents?: number | null;
  }): Promise<TgaEventSummary> {
    const name = input.name.trim();
    if (!name) {
      throw new TgaError('name-required');
    }
    const budgetCents = input.budgetCents ?? null;
    if (
      budgetCents !== null &&
      (!Number.isInteger(budgetCents) ||
        budgetCents < 100 ||
        budgetCents > 1_000_000)
    ) {
      throw new TgaError('budget-invalid');
    }

    const open = await this.#store.getOpenEvent(input.guildId);
    if (open) {
      throw new TgaError('event-already-open');
    }

    const event: TgaEventRecord = {
      id: randomUUID(),
      guildId: input.guildId,
      name,
      organizerId: input.organizerId,
      status: 'open',
      channelId: input.channelId,
      messageId: null,
      roleId: null,
      budgetCents,
      inviteOnly: false,
      createdAt: new Date(),
    };

    try {
      await this.#store.insertEvent(event);
    } catch (error) {
      if (error instanceof TgaConflictError) {
        throw new TgaError('event-already-open');
      }
      throw error;
    }

    const roleId = await this.#roles.create(
      input.guildId,
      formatEventRoleName(name),
    );
    if (roleId) {
      await this.#store.setRoleId(event.id, roleId);
      event.roleId = roleId;
    }

    return summarize(event);
  }

  async attachSignupMessage(eventId: string, messageId: string): Promise<void> {
    await this.#store.setMessageId(eventId, messageId);
  }

  async inspectPoll(input: {
    guildId: string;
    channelId: string;
    pollInput: string;
  }): Promise<TgaPollSummary> {
    const parsed = parseMessageRef(input.pollInput, {
      guildId: input.guildId,
      channelId: input.channelId,
    });
    if (!parsed.ok) {
      throw new TgaError(
        parsed.reason === 'wrong-guild'
          ? 'poll-wrong-guild'
          : 'poll-ref-invalid',
      );
    }

    const result = await this.#polls.readPoll(input.guildId, parsed.ref);
    if (!result.ok) {
      throw new TgaError(pollReadError(result.reason));
    }
    if (result.poll.answers.length === 0) {
      throw new TgaError('not-a-poll');
    }
    return result.poll;
  }

  async preparePollImport(input: {
    guildId: string;
    organizerId: string;
    channelId: string;
    pollInput: string;
  }): Promise<{ event: TgaEventSummary; poll: TgaPollSummary }> {
    const open = await this.#requireOpen(input.guildId);
    this.#requireOrganizer(open, input.organizerId);
    const poll = await this.inspectPoll({
      guildId: input.guildId,
      channelId: input.channelId,
      pollInput: input.pollInput,
    });
    return { event: summarize(open), poll };
  }

  async startPollImportReview(input: {
    guildId: string;
    organizerId: string;
    ref: PollMessageRef;
    answerId: number;
    eventId?: string;
  }): Promise<PollImportDraft> {
    const open = await this.#requireOpen(input.guildId);
    if (input.eventId && input.eventId !== open.id) {
      throw new TgaError('signup-closed');
    }
    this.#requireOrganizer(open, input.organizerId);

    const result = await this.#polls.readAnswerVoters(
      input.guildId,
      input.ref,
      input.answerId,
    );
    if (!result.ok) {
      throw new TgaError(pollReadError(result.reason));
    }

    const seen = new Set<string>();
    const voters = result.voters.filter((voter) => {
      if (!voter.userId || seen.has(voter.userId)) {
        return false;
      }
      seen.add(voter.userId);
      return true;
    });
    if (voters.length === 0) {
      throw new TgaError('poll-no-voters');
    }

    return this.#pollDrafts.create({
      guildId: open.guildId,
      eventId: open.id,
      eventName: open.name,
      organizerId: input.organizerId,
      answerText: result.answerText,
      voters,
    });
  }

  updatePollImportExclusions(input: {
    guildId: string;
    organizerId: string;
    draftId: string;
    excludedUserIds: readonly string[];
  }): PollImportDraft {
    const draft = this.#pollDrafts.setExcluded(
      input.draftId,
      { guildId: input.guildId, organizerId: input.organizerId },
      input.excludedUserIds,
    );
    if (!draft) {
      throw new TgaError('poll-draft-expired');
    }
    return draft;
  }

  async confirmPollImport(input: {
    guildId: string;
    organizerId: string;
    draftId: string;
  }): Promise<TgaImportResult> {
    const owner = { guildId: input.guildId, organizerId: input.organizerId };
    const draft = this.#pollDrafts.get(input.draftId, owner);
    if (!draft) {
      throw new TgaError('poll-draft-expired');
    }

    const included = includedVoterIds(draft);
    if (included.length === 0) {
      throw new TgaError('poll-all-excluded');
    }

    const result = await this.#importParticipants({
      guildId: input.guildId,
      organizerId: input.organizerId,
      eventId: draft.eventId,
      userIds: included,
      excludedCount: draft.excludedUserIds.size,
    });
    this.#pollDrafts.delete(input.draftId, owner);
    return result;
  }

  cancelPollImport(input: {
    guildId: string;
    organizerId: string;
    draftId: string;
  }): void {
    this.#pollDrafts.delete(input.draftId, {
      guildId: input.guildId,
      organizerId: input.organizerId,
    });
  }

  async importPollAnswer(input: {
    guildId: string;
    organizerId: string;
    ref: PollMessageRef;
    answerId: number;
    eventId?: string;
    excludeUserIds?: readonly string[];
  }): Promise<TgaImportResult> {
    const open = await this.#requireOpen(input.guildId);
    if (input.eventId && input.eventId !== open.id) {
      throw new TgaError('signup-closed');
    }
    this.#requireOrganizer(open, input.organizerId);

    const voters = await this.#polls.readAnswerVoters(
      input.guildId,
      input.ref,
      input.answerId,
    );
    if (!voters.ok) {
      throw new TgaError(pollReadError(voters.reason));
    }

    const uniqueUserIds = [
      ...new Set(
        voters.voters
          .map((voter) => voter.userId)
          .filter((userId) => userId.length > 0),
      ),
    ];
    if (uniqueUserIds.length === 0) {
      throw new TgaError('poll-no-voters');
    }

    const excludedSet = new Set(input.excludeUserIds ?? []);
    const includedUserIds = uniqueUserIds.filter(
      (userId) => !excludedSet.has(userId),
    );
    const excludedCount = uniqueUserIds.length - includedUserIds.length;
    if (includedUserIds.length === 0) {
      throw new TgaError('poll-all-excluded');
    }

    return this.#importParticipants({
      guildId: input.guildId,
      organizerId: input.organizerId,
      eventId: open.id,
      userIds: includedUserIds,
      excludedCount,
    });
  }

  async #importParticipants(input: {
    guildId: string;
    organizerId: string;
    eventId: string;
    userIds: readonly string[];
    excludedCount: number;
  }): Promise<TgaImportResult> {
    const open = await this.#requireOpen(input.guildId);
    if (input.eventId !== open.id) {
      throw new TgaError('signup-closed');
    }
    this.#requireOrganizer(open, input.organizerId);

    const uniqueUserIds = [
      ...new Set(input.userIds.filter((userId) => userId.length > 0)),
    ];
    if (uniqueUserIds.length === 0) {
      throw new TgaError('poll-no-voters');
    }

    const addedUserIds = await this.#store.importParticipants(
      open.id,
      uniqueUserIds,
    );
    if (addedUserIds === null) {
      throw new TgaError('no-open-event');
    }

    let dmDelivered = 0;
    const dmFailedUserIds: string[] = [];
    for (const userId of addedUserIds) {
      const sent = await this.#dms.send(
        userId,
        formatInviteDm({
          eventName: open.name,
          budgetCents: open.budgetCents,
          guildId: open.guildId,
          channelId: open.channelId,
          messageId: open.messageId,
        }),
      );
      if (sent) {
        dmDelivered += 1;
      } else {
        dmFailedUserIds.push(userId);
      }
    }

    const all = await this.#store.listParticipants(open.id);
    const pending = all.filter((participant) => !hasLinkedSteam(participant)).length;

    const { roleId, created } = await this.#ensureRole(open);
    let roleFailed = 0;
    if (roleId) {
      const roleTargets = created
        ? all.map((participant) => participant.userId)
        : addedUserIds;
      for (const userId of roleTargets) {
        const assigned = await this.#roles.addMember(
          open.guildId,
          roleId,
          userId,
        );
        if (!assigned) {
          roleFailed += 1;
        }
      }
    }

    return {
      eventId: open.id,
      eventName: open.name,
      channelId: open.channelId,
      messageId: open.messageId,
      roleId,
      budgetCents: open.budgetCents,
      added: addedUserIds.length,
      alreadyIn: uniqueUserIds.length - addedUserIds.length,
      excluded: input.excludedCount,
      total: all.length,
      pending,
      dmDelivered,
      dmFailed: dmFailedUserIds.length,
      dmFailedUserIds,
      roleFailed,
    };
  }

  async join(input: {
    guildId: string;
    userId: string;
    steamInput: string;
    eventId?: string;
  }): Promise<TgaJoinResult> {
    const open = await this.#requireOpen(input.guildId);
    if (input.eventId && input.eventId !== open.id) {
      throw new TgaError('signup-closed');
    }

    if (open.inviteOnly) {
      const invited = await this.#store.getParticipant(open.id, input.userId);
      if (!invited) {
        throw new TgaError('not-invited');
      }
    }

    const steamId64 = await this.#resolvePublicSteam(input.steamInput);
    const signups = await this.#store.listParticipants(open.id);
    const taken = signups.find(
      (signup) =>
        signup.steamId64 === steamId64 && signup.userId !== input.userId,
    );
    if (taken) {
      throw new TgaError('steam-taken');
    }

    const wishlistUrl = wishlistUrlFor(steamId64);
    const outcome = await this.#store.upsertParticipant({
      eventId: open.id,
      userId: input.userId,
      steamId64,
      wishlistUrl,
    });

    if (outcome === 'inserted' || outcome === 'linked') {
      const { roleId, created } = await this.#ensureRole(open);
      if (roleId) {
        const targets = created
          ? [...new Set([...signups.map((signup) => signup.userId), input.userId])]
          : [input.userId];
        for (const userId of targets) {
          await this.#roles.addMember(open.guildId, roleId, userId);
        }
      }
    }

    return {
      eventName: open.name,
      steamId64,
      wishlistUrl,
      updated: outcome === 'updated',
      linked: outcome === 'linked',
    };
  }

  async leave(input: {
    guildId: string;
    userId: string;
  }): Promise<TgaRosterChange> {
    const open = await this.#store.getOpenEvent(input.guildId);
    if (open) {
      const removed = await this.#store.deleteParticipant(open.id, input.userId);
      if (!removed) {
        throw new TgaError('not-participant');
      }
      if (open.roleId) {
        await this.#roles.removeMember(open.guildId, open.roleId, input.userId);
      }
      return { eventName: open.name, repaired: false, dmDelivered: null };
    }

    const drawn = await this.#store.getLatestDrawnEvent(input.guildId);
    if (!drawn) {
      throw new TgaError('no-open-event');
    }
    return this.#dropFromDraw(drawn, input.userId, 'not-participant');
  }

  async remove(input: {
    guildId: string;
    organizerId: string;
    userId: string;
  }): Promise<TgaRosterChange> {
    const open = await this.#store.getOpenEvent(input.guildId);
    if (open) {
      this.#requireOrganizer(open, input.organizerId);
      const removed = await this.#store.deleteParticipant(open.id, input.userId);
      if (!removed) {
        throw new TgaError('participant-missing');
      }
      if (open.roleId) {
        await this.#roles.removeMember(open.guildId, open.roleId, input.userId);
      }
      return { eventName: open.name, repaired: false, dmDelivered: null };
    }

    const drawn = await this.#store.getLatestDrawnEvent(input.guildId);
    if (!drawn) {
      throw new TgaError('no-open-event');
    }
    this.#requireOrganizer(drawn, input.organizerId);
    return this.#dropFromDraw(drawn, input.userId, 'participant-missing');
  }

  async cancel(input: {
    guildId: string;
    organizerId: string;
  }): Promise<TgaEventSummary> {
    const open = await this.#requireOpen(input.guildId);
    this.#requireOrganizer(open, input.organizerId);
    const cancelled = await this.#store.setStatus(open.id, 'open', 'cancelled');
    if (!cancelled) {
      throw new TgaError('no-open-event');
    }
    const roleId = await this.#deleteRole(open);
    return summarize({ ...open, status: 'cancelled', roleId });
  }

  async end(input: {
    guildId: string;
    organizerId: string;
  }): Promise<TgaEventSummary> {
    const drawn = await this.#store.getLatestDrawnEvent(input.guildId);
    if (!drawn) {
      throw new TgaError('no-drawn-event');
    }
    this.#requireOrganizer(drawn, input.organizerId);
    const ended = await this.#store.setStatus(drawn.id, 'drawn', 'ended');
    if (!ended) {
      throw new TgaError('no-drawn-event');
    }
    const roleId = await this.#deleteRole(drawn);
    return summarize({ ...drawn, status: 'ended', roleId });
  }

  async draw(input: {
    guildId: string;
    organizerId: string;
  }): Promise<TgaDrawResult> {
    const open = await this.#requireOpen(input.guildId);
    this.#requireOrganizer(open, input.organizerId);

    const signups = await this.#store.listParticipants(open.id);
    if (signups.length < MINIMUM_SIGNUPS) {
      throw new TgaError('too-few-participants');
    }
    const linked = signups.filter(hasLinkedSteam);
    const pendingCount = signups.length - linked.length;
    if (pendingCount > 0) {
      throw new TgaError('pending-steam', pendingCount);
    }

    const pairs = assignCycle(linked, this.#random).map((pair) => ({
      userId: pair.giver.userId,
      targetUserId: pair.receiver.userId,
      wishlistUrl: pair.receiver.wishlistUrl,
    }));

    const committed = await this.#store.commitDraw(
      open.id,
      pairs.map((pair) => ({
        userId: pair.userId,
        targetUserId: pair.targetUserId,
      })),
    );
    if (!committed) {
      throw new TgaError('no-open-event');
    }

    const ideasByUser = new Map<string, GiftIdeaList>();
    await Promise.all(
      linked.map(async (signup) => {
        const ideas = await this.#snapshotIdeas(
          signup.steamId64,
          open.budgetCents,
        );
        ideasByUser.set(signup.userId, ideas);
        await this.#store.setGiftIdeas(
          open.id,
          signup.userId,
          JSON.stringify(ideas),
        );
      }),
    );

    let delivered = 0;
    let failed = 0;
    for (const pair of pairs) {
      const sent = await this.#dms.send(
        pair.userId,
        formatDrawDm({
          eventName: open.name,
          targetUserId: pair.targetUserId,
          wishlistUrl: pair.wishlistUrl,
          budgetCents: open.budgetCents,
          ideas: ideasByUser.get(pair.targetUserId) ?? EMPTY_IDEAS,
        }),
      );
      if (!sent) {
        failed += 1;
        continue;
      }
      delivered += 1;
      await this.#store.markDmDelivered(open.id, pair.userId);
    }

    return {
      eventName: open.name,
      channelId: open.channelId,
      messageId: open.messageId,
      delivered,
      failed,
    };
  }

  async show(input: { guildId: string; userId: string }): Promise<TgaShow> {
    const event = await this.#requireCurrent(input.guildId);
    const signup = await this.#store.getParticipant(event.id, input.userId);
    if (!signup) {
      throw new TgaError('not-participant');
    }

    if (event.status === 'open') {
      if (!hasLinkedSteam(signup)) {
        return {
          kind: 'pending-steam',
          eventName: event.name,
        };
      }
      return {
        kind: 'waiting',
        eventName: event.name,
        steamId64: signup.steamId64,
        wishlistUrl: signup.wishlistUrl,
      };
    }

    if (!signup.targetUserId) {
      throw new TgaError('match-missing');
    }

    const target = await this.#store.getParticipant(
      event.id,
      signup.targetUserId,
    );
    if (!target || !hasLinkedSteam(target)) {
      throw new TgaError('match-missing');
    }

    return {
      kind: 'drawn',
      eventName: event.name,
      targetUserId: target.userId,
      wishlistUrl: target.wishlistUrl,
      budgetCents: event.budgetCents,
      ideas: parseGiftIdeas(target.giftIdeas),
    };
  }

  async toggleBought(input: {
    guildId: string;
    userId: string;
  }): Promise<TgaBoughtResult> {
    const event = await this.#requireCurrent(input.guildId);
    if (event.status !== 'drawn') {
      throw new TgaError('draw-not-done');
    }
    const signup = await this.#store.getParticipant(event.id, input.userId);
    if (!signup) {
      throw new TgaError('not-participant');
    }
    if (!signup.targetUserId) {
      throw new TgaError('match-missing');
    }
    const bought = !signup.giftBought;
    await this.#store.setGiftBought(event.id, input.userId, bought);
    return { eventName: event.name, bought };
  }

  async ping(input: {
    guildId: string;
    organizerId: string;
  }): Promise<{ notified: string[]; failed: string[] }> {
    const event = await this.#requireCurrent(input.guildId);
    this.#requireOrganizer(event, input.organizerId);
    if (event.status !== 'drawn') {
      throw new TgaError('draw-not-done');
    }

    const signups = await this.#store.listParticipants(event.id);
    const notified: string[] = [];
    const failed: string[] = [];
    for (const giver of signups) {
      if (giver.giftBought || !giver.targetUserId) {
        continue;
      }
      const target = signups.find(
        (signup) => signup.userId === giver.targetUserId,
      );
      if (!target || !hasLinkedSteam(target)) {
        failed.push(giver.userId);
        continue;
      }
      const sent = await this.#dms.send(
        giver.userId,
        formatPingDm({
          eventName: event.name,
          targetUserId: target.userId,
          wishlistUrl: target.wishlistUrl,
          budgetCents: event.budgetCents,
          ideas: parseGiftIdeas(target.giftIdeas),
        }),
      );
      if (sent) {
        notified.push(giver.userId);
      } else {
        failed.push(giver.userId);
      }
    }
    return { notified, failed };
  }

  async status(input: {
    guildId: string;
    organizerId: string;
  }): Promise<TgaStatus> {
    const event = await this.#requireCurrent(input.guildId);
    this.#requireOrganizer(event, input.organizerId);
    const signups = await this.#store.listParticipants(event.id);
    return {
      eventName: event.name,
      status: event.status === 'drawn' ? 'drawn' : 'open',
      roleId: event.roleId,
      entries: signups.map((signup) => ({
        userId: signup.userId,
        steamId64: signup.steamId64,
        wishlistUrl: signup.wishlistUrl,
        dmDelivered: signup.dmDelivered,
        giftBought: signup.giftBought,
      })),
    };
  }

  async #dropFromDraw(
    event: TgaEventRecord,
    userId: string,
    missing: 'not-participant' | 'participant-missing',
  ): Promise<TgaRosterChange> {
    const signups = await this.#store.listParticipants(event.id);
    const repair = repairCycle(signups, userId);
    if (!repair.ok) {
      const present = signups.some((signup) => signup.userId === userId);
      if (!present) {
        throw new TgaError(missing);
      }
      throw new TgaError(
        repair.reason === 'too-small' ? 'too-few-after-drop' : 'match-missing',
      );
    }

    const applied = await this.#store.applyRepair(event.id, {
      removedUserId: userId,
      giverUserId: repair.giverUserId,
      newTargetUserId: repair.newTargetUserId,
    });
    if (!applied) {
      throw new TgaError('match-missing');
    }
    if (event.roleId) {
      await this.#roles.removeMember(event.guildId, event.roleId, userId);
    }

    const target = await this.#store.getParticipant(
      event.id,
      repair.newTargetUserId,
    );
    if (!target || !hasLinkedSteam(target)) {
      throw new TgaError('match-missing');
    }
    const ideas = await this.#snapshotIdeas(target.steamId64, event.budgetCents);
    await this.#store.setGiftIdeas(
      event.id,
      target.userId,
      JSON.stringify(ideas),
    );
    const sent = await this.#dms.send(
      repair.giverUserId,
      formatDrawDm({
        eventName: event.name,
        targetUserId: target.userId,
        wishlistUrl: target.wishlistUrl,
        budgetCents: event.budgetCents,
        ideas,
        repaired: true,
      }),
    );
    if (sent) {
      await this.#store.markDmDelivered(event.id, repair.giverUserId);
    }
    return { eventName: event.name, repaired: true, dmDelivered: sent };
  }

  async #ensureRole(
    event: TgaEventRecord,
  ): Promise<{ roleId: string | null; created: boolean }> {
    if (event.roleId) {
      return { roleId: event.roleId, created: false };
    }
    const roleId = await this.#roles.create(
      event.guildId,
      formatEventRoleName(event.name),
    );
    if (!roleId) {
      return { roleId: null, created: false };
    }
    await this.#store.setRoleId(event.id, roleId);
    return { roleId, created: true };
  }

  async #deleteRole(event: TgaEventRecord): Promise<string | null> {
    if (!event.roleId) {
      return null;
    }
    const deleted = await this.#roles.delete(event.guildId, event.roleId);
    if (!deleted) {
      return event.roleId;
    }
    await this.#store.setRoleId(event.id, null);
    return null;
  }

  async #snapshotIdeas(
    steamId64: string,
    budgetCents: number | null,
  ): Promise<GiftIdeaList> {
    try {
      const wishlist = await this.#steam.readWishlist(steamId64);
      if (!wishlist.ok) {
        return EMPTY_IDEAS;
      }
      const ranked = wishlistRank(wishlist.items).slice(
        0,
        priceLookupLimit(budgetCents),
      );
      const prices = await this.#steam.lookupPrices(
        ranked.map((item) => item.appId),
      );
      if (!prices.ok) {
        return EMPTY_IDEAS;
      }
      return selectGiftIdeas(ranked, prices.prices, budgetCents);
    } catch {
      return EMPTY_IDEAS;
    }
  }

  async #requireOpen(guildId: string): Promise<TgaEventRecord> {
    const open = await this.#store.getOpenEvent(guildId);
    if (open) {
      return open;
    }
    const drawn = await this.#store.getLatestDrawnEvent(guildId);
    if (drawn) {
      throw new TgaError('roster-locked');
    }
    throw new TgaError('no-open-event');
  }

  async #requireCurrent(guildId: string): Promise<TgaEventRecord> {
    const open = await this.#store.getOpenEvent(guildId);
    if (open) {
      return open;
    }
    const drawn = await this.#store.getLatestDrawnEvent(guildId);
    if (!drawn) {
      throw new TgaError('no-current-event');
    }
    return drawn;
  }

  #requireOrganizer(event: TgaEventRecord, organizerId: string): void {
    if (event.organizerId !== organizerId) {
      throw new TgaError('not-organizer');
    }
  }

  async #resolvePublicSteam(steamInput: string): Promise<string> {
    const parsed = parseSteamInput(steamInput);
    if (!parsed) {
      throw new TgaError('steam-unrecognized');
    }

    let steamId64: string;
    if (parsed.kind === 'steamid64') {
      steamId64 = parsed.steamId64;
    } else {
      const lookup = await this.#steam.resolveVanity(parsed.vanity);
      if (!lookup.ok) {
        throw new TgaError(
          lookup.reason === 'not-found'
            ? 'steam-not-found'
            : 'wishlist-unreachable',
        );
      }
      steamId64 = lookup.steamId64;
    }

    const visibility = await this.#steam.readVisibility(steamId64);
    if (!visibility.ok) {
      throw new TgaError(
        visibility.reason === 'hidden'
          ? 'wishlist-not-public'
          : 'wishlist-unreachable',
      );
    }

    return steamId64;
  }
}

function summarize(event: TgaEventRecord): TgaEventSummary {
  return {
    id: event.id,
    name: event.name,
    channelId: event.channelId,
    messageId: event.messageId,
    roleId: event.roleId,
  };
}

type LinkedParticipant = TgaParticipantRecord & {
  steamId64: string;
  wishlistUrl: string;
};

function hasLinkedSteam(
  participant: TgaParticipantRecord,
): participant is LinkedParticipant {
  return participant.steamId64 !== null && participant.wishlistUrl !== null;
}

function pollReadError(
  reason: 'not-found' | 'not-a-poll' | 'answer-not-found' | 'unreadable',
): TgaErrorCode {
  switch (reason) {
    case 'not-found':
      return 'poll-not-found';
    case 'not-a-poll':
      return 'not-a-poll';
    case 'answer-not-found':
      return 'poll-answer-not-found';
    case 'unreadable':
      return 'poll-unreadable';
  }
}
