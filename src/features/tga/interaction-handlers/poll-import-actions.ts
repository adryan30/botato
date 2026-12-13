import {
  InteractionHandler,
  InteractionHandlerTypes,
} from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import { formatCreatePost, formatPollImported } from '../lib/copy.js';
import { TgaError } from '../lib/event/tga-service.js';
import { replyTga, tgaFailureContent } from '../lib/reply.js';
import {
  parsePollActionButtonCustomId,
  type PollActionTarget,
} from '../lib/signup-ids.js';
import { joinButtonRow, updateSignupPost } from '../lib/signup-post.js';

export class TgaPollImportActionsHandler extends InteractionHandler {
  public constructor(
    context: InteractionHandler.LoaderContext,
    options: InteractionHandler.Options,
  ) {
    super(context, {
      ...options,
      interactionHandlerType: InteractionHandlerTypes.Button,
    });
  }

  public override parse(interaction: ButtonInteraction) {
    const target = parsePollActionButtonCustomId(interaction.customId);
    if (!target) {
      return this.none();
    }
    return this.some(target);
  }

  public override async run(
    interaction: ButtonInteraction,
    target: PollActionTarget,
  ) {
    const guildId = interaction.guildId;
    if (!guildId) {
      await replyTga(interaction, 'Use este botão no servidor.', true);
      return;
    }

    if (target.action === 'cancel') {
      this.container.tga.cancelPollImport({
        guildId,
        organizerId: interaction.user.id,
        draftId: target.draftId,
      });
      await interaction.update({
        content: 'Importação cancelada.',
        components: [],
      });
      return;
    }

    await interaction.deferUpdate();
    try {
      const result = await this.container.tga.confirmPollImport({
        guildId,
        organizerId: interaction.user.id,
        draftId: target.draftId,
      });

      await updateSignupPost(interaction.client, result, {
        content: formatCreatePost(
          result.eventName,
          result.budgetCents,
          true,
          result.roleId,
        ),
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
      if (error instanceof TgaError && error.code === 'poll-all-excluded') {
        await interaction.editReply({ content });
        return;
      }
      await interaction.editReply({ content, components: [] });
    }
  }
}
