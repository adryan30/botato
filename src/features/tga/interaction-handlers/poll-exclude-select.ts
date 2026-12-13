import {
  InteractionHandler,
  InteractionHandlerTypes,
} from '@sapphire/framework';
import type { AnySelectMenuInteraction } from 'discord.js';
import { formatPollImportPreview } from '../lib/copy.js';
import { replyTga, tgaFailureContent } from '../lib/reply.js';
import { parsePollExcludeSelectCustomId } from '../lib/signup-ids.js';
import { pollImportPreviewRows } from '../lib/signup-post.js';

export class TgaPollExcludeSelectHandler extends InteractionHandler {
  public constructor(
    context: InteractionHandler.LoaderContext,
    options: InteractionHandler.Options,
  ) {
    super(context, {
      ...options,
      interactionHandlerType: InteractionHandlerTypes.SelectMenu,
    });
  }

  public override parse(interaction: AnySelectMenuInteraction) {
    if (!interaction.isStringSelectMenu() && !interaction.isUserSelectMenu()) {
      return this.none();
    }
    const draftId = parsePollExcludeSelectCustomId(interaction.customId);
    if (!draftId) {
      return this.none();
    }
    return this.some(draftId);
  }

  public override async run(
    interaction: AnySelectMenuInteraction,
    draftId: string,
  ) {
    const guildId = interaction.guildId;
    if (!guildId) {
      await replyTga(interaction, 'Use este menu no servidor.', true);
      return;
    }

    try {
      const draft = this.container.tga.updatePollImportExclusions({
        guildId,
        organizerId: interaction.user.id,
        draftId,
        excludedUserIds: interaction.values,
      });

      await interaction.update({
        content: formatPollImportPreview(draft),
        components: pollImportPreviewRows(draft),
      });
    } catch (error) {
      const content = tgaFailureContent(error, (cause) => {
        const message =
          cause instanceof Error
            ? (cause.stack ?? cause.message)
            : String(cause);
        this.container.logger.error(message);
      });
      await interaction.update({ content, components: [] });
    }
  }
}
