import { Command } from '@sapphire/framework';
import { ApplicationCommandType, MessageFlags } from 'discord.js';
import { formatPollPrompt } from '../lib/copy.js';
import { replyTga, tgaFailureContent } from '../lib/reply.js';
import { pollAnswerSelectRow } from '../lib/signup-post.js';

export class TgaImportPollContextCommand extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, {
      ...options,
      name: 'tga-import-poll',
      description: 'Importar participantes de uma enquete para o TGA aberto',
    });
  }

  public override registerApplicationCommands(registry: Command.Registry) {
    registry.registerContextMenuCommand((builder) =>
      builder
        .setName('Importar enquete no TGA')
        .setType(ApplicationCommandType.Message),
    );
  }

  public override async contextMenuRun(
    interaction: Command.ContextMenuCommandInteraction,
  ) {
    if (!interaction.isMessageContextMenuCommand()) {
      return;
    }

    const guildId = interaction.guildId;
    const channelId = interaction.channelId;
    if (!guildId || !channelId) {
      await replyTga(
        interaction,
        'Use este comando num canal do servidor.',
        true,
      );
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const { event, poll } = await this.container.tga.preparePollImport({
        guildId,
        organizerId: interaction.user.id,
        channelId,
        pollInput: interaction.targetId,
      });
      await interaction.editReply({
        content: formatPollPrompt(event.name, poll.question),
        components: [pollAnswerSelectRow(event.id, poll)],
      });
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => {
          const message =
            cause instanceof Error
              ? (cause.stack ?? cause.message)
              : String(cause);
          this.container.logger.error(message);
        }),
        true,
      );
    }
  }
}
