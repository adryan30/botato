import type { EventRolePort } from './event-role-port.js';

export type FakeRoleRecord = {
  id: string;
  guildId: string;
  name: string;
  members: Set<string>;
};

export class FakeEventRole implements EventRolePort {
  readonly roles = new Map<string, FakeRoleRecord>();
  readonly deletedRoleIds: string[] = [];
  failCreate = false;
  failDelete = false;
  readonly failAdd = new Set<string>();
  readonly failRemove = new Set<string>();
  #nextId = 1;

  async create(guildId: string, name: string): Promise<string | null> {
    if (this.failCreate) {
      return null;
    }
    const id = `role-${this.#nextId++}`;
    this.roles.set(id, { id, guildId, name, members: new Set() });
    return id;
  }

  async addMember(
    guildId: string,
    roleId: string,
    userId: string,
  ): Promise<boolean> {
    if (this.failAdd.has(userId)) {
      return false;
    }
    const role = this.roles.get(roleId);
    if (!role || role.guildId !== guildId) {
      return false;
    }
    role.members.add(userId);
    return true;
  }

  async removeMember(
    guildId: string,
    roleId: string,
    userId: string,
  ): Promise<boolean> {
    if (this.failRemove.has(userId)) {
      return false;
    }
    const role = this.roles.get(roleId);
    if (!role || role.guildId !== guildId) {
      return false;
    }
    role.members.delete(userId);
    return true;
  }

  async delete(guildId: string, roleId: string): Promise<boolean> {
    if (this.failDelete) {
      return false;
    }
    const role = this.roles.get(roleId);
    if (!role || role.guildId !== guildId) {
      return false;
    }
    this.roles.delete(roleId);
    this.deletedRoleIds.push(roleId);
    return true;
  }
}
