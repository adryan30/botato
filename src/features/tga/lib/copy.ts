import type {
  TgaDrawResult,
  TgaErrorCode,
  TgaImportResult,
  TgaRosterChange,
  TgaShow,
  TgaStatus,
} from './event/tga-service.js';
import type { PollImportDraft } from './poll/poll-import-draft-store.js';
import type { GiftIdeaList } from './steam/gift-ideas.js';

export function formatTgaError(code: TgaErrorCode, count?: number): string {
  switch (code) {
    case 'name-required':
      return 'Dá um nome para a troca.';
    case 'event-already-open':
      return 'Já existe uma troca aberta neste servidor. Cancele ou sorteie antes de criar outra.';
    case 'no-open-event':
      return 'Não há uma troca aberta.';
    case 'no-current-event':
      return 'Não há uma troca para mostrar.';
    case 'signup-closed':
      return 'Essa troca não está mais aceitando entradas.';
    case 'not-organizer':
      return 'Só quem criou a troca pode fazer isso.';
    case 'not-invited':
      return 'Esta troca está fechada para quem entrou pela enquete.';
    case 'not-participant':
      return 'Você não está nesta troca.';
    case 'participant-missing':
      return 'Essa pessoa não está na troca.';
    case 'roster-locked':
      return 'O sorteio já foi feito. A lista está fechada.';
    case 'too-few-participants':
      return 'Precisa de pelo menos 3 participantes para sortear.';
    case 'too-few-after-drop':
      return 'Com menos de 2 pessoas não dá para refazer o sorteio.';
    case 'pending-steam':
      if (count === 1) {
        return 'Ainda falta 1 pessoa mandar a wishlist da Steam. Veja quem é em `/tga status`.';
      }
      if (count && count > 1) {
        return `Ainda faltam ${count} pessoas mandarem a wishlist da Steam. Veja quem falta em \`/tga status\`.`;
      }
      return 'Ainda falta gente mandar a wishlist da Steam. Veja quem falta em `/tga status`.';
    case 'draw-not-done':
      return 'O sorteio ainda não foi feito.';
    case 'no-drawn-event':
      return 'Não há uma troca sorteada para encerrar.';
    case 'budget-invalid':
      return 'O teto precisa ser um valor em reais, de 1 a 10000.';
    case 'steam-unrecognized':
      return 'Não reconheci esse Steam. Manda o link do perfil, o link da wishlist ou o SteamID64.';
    case 'steam-not-found':
      return 'Não encontrei esse perfil da Steam.';
    case 'steam-taken':
      return 'Essa Steam já está nesta troca.';
    case 'wishlist-not-public':
      return 'Não consegui ler essa wishlist. Ela precisa estar pública e ter pelo menos um jogo.';
    case 'wishlist-unreachable':
      return 'A Steam não respondeu agora. Tente de novo em instantes.';
    case 'match-missing':
      return 'Não achei o seu sorteio. Avisa quem organizou.';
    case 'poll-ref-invalid':
      return 'Não reconheci essa enquete. Mande o link ou o ID da mensagem da enquete.';
    case 'poll-wrong-guild':
      return 'Essa enquete precisa estar neste servidor.';
    case 'poll-not-found':
      return 'Não encontrei a mensagem dessa enquete.';
    case 'not-a-poll':
      return 'Essa mensagem não tem uma enquete do Discord.';
    case 'poll-answer-not-found':
      return 'Não encontrei essa opção na enquete.';
    case 'poll-unreadable':
      return 'Não consegui ler essa enquete. Veja se o Botato tem acesso ao canal.';
    case 'poll-no-voters':
      return 'Ninguém votou nessa opção da enquete.';
    case 'poll-draft-expired':
      return 'Essa seleção expirou. Rode `/tga import` de novo.';
    case 'poll-all-excluded':
      return 'Você excluiu todo mundo. Deixe pelo menos uma pessoa para importar.';
  }
}

export function formatCreatePost(
  eventName: string,
  budgetCents: number | null,
  inviteOnly = false,
  roleId: string | null = null,
): string {
  const budget =
    budgetCents === null ? [] : [`Teto de ${formatReais(budgetCents)}.`];
  const role = roleId === null ? [] : [`Cargo: <@&${roleId}>`];
  const intro = inviteOnly
    ? 'Troca Generosa de Ativos — lista fechada pela enquete. Se você está na lista, mande o link do seu perfil Steam ou da sua wishlist.'
    : 'Troca Generosa de Ativos. Entre com o link do seu perfil Steam ou da sua wishlist.';
  return [
    `✨ **${eventName}**`,
    '',
    intro,
    'A wishlist precisa estar pública e ter pelo menos um jogo.',
    ...budget,
    ...role,
    '',
    'No sorteio, o Botato manda no privado quem você tirou, o link da wishlist e alguns preços.',
  ].join('\n');
}

export function formatClosedPost(
  eventName: string,
  reason: 'drawn' | 'cancelled' | 'ended',
): string {
  if (reason === 'cancelled') {
    return `✨ **${eventName}**\nEsta troca foi cancelada.`;
  }
  if (reason === 'ended') {
    return `✨ **${eventName}**\nEsta troca foi encerrada.`;
  }
  return `✨ **${eventName}**\nSorteio feito. Olhem o privado — ou usem \`/tga show\`.`;
}

export function formatJoined(result: {
  eventName: string;
  wishlistUrl: string;
  updated: boolean;
  linked?: boolean;
}): string {
  const lead = result.updated
    ? `Steam atualizada em **${result.eventName}**.`
    : result.linked
      ? `Steam confirmada em **${result.eventName}**.`
      : `Você entrou em **${result.eventName}**.`;
  return `${lead}\nWishlist: ${result.wishlistUrl}`;
}

export function formatInviteDm(input: {
  eventName: string;
  budgetCents: number | null;
  guildId: string;
  channelId: string;
  messageId: string | null;
}): string {
  const budget =
    input.budgetCents === null
      ? []
      : [`Teto de ${formatReais(input.budgetCents)}.`];
  const action = input.messageId
    ? `Use \`/tga join\` no servidor ou clique em **Mandar Steam** aqui: https://discord.com/channels/${input.guildId}/${input.channelId}/${input.messageId}`
    : 'Use `/tga join` no servidor ou o botão na mensagem da troca.';
  return [
    `✨ **${input.eventName}**`,
    '',
    'Você entrou na lista da Troca Generosa de Ativos pela enquete.',
    'Para participar do sorteio, mande o link do seu perfil Steam ou da sua wishlist pública (com pelo menos um jogo).',
    ...budget,
    '',
    action,
    'Se mudou de ideia, use `/tga leave` no servidor.',
  ].join('\n');
}

export function formatPollPrompt(eventName: string, question: string): string {
  return [
    `Escolha qual opção da enquete vai montar a lista de **${eventName}**:`,
    `> ${question}`,
  ].join('\n');
}

export function formatPollImportPreview(draft: PollImportDraft): string {
  const included = draft.voters.filter(
    (voter) => !draft.excludedUserIds.has(voter.userId),
  );
  const excluded = draft.voters.filter((voter) =>
    draft.excludedUserIds.has(voter.userId),
  );

  const lines = [
    `**${draft.eventName}** — enquete: **${draft.answerText}**`,
    '',
    included.length > 0
      ? `Incluir (${included.length}): ${formatMentionList(included.map((voter) => voter.userId))}`
      : 'Incluir (0): ninguém',
  ];
  if (excluded.length > 0) {
    lines.push(
      `Excluídos (${excluded.length}): ${formatMentionList(excluded.map((voter) => voter.userId))}`,
    );
  }
  lines.push(
    '',
    'Selecione abaixo quem você quer excluir (opcional) e clique em **Importar**.',
  );
  return lines.join('\n');
}

export function formatPollImported(result: TgaImportResult): string {
  const addedPart =
    result.added === 0
      ? 'Ninguém novo entrou'
      : result.added === 1
        ? '1 pessoa nova entrou'
        : `${result.added} pessoas novas entraram`;
  const notes: string[] = [];
  if (result.alreadyIn > 0) {
    notes.push(
      result.alreadyIn === 1
        ? '1 já estava'
        : `${result.alreadyIn} já estavam`,
    );
  }
  if (result.excluded > 0) {
    notes.push(
      result.excluded === 1
        ? '1 excluída'
        : `${result.excluded} excluídas`,
    );
  }
  const notesPart = notes.length > 0 ? ` (${notes.join(', ')})` : '';
  const pendingPart =
    result.pending === 0
      ? 'todos já mandaram a Steam'
      : result.pending === 1
        ? '1 aguardando Steam'
        : `${result.pending} aguardando Steam`;

  const lines = [
    `Lista de **${result.eventName}** atualizada pela enquete (fechada para fora da lista).`,
    `${addedPart}${notesPart} · ${result.total} no total (${pendingPart}).`,
  ];

  if (result.added > 0) {
    if (result.dmFailed === 0) {
      lines.push(
        result.dmDelivered === 1
          ? '1 DM de aviso enviada.'
          : `${result.dmDelivered} DMs de aviso enviadas.`,
      );
    } else {
      lines.push(
        `DMs de aviso: ${result.dmDelivered} enviadas, ${result.dmFailed} não chegaram (${formatMentionList(result.dmFailedUserIds, 20)}).`,
      );
    }
  }

  if (result.roleId) {
    lines.push(
      result.roleFailed > 0
        ? `Cargo: <@&${result.roleId}> (${result.roleFailed} sem cargo).`
        : `Cargo: <@&${result.roleId}>`,
    );
  } else {
    lines.push(
      'Cargo temporário não criado (verifique se o Botato tem permissão de Gerenciar Cargos).',
    );
  }

  return lines.join('\n');
}

function formatMentionList(userIds: readonly string[], limit = 40): string {
  const shown = userIds.slice(0, limit).map((userId) => `<@${userId}>`);
  const extra =
    userIds.length > shown.length
      ? ` e mais ${userIds.length - shown.length}`
      : '';
  return `${shown.join(', ')}${extra}`;
}

export function formatLeft(result: TgaRosterChange): string {
  if (!result.repaired) {
    return `Você saiu de **${result.eventName}**.`;
  }
  const followup = result.dmDelivered
    ? 'Quem tinha você recebeu outro match.'
    : 'Quem tinha você recebeu outro match, mas a DM não chegou.';
  return `Você saiu de **${result.eventName}**. ${followup}`;
}

export function formatRemoved(result: TgaRosterChange): string {
  if (!result.repaired) {
    return `Pessoa removida de **${result.eventName}**.`;
  }
  const followup = result.dmDelivered
    ? 'Quem tinha essa pessoa recebeu outro match.'
    : 'Quem tinha essa pessoa recebeu outro match, mas a DM não chegou.';
  return `Pessoa removida de **${result.eventName}**. ${followup}`;
}

export function formatBought(bought: boolean): string {
  return bought
    ? 'Marcado: você já comprou o presente.'
    : 'Desmarcado. O presente ainda não foi comprado.';
}

export function formatCancelled(eventName: string): string {
  return `**${eventName}** foi cancelada.`;
}

export function formatEnded(eventName: string): string {
  return `**${eventName}** foi encerrada.`;
}

export function formatDrawAnnouncement(result: TgaDrawResult): string {
  if (result.failed === 0) {
    return `Sorteio de **${result.eventName}** feito. Olhem o privado.`;
  }
  const people =
    result.failed === 1
      ? '1 pessoa não recebeu a DM'
      : `${result.failed} pessoas não receberam a DM`;
  return `Sorteio de **${result.eventName}** feito. Olhem o privado. ${people} — usem \`/tga show\`.`;
}

export function formatDrawDm(input: {
  eventName: string;
  targetUserId: string;
  wishlistUrl: string;
  budgetCents: number | null;
  ideas: GiftIdeaList;
  repaired?: boolean;
}): string {
  const changed = input.repaired ? ['Seu sorteio mudou.', ''] : [];
  return [
    `🎁 **${input.eventName}**`,
    '',
    ...changed,
    `Você tirou <@${input.targetUserId}>.`,
    `Wishlist: ${input.wishlistUrl}`,
    '',
    formatGiftIdeas(input.budgetCents, input.ideas),
    '',
    'Se perder esta mensagem, use `/tga show`.',
  ].join('\n');
}

export function formatPingDm(input: {
  eventName: string;
  targetUserId: string;
  wishlistUrl: string;
  budgetCents: number | null;
  ideas: GiftIdeaList;
}): string {
  return [
    `🎁 **${input.eventName}**`,
    '',
    'Você ainda não comprou o presente.',
    '',
    `Você tirou <@${input.targetUserId}>.`,
    `Wishlist: ${input.wishlistUrl}`,
    '',
    formatGiftIdeas(input.budgetCents, input.ideas),
    '',
    'Quando comprar, use `/tga comprei`.',
  ].join('\n');
}

export function formatPingResult(result: {
  notified: readonly string[];
  failed: readonly string[];
}): string {
  if (result.notified.length === 0 && result.failed.length === 0) {
    return 'Todo mundo já marcou o presente como comprado.';
  }
  const lines: string[] = [];
  if (result.notified.length > 0) {
    lines.push(
      `Avisei ${mentions(result.notified)} para comprar o presente.`,
    );
  }
  if (result.failed.length > 0) {
    lines.push(`Não consegui avisar ${mentions(result.failed)}.`);
  }
  return lines.join('\n');
}

function mentions(userIds: readonly string[]): string {
  return userIds.map((userId) => `<@${userId}>`).join(', ');
}

export function formatGiftIdeas(
  budgetCents: number | null,
  list: GiftIdeaList,
): string {
  if (list.ideas.length === 0) {
    return 'Não consegui listar os preços agora.';
  }

  const lines = list.ideas.map((idea) => {
    const sale =
      idea.discountPercent > 0
        ? ` — em promoção (-${idea.discountPercent}%)`
        : '';
    return `• ${idea.name} — ${idea.formattedPrice}${sale}`;
  });
  if (list.budgetMiss && budgetCents !== null) {
    return [
      `Nada da wishlist cabe em ${formatReais(budgetCents)}. As mais desejadas:`,
      ...lines,
    ].join('\n');
  }
  const header =
    budgetCents === null ? 'Ideias:' : `Até ${formatReais(budgetCents)}:`;
  return [header, ...lines].join('\n');
}

export function formatReais(cents: number): string {
  const whole = Math.floor(cents / 100);
  const fraction = Math.abs(cents % 100);
  if (fraction === 0) {
    return `R$ ${whole}`;
  }
  return `R$ ${whole},${String(fraction).padStart(2, '0')}`;
}

export function formatShow(show: TgaShow): string {
  if (show.kind === 'pending-steam') {
    return [
      `Você está na lista de **${show.eventName}**, mas ainda não mandou sua Steam.`,
      'Use `/tga join` ou o botão na mensagem da troca para enviar o link do seu perfil ou wishlist.',
    ].join('\n');
  }
  if (show.kind === 'waiting') {
    return [
      `Você está em **${show.eventName}**.`,
      `Steam: \`${show.steamId64}\``,
      `Wishlist: ${show.wishlistUrl}`,
      'O sorteio ainda não foi feito.',
    ].join('\n');
  }

  return [
    `**${show.eventName}**`,
    `Você tirou <@${show.targetUserId}>.`,
    `Wishlist: ${show.wishlistUrl}`,
    '',
    formatGiftIdeas(show.budgetCents, show.ideas),
  ].join('\n');
}

const STATUS_FIELD_LIMIT = 1024;

export type TgaStatusColumn = {
  name: string;
  value: string;
};

export type TgaStatusTable = {
  title: string;
  description: string | null;
  columns: TgaStatusColumn[];
};

export function formatStatus(status: TgaStatus): TgaStatusTable {
  const phase = status.status === 'open' ? 'aberta' : 'sorteada';
  const title = `${status.eventName} — ${phase}`;
  const roleLine = status.roleId ? `Cargo: <@&${status.roleId}>` : null;
  if (status.entries.length === 0) {
    return {
      title,
      description: [roleLine, 'Ninguém entrou ainda.']
        .filter((line): line is string => line !== null)
        .join('\n'),
      columns: [],
    };
  }

  const columns = [
    {
      name: 'Pessoa',
      lines: status.entries.map((entry) => `<@${entry.userId}>`),
    },
    {
      name: 'Wishlist',
      lines: status.entries.map((entry) =>
        entry.wishlistUrl ? `[wishlist](${entry.wishlistUrl})` : 'pendente',
      ),
    },
  ];
  if (status.status === 'drawn') {
    columns.push({
      name: 'Situação',
      lines: status.entries.map((entry) => {
        const delivery = entry.dmDelivered ? 'DM enviada' : 'DM não chegou';
        const bought = entry.giftBought ? 'comprou' : 'não comprou';
        return `${delivery} · ${bought}`;
      }),
    });
  }

  const pending =
    status.status === 'open'
      ? status.entries.filter((entry) => !entry.wishlistUrl).length
      : 0;
  const pendingLine =
    pending === 0
      ? null
      : pending === 1
        ? `1 de ${status.entries.length} ainda não mandou a Steam.`
        : `${pending} de ${status.entries.length} ainda não mandaram a Steam.`;
  const descriptionParts = [roleLine, pendingLine].filter(
    (line): line is string => line !== null,
  );
  const description =
    descriptionParts.length > 0 ? descriptionParts.join('\n') : null;

  return {
    title,
    description,
    columns: alignStatusColumns(columns),
  };
}

function alignStatusColumns(
  columns: { name: string; lines: string[] }[],
): TgaStatusColumn[] {
  const total = columns[0]?.lines.length ?? 0;
  let count = total;
  while (count > 0 && columnsOverflow(columns, count)) {
    count -= 1;
  }

  const truncated = count < total;
  return columns.map((column) => {
    const lines = column.lines.slice(0, count);
    if (truncated) {
      const withMark = [...lines, '…'];
      if (withMark.join('\n').length <= STATUS_FIELD_LIMIT) {
        lines.push('…');
      }
    }
    return { name: column.name, value: lines.join('\n') || '…' };
  });
}

function columnsOverflow(
  columns: { lines: string[] }[],
  count: number,
): boolean {
  return columns.some(
    (column) => column.lines.slice(0, count).join('\n').length > STATUS_FIELD_LIMIT,
  );
}
