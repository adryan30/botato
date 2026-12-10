import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Client,
} from 'discord.js';
import type { TgaPollSummary } from './poll/poll-source-port.js';
import {
  joinButtonCustomId,
  joinModalCustomId,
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
