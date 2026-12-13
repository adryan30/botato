import type { Client } from 'discord.js';
import type { EventRolePort } from './event-role-port.js';

export class DiscordEventRole implements EventRolePort {
  readonly #client: Client;

  constructor(client: Client) {
    this.#client = client;
  }

  async create(guildId: string, name: string): Promise<string | null> {
    try {
      const guild = await this.#client.guilds.fetch(guildId);
      const role = await guild.roles.create({
        name,
        mentionable: true,
        permissions: [],
        reason: 'Botato TGA — cargo temporário da troca',
      });
      return role.id;
    } catch {
      return null;
    }
  }

  async addMember(
    guildId: string,
    roleId: string,
    userId: string,
  ): Promise<boolean> {
    try {
      const guild = await this.#client.guilds.fetch(guildId);
      const member = await guild.members.fetch(userId);
      await member.roles.add(roleId, 'Botato TGA — entrou na troca');
      return true;
    } catch {
      return false;
    }
  }

  async removeMember(
    guildId: string,
    roleId: string,
    userId: string,
  ): Promise<boolean> {
    try {
      const guild = await this.#client.guilds.fetch(guildId);
      const member = await guild.members.fetch(userId);
      await member.roles.remove(roleId, 'Botato TGA — saiu da troca');
      return true;
    } catch {
      return false;
    }
  }

  async delete(guildId: string, roleId: string): Promise<boolean> {
    try {
      const guild = await this.#client.guilds.fetch(guildId);
      await guild.roles.delete(roleId, 'Botato TGA — troca encerrada');
      return true;
    } catch {
      return false;
    }
  }
}
