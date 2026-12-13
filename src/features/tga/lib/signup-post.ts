import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  type Client,
  type MessageActionRowComponentBuilder,
} from 'discord.js';
import type { PollImportDraft } from './poll/poll-import-draft-store.js';
import type { TgaPollSummary } from './poll/poll-source-port.js';
import {
  joinButtonCustomId,
  joinModalCustomId,
  pollCancelButtonCustomId,
  pollConfirmButtonCustomId,
  pollExcludeSelectCustomId,
  pollSelectCustomId,
} from './signup-ids.js';

export function joinButtonRow(
  eventId: string,
  inviteOnly = false,
): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(joinButtonCustomId(eventId))
      .setLabel(inviteOnly ? 'Mandar Steam' : 'Entrar')
      .setStyle(ButtonStyle.Primary),
  );
}

export function pollAnswerSelectRow(
  eventId: string,
  poll: TgaPollSummary,
): ActionRowBuilder<StringSelectMenuBuilder> {
  const options = poll.answers.slice(0, 25).map((answer) =>
    new StringSelectMenuOptionBuilder()
      .setLabel(truncate(answer.text, 100))
      .setValue(String(answer.id))
      .setDescription(
        answer.voteCount === 1 ? '1 voto' : `${answer.voteCount} votos`,
      ),
  );
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(
        pollSelectCustomId({
          eventId,
          channelId: poll.channelId,
          messageId: poll.messageId,
        }),
      )
      .setPlaceholder('Escolha a opção da enquete')
      .addOptions(options),
  );
}

export function pollImportPreviewRows(
  draft: PollImportDraft,
): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
  const includedCount = draft.voters.length - draft.excludedUserIds.size;
  const selectRow =
    draft.voters.length <= 25
      ? new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(pollExcludeSelectCustomId(draft.id))
            .setPlaceholder('Excluir pessoas da lista (opcional)')
            .setMinValues(0)
            .setMaxValues(draft.voters.length)
            .addOptions(
              draft.voters.map((voter) => {
                const option = new StringSelectMenuOptionBuilder()
                  .setLabel(truncate(voter.label, 100))
                  .setValue(voter.userId)
                  .setDefault(draft.excludedUserIds.has(voter.userId));
                if (voter.username && voter.username !== voter.label) {
                  option.setDescription(truncate(`@${voter.username}`, 100));
                }
                return option;
              }),
            ),
        )
      : new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
          new UserSelectMenuBuilder()
            .setCustomId(pollExcludeSelectCustomId(draft.id))
            .setPlaceholder('Excluir pessoas da lista (opcional)')
            .setMinValues(0)
            .setMaxValues(25)
            .setDefaultUsers([...draft.excludedUserIds].slice(0, 25)),
        );

  const buttonsRow =
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(pollConfirmButtonCustomId(draft.id))
        .setLabel(`Importar (${includedCount})`)
        .setStyle(ButtonStyle.Primary)
        .setDisabled(includedCount === 0),
      new ButtonBuilder()
        .setCustomId(pollCancelButtonCustomId(draft.id))
        .setLabel('Cancelar')
        .setStyle(ButtonStyle.Secondary),
    );

  return [selectRow, buttonsRow];
}

export async function updateSignupPost(
  client: Client,
  post: { channelId: string; messageId: string | null },
  options: {
    content: string;
    components?: ActionRowBuilder<ButtonBuilder>[];
  },
): Promise<void> {
  if (!post.messageId) {
    return;
  }

  try {
    const channel = await client.channels.fetch(post.channelId);
    if (!channel?.isTextBased() || channel.isDMBased()) {
      return;
    }
    await channel.messages.edit(post.messageId, {
      content: options.content,
      components: options.components ?? [],
      allowedMentions: { parse: [] },
    });
  } catch {
    return;
  }
}

export function joinModal(eventId: string): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(joinModalCustomId(eventId))
    .setTitle('Entrar na troca')
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('steam')
          .setLabel('Perfil ou wishlist da Steam')
          .setPlaceholder('https://steamcommunity.com/id/seu-nome')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(300),
      ),
    );
}

function truncate(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  return `${text.slice(0, max - 1)}…`;
}
