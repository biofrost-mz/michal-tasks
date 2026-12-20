import { describe, expect, it } from "vitest";
import {
  canChangeMemberRole,
  canCreateBugReport,
  canEditWorkspace,
  canExportDiagnostics,
  canInviteMembers,
  canLeaveWorkspace,
  canManageTrash,
  canManageWorkspace,
  canRemoveMember,
  canRunAiDiagnostics,
  canViewAdminDiagnostics,
  canViewAdminTab,
  canViewProductionLogs,
  canViewSystemAdmin,
  canViewTeamMembers,
  getLeaveWorkspaceBlockReason,
  getWorkspacePermissions,
  isWorkspaceAdmin,
  isWorkspaceOwner,
  normalizeWorkspaceRole,
} from "./permissionService.js";

describe("permissionService", () => {
  it("normalizes unknown workspace roles to viewer", () => {
    expect(normalizeWorkspaceRole("owner")).toBe("owner");
    expect(normalizeWorkspaceRole("admin")).toBe("admin");
    expect(normalizeWorkspaceRole("member")).toBe("member");
    expect(normalizeWorkspaceRole("viewer")).toBe("viewer");
    expect(normalizeWorkspaceRole("unknown")).toBe("viewer");
    expect(normalizeWorkspaceRole(undefined)).toBe("viewer");
  });

  it("allows only system admins to view system admin", () => {
    expect(canViewSystemAdmin({ isSystemAdmin: true })).toBe(true);
    expect(canViewSystemAdmin({ isSystemAdmin: false })).toBe(false);
    expect(canViewSystemAdmin()).toBe(false);
  });

  it("allows workspace owners to edit workspace metadata", () => {
    expect(canEditWorkspace("owner")).toBe(true);
    expect(canEditWorkspace("admin")).toBe(false);
    expect(canEditWorkspace("member")).toBe(false);
    expect(canEditWorkspace("viewer")).toBe(false);
  });

  it("allows owners and admins to invite members", () => {
    expect(canInviteMembers("owner")).toBe(true);
    expect(canInviteMembers("admin")).toBe(true);
    expect(canInviteMembers("member")).toBe(false);
    expect(canInviteMembers("viewer")).toBe(false);
  });

  it("prevents admins from changing owner/admin roles", () => {
    expect(canChangeMemberRole("owner", "admin")).toBe(true);
    expect(canChangeMemberRole("owner", "member")).toBe(true);
    expect(canChangeMemberRole("owner", "owner")).toBe(false);
    expect(canChangeMemberRole("admin", "member")).toBe(true);
    expect(canChangeMemberRole("admin", "viewer")).toBe(true);
    expect(canChangeMemberRole("admin", "admin")).toBe(false);
    expect(canChangeMemberRole("admin", "owner")).toBe(false);
    expect(canChangeMemberRole("member", "viewer")).toBe(false);
  });

  it("prevents removing self, owners, and peer admins by admins", () => {
    expect(canRemoveMember("owner", "admin")).toBe(true);
    expect(canRemoveMember("owner", "owner")).toBe(false);
    expect(canRemoveMember("admin", "member")).toBe(true);
    expect(canRemoveMember("admin", "viewer")).toBe(true);
    expect(canRemoveMember("admin", "admin")).toBe(false);
    expect(canRemoveMember("admin", "owner")).toBe(false);
    expect(canRemoveMember("owner", "member", { isSelf: true })).toBe(false);
  });

  it("blocks owners from leaving workspace and provides a reason", () => {
    expect(canLeaveWorkspace("member", 3)).toBe(true);
    expect(canLeaveWorkspace("admin", 3)).toBe(true);
    expect(canLeaveWorkspace("owner", 3)).toBe(false);
    expect(getLeaveWorkspaceBlockReason("owner", 1)).toBe("Workspace nelze opustit, jsi jediný člen.");
    expect(getLeaveWorkspaceBlockReason("owner", 3)).toBe("Jako owner nemůžeš workspace opustit. Nejprve předej ownership.");
    expect(getLeaveWorkspaceBlockReason("member", 3)).toBe(null);
  });

  it("returns a combined permissions object", () => {
    expect(getWorkspacePermissions({ workspaceRole: "admin", isSystemAdmin: true, memberCount: 4 })).toMatchObject({
      role: "admin",
      isSystemAdmin: true,
      canViewSystemAdmin: true,
      canInviteMembers: true,
      canEditWorkspace: false,
      canLeaveWorkspace: true,
    });
  });

  it("fails closed on null, non-string, and prototype-key roles", () => {
    expect(normalizeWorkspaceRole(null)).toBe("viewer");
    expect(normalizeWorkspaceRole("")).toBe("viewer");
    expect(normalizeWorkspaceRole("OWNER")).toBe("viewer");
    expect(normalizeWorkspaceRole("toString")).toBe("viewer");
    expect(normalizeWorkspaceRole({})).toBe("viewer");

    expect(isWorkspaceOwner("owner")).toBe(true);
    expect(isWorkspaceOwner("admin")).toBe(false);
    expect(isWorkspaceOwner(null)).toBe(false);

    expect(isWorkspaceAdmin("owner")).toBe(true);
    expect(isWorkspaceAdmin("admin")).toBe(true);
    expect(isWorkspaceAdmin("member")).toBe(false);
    expect(isWorkspaceAdmin("unknown")).toBe(false);

    expect(canManageWorkspace("owner")).toBe(true);
    expect(canManageWorkspace("admin")).toBe(true);
    expect(canManageWorkspace("member")).toBe(false);
    expect(canManageWorkspace(undefined)).toBe(false);
  });

  it("guards all system admin tabs and capabilities strictly", () => {
    const validTabs = ["overview", "health", "diagnostics", "ai", "logs", "users", "trash"];
    for (const tab of validTabs) {
      expect(canViewAdminTab(tab, { isSystemAdmin: true })).toBe(true);
      expect(canViewAdminTab(tab, { isSystemAdmin: false })).toBe(false);
      expect(canViewAdminTab(tab)).toBe(false);
    }

    expect(canViewAdminTab("unknown-tab", { isSystemAdmin: true })).toBe(false);
    expect(canViewAdminTab("__proto__", { isSystemAdmin: true })).toBe(false);

    expect(canViewAdminDiagnostics({ isSystemAdmin: true })).toBe(true);
    expect(canViewAdminDiagnostics()).toBe(false);
    expect(canViewProductionLogs({ isSystemAdmin: true })).toBe(true);
    expect(canViewProductionLogs()).toBe(false);
    expect(canRunAiDiagnostics({ isSystemAdmin: true })).toBe(true);
    expect(canRunAiDiagnostics()).toBe(false);
    expect(canExportDiagnostics({ isSystemAdmin: true })).toBe(true);
    expect(canExportDiagnostics()).toBe(false);
  });

  it("checks trash management, team visibility, and bug report permissions", () => {
    expect(canManageTrash({ isSystemAdmin: true, workspaceRole: "viewer" })).toBe(true);
    expect(canManageTrash({ isSystemAdmin: false, workspaceRole: "admin" })).toBe(true);
    expect(canManageTrash({ isSystemAdmin: false, workspaceRole: "owner" })).toBe(true);
    expect(canManageTrash({ isSystemAdmin: false, workspaceRole: "member" })).toBe(false);
    expect(canManageTrash()).toBe(false);

    expect(canViewTeamMembers("viewer")).toBe(true);
    expect(canViewTeamMembers("member")).toBe(true);
    expect(canViewTeamMembers("guest")).toBe(false);
    expect(canViewTeamMembers("OWNER")).toBe(false);
    expect(canViewTeamMembers("")).toBe(false);
    expect(canViewTeamMembers(null)).toBe(false);

    expect(canCreateBugReport("viewer")).toBe(true);
    expect(canCreateBugReport("admin")).toBe(true);
    expect(canCreateBugReport("invalid")).toBe(false);
    expect(canCreateBugReport("toString")).toBe(false);
    expect(canCreateBugReport("")).toBe(false);
    expect(canCreateBugReport(undefined)).toBe(false);

    expect(getWorkspacePermissions()).toMatchObject({
      role: "viewer",
      isSystemAdmin: false,
      canViewSystemAdmin: false,
      canViewAdminDiagnostics: false,
      canViewProductionLogs: false,
      canRunAiDiagnostics: false,
      canExportDiagnostics: false,
      canManageWorkspace: false,
      canEditWorkspace: false,
      canInviteMembers: false,
      canLeaveWorkspace: true,
      canManageTrash: false,
      leaveWorkspaceBlockReason: null,
    });
  });

  it("fails closed when changing/removing members with invalid roles", () => {
    expect(canChangeMemberRole("unknown", "viewer")).toBe(false);
    expect(canChangeMemberRole("owner", "unknown")).toBe(true); // normalized to viewer
    expect(canChangeMemberRole("member", "admin")).toBe(false);
    expect(canChangeMemberRole("viewer", "viewer")).toBe(false);

    expect(canRemoveMember("unknown", "viewer")).toBe(false);
    expect(canRemoveMember("viewer", "viewer")).toBe(false);
    expect(canRemoveMember("member", "viewer")).toBe(false);
    expect(canRemoveMember("owner", "member", { isSelf: false })).toBe(true);
  });
});
