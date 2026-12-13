const DISCORD_ROLE_NAME_LIMIT = 100;

export type EventRolePort = {
  create(guildId: string, name: string): Promise<string | null>;
  addMember(guildId: string, roleId: string, userId: string): Promise<boolean>;
  removeMember(
    guildId: string,
    roleId: string,
    userId: string,
  ): Promise<boolean>;
  delete(guildId: string, roleId: string): Promise<boolean>;
};

export function formatEventRoleName(eventName: string): string {
  const trimmed = eventName.trim();
  const label = /^tga\b/i.test(trimmed) ? trimmed : `TGA — ${trimmed}`;
  return label.slice(0, DISCORD_ROLE_NAME_LIMIT);
}
