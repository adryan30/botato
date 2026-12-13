import { Subcommand } from '@sapphire/plugin-subcommands';
import { EmbedBuilder, MessageFlags } from 'discord.js';
import {
  formatBought,
  formatCancelled,
  formatClosedPost,
  formatCreatePost,
  formatDrawAnnouncement,
  formatEnded,
  formatJoined,
  formatLeft,
  formatPingResult,
  formatPollPrompt,
  formatRemoved,
  formatShow,
  formatStatus,
  type TgaStatusTable,
} from '../lib/copy.js';
import { replyTga, tgaFailureContent } from '../lib/reply.js';
import {
  joinButtonRow,
  pollAnswerSelectRow,
  updateSignupPost,
} from '../lib/signup-post.js';

export class TgaCommand extends Subcommand {
  public constructor(
    context: Subcommand.LoaderContext,
    options: Subcommand.Options,
  ) {
    super(context, {
      ...options,
      description: 'Troca Generosa de Ativos',
      subcommands: [
        { name: 'create', chatInputRun: 'chatInputCreate' },
        { name: 'import', chatInputRun: 'chatInputImport' },
        { name: 'join', chatInputRun: 'chatInputJoin' },
        { name: 'leave', chatInputRun: 'chatInputLeave' },
        { name: 'draw', chatInputRun: 'chatInputDraw' },
        { name: 'show', chatInputRun: 'chatInputShow' },
        { name: 'comprei', chatInputRun: 'chatInputComprei' },
        { name: 'ping', chatInputRun: 'chatInputPing' },
        { name: 'status', chatInputRun: 'chatInputStatus' },
        { name: 'remove', chatInputRun: 'chatInputRemove' },
        { name: 'cancel', chatInputRun: 'chatInputCancel' },
        { name: 'end', chatInputRun: 'chatInputEnd' },
      ],
    });
  }

  public override registerApplicationCommands(registry: Subcommand.Registry) {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('tga')
        .setDescription('Troca Generosa de Ativos')
        .addSubcommand((sub) =>
          sub
            .setName('create')
            .setDescription('Abrir uma troca neste servidor')
            .addStringOption((option) =>
              option
                .setName('nome')
                .setDescription('Nome da troca')
                .setRequired(true)
                .setMinLength(1)
                .setMaxLength(80),
            )
            .addIntegerOption((option) =>
              option
                .setName('orcamento')
                .setDescription('Teto opcional em reais')
                .setRequired(false)
                .setMinValue(1)
                .setMaxValue(10_000),
            )
            .addStringOption((option) =>
              option
                .setName('enquete')
                .setDescription(
                  'Link ou ID de uma enquete do Discord para importar a lista',
                )
                .setRequired(false)
                .setMaxLength(300),
            ),
        )
        .addSubcommand((sub) =>
          sub
            .setName('import')
            .setDescription('Importar participantes de uma enquete do Discord')
            .addStringOption((option) =>
              option
                .setName('enquete')
                .setDescription('Link ou ID da mensagem da enquete')
                .setRequired(true)
                .setMaxLength(300),
            ),
        )
        .addSubcommand((sub) =>
          sub
            .setName('join')
            .setDescription('Entrar com seu perfil ou wishlist da Steam')
            .addStringOption((option) =>
              option
                .setName('steam')
                .setDescription('Link do perfil, link da wishlist ou SteamID64')
                .setRequired(true)
                .setMaxLength(300),
            ),
        )
        .addSubcommand((sub) =>
          sub.setName('leave').setDescription('Sair da troca'),
        )
        .addSubcommand((sub) =>
          sub
            .setName('draw')
            .setDescription('Sortear e mandar cada match no privado'),
        )
        .addSubcommand((sub) =>
          sub
            .setName('show')
            .setDescription('Ver o seu match, a wishlist e os preços'),
        )
        .addSubcommand((sub) =>
          sub
            .setName('comprei')
            .setDescription('Marcar ou desmarcar que você já comprou o presente'),
        )
        .addSubcommand((sub) =>
          sub
            .setName('ping')
            .setDescription('Cobrar quem ainda não comprou o presente'),
        )
        .addSubcommand((sub) =>
          sub
            .setName('status')
            .setDescription('Ver quem entrou, a DM e se já comprou'),
        )
        .addSubcommand((sub) =>
          sub
            .setName('remove')
            .setDescription('Tirar alguém da troca')
            .addUserOption((option) =>
              option
                .setName('pessoa')
                .setDescription('Quem sai da troca')
                .setRequired(true),
            ),
        )
        .addSubcommand((sub) =>
          sub
            .setName('cancel')
            .setDescription('Cancelar a troca antes do sorteio'),
        )
        .addSubcommand((sub) =>
          sub
            .setName('end')
            .setDescription('Encerrar a troca depois do sorteio'),
        ),
    );
  }

  public async chatInputCreate(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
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

    try {
      const reais = interaction.options.getInteger('orcamento');
      const budgetCents = reais === null ? null : reais * 100;
      const pollInput = interaction.options.getString('enquete');
      const poll = pollInput
        ? await this.container.tga.inspectPoll({
            guildId,
            channelId,
            pollInput,
          })
        : null;
      const event = await this.container.tga.createEvent({
        guildId,
        organizerId: interaction.user.id,
        name: interaction.options.getString('nome', true),
        channelId,
        budgetCents,
      });
      await interaction.reply({
        content: formatCreatePost(event.name, budgetCents, false, event.roleId),
        components: [joinButtonRow(event.id)],
        allowedMentions: { parse: [] },
      });
      try {
        const message = await interaction.fetchReply();
        await this.container.tga.attachSignupMessage(event.id, message.id);
      } catch (error) {
        this.#log(error);
      }
      if (poll) {
        await interaction.followUp({
          content: formatPollPrompt(event.name, poll.question),
          components: [pollAnswerSelectRow(event.id, poll)],
          flags: MessageFlags.Ephemeral,
        });
      } else if (!event.roleId) {
        await interaction.followUp({
          content:
            'Cargo temporário não criado (verifique se o Botato tem permissão de Gerenciar Cargos).',
          flags: MessageFlags.Ephemeral,
        });
      }
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputImport(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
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
        pollInput: interaction.options.getString('enquete', true),
      });
      await interaction.editReply({
        content: formatPollPrompt(event.name, poll.question),
        components: [pollAnswerSelectRow(event.id, poll)],
      });
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputJoin(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const result = await this.container.tga.join({
        guildId,
        userId: interaction.user.id,
        steamInput: interaction.options.getString('steam', true),
      });
      await replyTga(interaction, formatJoined(result), true);
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputLeave(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const result = await this.container.tga.leave({
        guildId,
        userId: interaction.user.id,
      });
      await replyTga(interaction, formatLeft(result), true);
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputDraw(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const result = await this.container.tga.draw({
        guildId,
        organizerId: interaction.user.id,
      });
      await updateSignupPost(interaction.client, result, {
        content: formatClosedPost(result.eventName, 'drawn'),
      });
      const announcement = formatDrawAnnouncement(result);
      const channel = interaction.channel;
      if (channel?.isTextBased() && !channel.isDMBased()) {
        try {
          await channel.send(announcement);
          await replyTga(interaction, 'Sorteio feito.', true);
          return;
        } catch (error) {
          this.#log(error);
        }
      }
      await replyTga(interaction, announcement, true);
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputShow(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    try {
      const show = await this.container.tga.show({
        guildId,
        userId: interaction.user.id,
      });
      await replyTga(interaction, formatShow(show), true);
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputComprei(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    try {
      const result = await this.container.tga.toggleBought({
        guildId,
        userId: interaction.user.id,
      });
      await replyTga(interaction, formatBought(result.bought), true);
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputPing(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const result = await this.container.tga.ping({
        guildId,
        organizerId: interaction.user.id,
      });
      await replyTga(interaction, formatPingResult(result), true);
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputStatus(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    try {
      const status = await this.container.tga.status({
        guildId,
        organizerId: interaction.user.id,
      });
      await replyStatus(interaction, formatStatus(status));
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputRemove(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const result = await this.container.tga.remove({
        guildId,
        organizerId: interaction.user.id,
        userId: interaction.options.getUser('pessoa', true).id,
      });
      await replyTga(interaction, formatRemoved(result), true);
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputCancel(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    try {
      const event = await this.container.tga.cancel({
        guildId,
        organizerId: interaction.user.id,
      });
      await updateSignupPost(interaction.client, event, {
        content: formatClosedPost(event.name, 'cancelled'),
      });
      await replyTga(interaction, formatCancelled(event.name), true);
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  public async chatInputEnd(
    interaction: Subcommand.ChatInputCommandInteraction,
  ) {
    const guildId = await this.#guildId(interaction);
    if (!guildId) {
      return;
    }

    try {
      const event = await this.container.tga.end({
        guildId,
        organizerId: interaction.user.id,
      });
      await updateSignupPost(interaction.client, event, {
        content: formatClosedPost(event.name, 'ended'),
      });
      await replyTga(interaction, formatEnded(event.name), true);
    } catch (error) {
      await replyTga(
        interaction,
        tgaFailureContent(error, (cause) => this.#log(cause)),
        true,
      );
    }
  }

  async #guildId(
    interaction: Subcommand.ChatInputCommandInteraction,
  ): Promise<string | null> {
    if (!interaction.guildId) {
      await replyTga(interaction, 'Use este comando no servidor.', true);
      return null;
    }
    return interaction.guildId;
  }

  #log(error: unknown): void {
    const message =
      error instanceof Error ? (error.stack ?? error.message) : String(error);
    this.container.logger.error(message);
  }
}

const TGA_EMBED_COLOR = 0x011117;

async function replyStatus(
  interaction: Subcommand.ChatInputCommandInteraction,
  table: TgaStatusTable,
): Promise<void> {
  const embed = new EmbedBuilder()
    .setColor(TGA_EMBED_COLOR)
    .setTitle(table.title);
  if (table.description) {
    embed.setDescription(table.description);
  }
  if (table.columns.length > 0) {
    embed.addFields(
      table.columns.map((column) => ({
        name: column.name,
        value: column.value,
        inline: true,
      })),
    );
  }

  if (interaction.deferred || interaction.replied) {
    await interaction.editReply({ embeds: [embed] });
    return;
  }
  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
  });
}
