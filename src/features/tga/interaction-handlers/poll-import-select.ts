import {
  InteractionHandler,
  InteractionHandlerTypes,
} from '@sapphire/framework';
import type { StringSelectMenuInteraction } from 'discord.js';
import { formatCreatePost, formatPollImported } from '../lib/copy.js';
import { TgaError } from '../lib/event/tga-service.js';
import { replyTga, tgaFailureContent } from '../lib/reply.js';
import {
  parsePollSelectCustomId,
  type PollSelectTarget,
} from '../lib/signup-ids.js';
import { joinButtonRow, updateSignupPost } from '../lib/signup-post.js';

export class TgaPollImportSelectHandler extends InteractionHandler {
  public constructor(
    context: InteractionHandler.LoaderContext,
    options: InteractionHandler.Options,
  ) {
    super(context, {
      ...options,
      interactionHandlerType: InteractionHandlerTypes.SelectMenu,
    });
  }

  public override parse(interaction: StringSelectMenuInteraction) {
    if (!interaction.isStringSelectMenu()) {
      return this.none();
    }
    const target = parsePollSelectCustomId(interaction.customId);
    if (!target) {
      return this.none();
    }
    return this.some(target);
  }

  public override async run(
    interaction: StringSelectMenuInteraction,
    target: PollSelectTarget,
  ) {
    const guildId = interaction.guildId;
    if (!guildId) {
      await replyTga(interaction, 'Use este menu no servidor.', true);
      return;
    }

    const answerId = Number(interaction.values[0]);
    if (!Number.isInteger(answerId) || answerId <= 0) {
      await replyTga(interaction, 'Não reconheci essa opção da enquete.', true);
      return;
    }

    await interaction.deferUpdate();
    try {
      const result = await this.container.tga.importPollAnswer({
        guildId,
        organizerId: interaction.user.id,
        eventId: target.eventId,
        ref: {
          channelId: target.channelId,
          messageId: target.messageId,
        },
        answerId,
      });

      await updateSignupPost(interaction.client, result, {
        content: formatCreatePost(result.eventName, result.budgetCents, true),
        components: [joinButtonRow(result.eventId, true)],
      });

      await interaction.editReply({
        content: formatPollImported(result),
        components: [],
      });
    } catch (error) {
      const content = tgaFailureContent(error, (cause) => {
        const message =
          cause instanceof Error
            ? (cause.stack ?? cause.message)
            : String(cause);
        this.container.logger.error(message);
      });
      if (error instanceof TgaError && error.code === 'poll-no-voters') {
        await interaction.editReply({ content });
        return;
      }
      await interaction.editReply({ content, components: [] });
    }
  }
}
