import { spaceExport, downloadExport } from '../services/spaceExport.js'
import React, { useMemo, useState, useEffect } from 'react'
import { workspacePilot } from '../context/workspacePreferences.js'
import { APPEARANCE_PILOT } from '../context/appearance.js'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { useConfirm } from '../components/Confirm.jsx'
import Icon from '../components/Icon.jsx'
import { formatDate } from '../locale.js'
import { APP_VERSION, APP_RELEASE_DATE } from '../appMeta.js'
import ViewportDiagnostics from '../components/ViewportDiagnostics.jsx'
import { usePushNotifications } from '../hooks/usePushNotifications.js'
import { supabase } from '../supabase.js'
import {
  DEFAULT_NOTIFICATION_PREFS,
  fetchNotificationPreferences,
  saveNotificationPreferences,
} from '../services/notificationPreferencesService.js'
import { getFriendlyErrorMessage } from '../services/errorMessageService.js'
import { canChangeMemberRole, canInviteMembers, canRemoveMember } from '../services/permissionService.js'
import PageLoading from '../components/states/PageLoading.jsx'

// Keep disabled builds free of the editor and its offline assets.
const AppearanceSettings = import.meta.env.DEV || import.meta.env.VITE_APPEARANCE_PILOT === 'true'
  ? React.lazy(() => import('./AppearanceSettings.jsx'))
  : null

const teamPilot = import.meta.env.VITE_TEAM_PILOT === 'true' ||
  (import.meta.env.DEV && import.meta.env.VITE_TEAM_PILOT !== 'false' &&
    new URLSearchParams(location.search).get('team') !== '0')
const TeamSettings = import.meta.env.DEV || import.meta.env.VITE_TEAM_PILOT === 'true'
  ? React.lazy(() => import('./TeamSettings.jsx'))
  : null
const deliveryPilot = import.meta.env.VITE_DELIVERY_PILOT === 'true' ||
  (import.meta.env.DEV && import.meta.env.VITE_DELIVERY_PILOT !== 'false' &&
    new URLSearchParams(location.search).get('delivery') !== '0')
const DeliverySettings = import.meta.env.DEV || import.meta.env.VITE_DELIVERY_PILOT === 'true'
  ? React.lazy(() => import('./DeliverySettings.jsx'))
  : null
const SpaceSettings = import.meta.env.DEV || import.meta.env.VITE_WORKSPACE_PILOT === 'true'
  ? React.lazy(() => import('./SpaceSettings.jsx'))
  : null
const ProfileSettings = import.meta.env.DEV || import.meta.env.VITE_PROFILE_PILOT === 'true'
  ? React.lazy(() => import('./ProfileSettings.jsx'))
  : null
const profilePilot = import.meta.env.VITE_PROFILE_PILOT === 'true' ||
  (import.meta.env.DEV && import.meta.env.VITE_PROFILE_PILOT !== 'false' &&
    new URLSearchParams(location.search).get('profile') !== '0')

const roleColors = { owner: '#f59e0b', admin: '#3b82f6', member: '#22c55e', viewer: '#8b95a5' }

const defaultPages = [
  { id: 'dashboard', label: 'Přehled' },
  { id: 'tasks', label: 'Úkoly' },
  { id: 'quick-todos', label: 'Rychlý seznam' },
  { id: 'projects', label: 'Projekty' },
  { id: 'timeline', label: 'Plán' },
  { id: 'notes', label: 'Poznámky' },
]

const tabs = [
  { id: 'account', label: profilePilot ? 'Můj profil' : 'Účet', icon: 'user' },
  { id: 'workspace', label: workspacePilot ? 'Prostor' : 'Workspace', icon: 'settings' },
  { id: 'members', label: 'Členové', icon: 'users' },
  { id: 'notifications', label: deliveryPilot ? 'Upozornění' : 'Notifikace', icon: 'bell' },
  ...(APPEARANCE_PILOT ? [{ id: 'appearance', label: 'Vzhled', icon: 'palette' }] : []),
  { id: 'app', label: 'Aplikace', icon: 'sliders-horizontal' },
]

function roleColor(role) {
  return roleColors[role] || roleColors.member
}

function Section({ label, title, description, icon, tone = 'default', children, action, className = '' }) {
  const toneStyles = tone === 'danger'
    ? { borderColor: 'rgba(239,68,68,.28)', background: 'linear-gradient(180deg, rgba(239,68,68,.045), var(--surface))' }
    : tone === 'accent'
      ? { borderColor: 'color-mix(in srgb, var(--accent) 28%, var(--border-soft))', background: 'linear-gradient(180deg, var(--accent-soft), var(--surface) 58%)' }
      : null

  return (
    <section className={`ws-card ${className}`} style={toneStyles || undefined}>
      <div className="ws-card-head">
        <div className="ws-card-title-wrap">
          {icon && <span className={`ws-card-icon ${tone}`}><Icon name={icon} size={15} color="currentColor" strokeWidth={2} /></span>}
          <div>
            {label && <div className={`ws-section-label ${tone}`}>{label}</div>}
            {title && <div className="ws-card-title">{title}</div>}
            {description && <div className="ws-card-desc">{description}</div>}
          </div>
        </div>
        {action && <div className="ws-card-action">{action}</div>}
      </div>
      {children && <div className="ws-card-body">{children}</div>}
    </section>
  )
}

function MetaPill({ children, tone = 'default' }) {
  return <span className={`ws-meta-pill ${tone}`}>{children}</span>
}

function FormHint({ children }) {
  return <div className="ws-form-hint">{children}</div>
}

const ROLE_CZ = { owner: 'vlastník', admin: 'správce', member: 'člen', viewer: 'pozorovatel' }
function roleCz(role) { return ROLE_CZ[role] || role }

function getWordInitials(str) {
  const parts = (str || '').trim().split(/\s+/)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return (str || '?').slice(0, 2).toUpperCase()
}

export default function WorkspaceSettingsPage({ initialTab = 'workspace' }) {
  const preferences = useApp()
  const { workspaces, activeWorkspaceId, workspaceMembers, workspaceRole, userId,
    renameWorkspace, updateMemberRole, removeMember, leaveWorkspace,
    generateInviteLink, fetchWorkspaceInvites, revokeInvite, setPage, prevPage, isMobile,
    userEmail, logout, updateProfileDisplayName, dk,
    uiSettings, updateUiSettings, accentThemes, isSystemAdmin,
    tasks, projects, notes, tags, quickTodos } = preferences
  const toast = useToast()
  const confirm = useConfirm()

  const active = workspaces.find((w) => w.id === activeWorkspaceId)
  const me = workspaceMembers.find((m) => m.userId === userId)
  const [activeTab, setActiveTab] = useState(initialTab)
  const [appearanceDirty, setAppearanceDirty] = useState(false)
  const [profileDirty, setProfileDirty] = useState(false)
  const push = usePushNotifications(activeTab === 'notifications')
  const showTeam = teamPilot && activeTab === 'members'
  const showDelivery = deliveryPilot && activeTab === 'notifications'
  const showSpace = workspacePilot && activeTab === 'workspace'
  const showProfile = profilePilot && activeTab === 'account'
  const showAppearance = APPEARANCE_PILOT && activeTab === 'appearance'
  const tabList = React.useRef(null)
  React.useLayoutEffect(() => {
    const list = tabList.current
    if (!isMobile || !list) return
    const reveal = () => {
      const current = list.querySelector('[aria-current="page"]')
      if (!current) return
      const item = current.getBoundingClientRect()
      const bounds = list.getBoundingClientRect()
      if (item.left < bounds.left || item.right > bounds.right) {
        list.scrollLeft += item.left - bounds.left + (item.width - bounds.width) / 2
      }
    }
    reveal()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reveal)
    observer?.observe(list)
    return () => observer?.disconnect()
  }, [activeTab, isMobile, uiSettings.font])

  async function navigate(leave) {
    if ((!appearanceDirty && !profileDirty) || await confirm(profileDirty ? 'Zahodit neuložené změny profilu?' : 'Zahodit neuložené změny vzhledu?', { confirmLabel: 'Zahodit' })) leave()
  }
  const [editingName, setEditingName] = useState(false)
  const [newWsName, setNewWsName] = useState(active?.name ?? '')
  const [invites, setInvites] = useState([])
  const [inviteRole, setInviteRole] = useState('member')
  const [inviteLink, setInviteLink] = useState('')
  const [loadingInvites, setLoadingInvites] = useState(false)
  const [displayName, setDisplayName] = useState(me?.displayName || '')
  const [savingProfile, setSavingProfile] = useState(false)
  const [resetSent, setResetSent] = useState(false)

  const [notifPrefs, setNotifPrefs] = useState(DEFAULT_NOTIFICATION_PREFS)
  const [savingNotif, setSavingNotif] = useState(false)
  const [pendingAction, setPendingAction] = useState(null)

  const canManageWebhook = ['owner', 'admin', 'member'].includes(workspaceRole)
  const [webhookTokens, setWebhookTokens] = useState([])
  const [loadingWebhookTokens, setLoadingWebhookTokens] = useState(false)
  const [webhookTokenName, setWebhookTokenName] = useState('')
  const [creatingWebhookToken, setCreatingWebhookToken] = useState(false)
  const [newWebhookToken, setNewWebhookToken] = useState('')
  const inboxWebhookUrl = `${(import.meta.env.VITE_SUPABASE_URL || 'https://kdzztkclpfgnjjqovkns.supabase.co').replace(/\/$/, '')}/functions/v1/inbox-webhook`

  const isOwner = workspaceRole === 'owner'
  const canInvite = canInviteMembers(workspaceRole)
  const inviteRoleOptions = useMemo(() => (
    isOwner ? ['member', 'viewer', 'admin'] : ['member', 'viewer']
  ), [isOwner])

  useEffect(() => {
    if (teamPilot || !canInvite) return
    setLoadingInvites(true)
    fetchWorkspaceInvites().then(setInvites).catch(() => {}).finally(() => setLoadingInvites(false))
  }, [activeWorkspaceId, canInvite, fetchWorkspaceInvites])

  useEffect(() => {
    if (!inviteRoleOptions.includes(inviteRole)) {
      setInviteRole(inviteRoleOptions[0])
      setInviteLink('')
    }
  }, [inviteRole, inviteRoleOptions])

  useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  useEffect(() => {
    setNewWebhookToken('')
    if (workspacePilot || !canManageWebhook || !activeWorkspaceId) {
      setWebhookTokens([])
      return
    }
    let cancelled = false
    setLoadingWebhookTokens(true)
    supabase
      .from('user_api_tokens')
      .select('id, name, created_at, last_used_at')
      .eq('workspace_id', activeWorkspaceId)
      .is('revoked_at', null)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!cancelled && !error) setWebhookTokens(data || [])
      })
      .finally(() => {
        if (!cancelled) setLoadingWebhookTokens(false)
      })
    return () => { cancelled = true }
  }, [activeWorkspaceId, canManageWebhook])

  useEffect(() => {
    setNewWsName(active?.name ?? '')
  }, [active?.name])

  useEffect(() => {
    setDisplayName(me?.displayName || '')
  }, [me?.displayName])

  useEffect(() => {
    if (!userId || deliveryPilot) return;
    fetchNotificationPreferences(userId)
      .then(setNotifPrefs)
      .catch(() => {});
  }, [userId]);

  const handleSaveNotifPrefs = async (patch) => {
    const updated = { ...notifPrefs, ...patch }
    setSavingNotif(true)
    try {
      await saveNotificationPreferences(userId, patch)
      setNotifPrefs(updated)
    } catch (e) {
      toast(getFriendlyErrorMessage(e, "Nepodařilo se uložit nastavení"), "error")
    } finally {
      setSavingNotif(false)
    }
  }

  const handleSaveName = async () => {
    if (!displayName.trim()) return
    setSavingProfile(true)
    try {
      await updateProfileDisplayName(displayName.trim())
      toast('Jméno uloženo', 'success')
    } catch (e) {
      toast(getFriendlyErrorMessage(e, 'Chyba'), 'error')
    } finally {
      setSavingProfile(false)
    }
  }

  const requestPasswordReset = async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(userEmail, {
      redirectTo: `${window.location.origin}?reset=1`,
    })
    if (error) throw error
  }

  const handleResetPassword = async () => {
    try {
      await requestPasswordReset()
    } catch (error) {
      toast(getFriendlyErrorMessage(error, 'Chyba'), 'error')
      return
    }
    setResetSent(true)
    toast('Odkaz pro reset hesla odeslán na email', 'success')
  }

  const handleLogout = async () => {
    if (!await confirm('Odhlásit se?', { confirmLabel: 'Odhlásit', confirmColor: '#3b82f6' })) return
    await logout()
  }

  const handleRename = async () => {
    if (!newWsName.trim()) return
    try {
      await renameWorkspace(newWsName.trim())
      setEditingName(false)
      toast('Přejmenováno', 'success')
    } catch (e) {
      toast(getFriendlyErrorMessage(e, 'Chyba'), 'error')
    }
  }

  const handleRoleChange = async (memberUserId, role) => {
    try {
      await updateMemberRole(memberUserId, role)
      toast('Role aktualizována', 'success')
    } catch (e) {
      toast(getFriendlyErrorMessage(e, 'Chyba'), 'error')
    }
  }

  const handleRemove = async (member, skipConfirm = false) => {
    if (!skipConfirm && !await confirm(`Odebrat ${member.email || member.userId.slice(0, 8)} z workspace?`, { confirmLabel: 'Odebrat', confirmColor: '#f59e0b' })) return
    try {
      await removeMember(member.userId)
      toast('Člen odebrán', 'success')
    } catch (e) {
      toast(getFriendlyErrorMessage(e, 'Chyba'), 'error')
    }
  }

  const handleLeave = async (skipConfirm = false) => {
    if (!skipConfirm && !await confirm('Opravdu chceš opustit tento workspace?', { confirmLabel: 'Opustit', confirmColor: '#f59e0b' })) return
    try {
      await leaveWorkspace()
      setPage('dashboard')
      toast('Opustil jsi workspace', 'success')
    } catch (e) {
      toast(getFriendlyErrorMessage(e, 'Chyba'), 'error')
    }
  }

  const handleGenerateLink = async () => {
    try {
      const link = await generateInviteLink(inviteRole)
      setInviteLink(link)
      const updated = await fetchWorkspaceInvites()
      setInvites(updated)
      toast('Odkaz vygenerován', 'success')
    } catch (e) {
      toast(getFriendlyErrorMessage(e, 'Chyba'), 'error')
    }
  }

  const handleRevoke = async (inviteId) => {
    try {
      await revokeInvite(inviteId)
      setInvites((prev) => prev.filter((i) => i.id !== inviteId))
      toast('Pozvánka zrušena', 'success')
    } catch (e) {
      toast(getFriendlyErrorMessage(e, 'Chyba'), 'error')
    }
  }

  const getMemberLabel = (m) => m.displayName || m.email || `${m.userId.slice(0, 8)}…`
  const getInitials = (m) => getWordInitials(m.displayName || m.email || m.userId || '?')
  const profileInitials = getWordInitials(me?.displayName || userEmail || '?')

  const inputStyle = {
    width: '100%',
    padding: isMobile ? '11px 12px' : '9px 12px',
    borderRadius: 11,
    border: '1px solid var(--border-soft)',
    background: 'var(--bg-2)',
    color: 'var(--text)',
    fontSize: isMobile ? 16 : 13,
    outline: 'none',
  }

  const handleCreateWebhookToken = async (e) => {
    e?.preventDefault()
    if (!activeWorkspaceId || creatingWebhookToken) return
    setCreatingWebhookToken(true)
    try {
      const { data, error } = await supabase.rpc('create_inbox_webhook_token', {
        p_workspace_id: activeWorkspaceId,
        p_name: webhookTokenName.trim() || 'Shortcuts / Webhook',
      })
      if (error) throw error
      if (data?.token) setNewWebhookToken(data.token)
      setWebhookTokenName('')
      setWebhookTokens((prev) => [
        { id: data.id, name: data.name, created_at: data.created_at, last_used_at: null },
        ...prev,
      ])
      toast('Webhook token vytvořen — ulož si ho, podruhé se nezobrazí', 'success')
    } catch (err) {
      toast(getFriendlyErrorMessage(err, 'Nepodařilo se vytvořit token'), 'error')
    } finally {
      setCreatingWebhookToken(false)
    }
  }

  const handleRevokeWebhookToken = async (id) => {
    try {
      const { error } = await supabase
        .from('user_api_tokens')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
      setWebhookTokens((prev) => prev.filter((t) => t.id !== id))
      toast('Webhook token zrušen', 'success')
    } catch (err) {
      toast(getFriendlyErrorMessage(err, 'Nepodařilo se zrušit token'), 'error')
    }
  }

  const copyText = (value, label) => {
    if (!value) return
    navigator.clipboard?.writeText(value)
      .then(() => toast(`${label} zkopírováno`, 'success'))
      .catch(() => toast('Nepodařilo se zkopírovat do schránky', 'error'))
  }

  const handleExportWorkspace = (format) => {
    const file = spaceExport({tasks,projects,notes,tags,quickTodos}, {id:activeWorkspaceId,name:active?.name},format)
    downloadExport(file)
    const {ext}=file
    toast(`Export ${ext.toUpperCase()} stažen`, 'success')
  }

  const mutedText = { fontSize: 13, color: 'var(--text-3)', lineHeight: 1.55 }
  const segmentedButton = (active) => ({
    padding: isMobile ? '9px 11px' : '8px 11px',
    borderRadius: 10,
    border: `1px solid ${active ? 'color-mix(in srgb, var(--accent) 38%, transparent)' : 'var(--border-soft)'}`,
    background: active ? 'var(--accent-soft)' : 'var(--bg-2)',
    color: active ? 'var(--accent)' : 'var(--text-2)',
    fontSize: 12,
    fontWeight: active ? 850 : 650,
  })
  const toggleStyle = (on) => ({
    width: 46,
    height: 26,
    borderRadius: 999,
    border: `1px solid ${on ? 'color-mix(in srgb, var(--accent) 36%, transparent)' : 'var(--border-soft)'}`,
    background: on ? 'var(--accent-soft)' : 'var(--bg-2)',
    position: 'relative',
    padding: 0,
    flexShrink: 0,
    cursor: 'pointer',
    transition: 'border-color .16s ease, background .16s ease',
  })
  const toggleKnobStyle = (on) => ({
    position: 'absolute',
    top: 3,
    left: on ? 23 : 3,
    width: 18,
    height: 18,
    borderRadius: '50%',
    background: on ? 'var(--accent)' : 'var(--text-3)',
    transition: 'left .16s ease, background .16s ease',
  })

  return (
    <div className={`content workspace-settings-page${showAppearance || showProfile || showSpace || showDelivery || showTeam ? " ws-appearance" : ""}`}>
      <style>{`
        body:has(.workspace-settings-page) .fab{display:none!important;}
        .workspace-settings-page{width:100%;max-width:var(--page-max-reading,1200px);margin:0;box-sizing:border-box;}
        .workspace-settings-page.ws-appearance{max-width:var(--page-max-reading,1200px);}
        .ws-appearance .ws-settings-panels{grid-template-columns:minmax(0,1fr);}
        .workspace-settings-page *{box-sizing:border-box;}
        .ws-settings-hero{margin-bottom:20px;}
        .ws-back{display:inline-flex;align-items:center;gap:4px;min-height:32px;margin-left:-6px;padding:0 8px;border:0;border-radius:10px;background:none;cursor:pointer;color:var(--text-2);font-size:13px;font-weight:650;}
        .ws-back:hover{background:var(--bg-2);color:var(--text);}
        .ws-settings-title{margin:10px 0 9px;font-family:var(--font-ui);font-size:var(--page-title-size,clamp(26px,3vw,34px));line-height:1.05;color:var(--text);letter-spacing:var(--page-title-tracking,-.035em);font-weight:650;}
        .ws-settings-meta{display:flex;align-items:center;gap:7px;flex-wrap:wrap;color:var(--text-3);font-size:13px;}
        .ws-meta-pill{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;border:1px solid var(--border-soft);background:var(--surface);color:var(--text-2);font-size:12.5px;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
        .ws-meta-pill.role{color:var(--accent);background:var(--accent-soft);border-color:color-mix(in srgb,var(--accent) 28%,var(--border-soft));}
        .ws-settings-layout{display:flex;flex-direction:column;gap:20px;align-items:stretch;}
        .ws-settings-tabs{position:static;background:transparent;border:0;border-bottom:1px solid var(--hairline,var(--border-soft));border-radius:0;padding:0;}
        .ws-settings-tabs-inner{display:flex;flex-direction:row;align-items:center;gap:4px;overflow-x:auto;scrollbar-width:none;}
        .ws-settings-tabs-inner::-webkit-scrollbar{display:none;}
        .ws-tab{display:inline-flex;align-items:center;gap:8px;width:auto;flex:0 0 auto;padding:10px 14px 12px;border-radius:0;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--text-2);font-size:13.5px;font-weight:600;text-align:left;white-space:nowrap;cursor:pointer;transition:color .14s ease,border-color .14s ease;}
        .ws-tab:hover{background:transparent;color:var(--text);}
        .ws-tab.active{background:transparent;color:var(--accent);font-weight:700;border-color:transparent;border-bottom-color:var(--accent);}
        .ws-settings-panels{display:grid;gap:10px;min-width:0;}
        .ws-card{background:var(--surface);border:1px solid var(--border-soft);border-radius:14px;padding:16px;min-width:0;}
        .ws-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;}
        .ws-card-action{flex:0 0 auto;}
        .ws-card-title-wrap{display:flex;gap:11px;align-items:flex-start;min-width:0;flex:1;}
        .ws-card-icon{width:32px;height:32px;border-radius:9px;display:grid;place-items:center;color:var(--accent);background:var(--accent-soft);flex:0 0 auto;}
        .ws-card-icon.danger{color:var(--red);background:var(--red-soft);}
        .ws-section-label{font-size:12.5px;color:var(--text-3);margin-bottom:4px;font-weight:650;}
        .ws-section-label.danger{color:var(--red);}
        .ws-card-title{font-size:14.5px;color:var(--text);font-weight:800;line-height:1.3;}
        .ws-card-desc{font-size:12.5px;color:var(--text-3);line-height:1.5;margin-top:4px;}
        .ws-card-body{margin-top:14px;}
        .ws-profile-card{display:flex;align-items:center;gap:14px;}
        .ws-avatar{width:50px;height:50px;border-radius:50%;background:linear-gradient(135deg,var(--accent),var(--accent-2));color:var(--bg);display:grid;place-items:center;font-size:17px;font-weight:700;flex:0 0 auto;}
        .ws-profile-name{font-family:var(--font-ui);font-size:18px;font-weight:650;line-height:1.2;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.01em;}
        .ws-profile-mail{font-size:13px;color:var(--text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:1px;}
        .ws-profile-role{display:inline-flex;margin-top:7px;padding:3px 8px;border-radius:999px;border:1px solid var(--border-soft);background:var(--bg-2);font-size:12px;color:var(--text-3);font-weight:650;}
        .ws-form-row{display:flex;gap:8px;flex-wrap:wrap;}
        .ws-form-hint{font-size:12px;color:var(--text-3);margin-top:8px;line-height:1.45;}
        .ws-danger-button{width:auto;}
        .ws-system-action{display:flex;align-items:center;gap:6px;flex:0 0 auto;}
        .ws-member-list,.ws-invite-list{border:1px solid var(--border-soft);border-radius:11px;overflow:hidden;}
        .ws-member-row,.ws-invite-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--border-soft);background:var(--surface);}
        .ws-member-row:nth-child(even),.ws-invite-row:nth-child(even){background:var(--bg-2);}
        .ws-member-row:last-child,.ws-invite-row:last-child{border-bottom:0;}
        .ws-member-avatar{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;flex:0 0 auto;}
        .ws-role-badge{font-size:12px;padding:3px 9px;border-radius:999px;font-weight:650;}
        .ws-mobile-break{display:flex;align-items:center;justify-content:space-between;gap:14px;}
        @media(max-width:767px){
          .workspace-settings-page{
            width:100%;
            padding:14px var(--page-pad-x,12px) calc(88px + max(6px, var(--safe-area-inset-bottom, 0px)))!important;
            max-width:none!important;
            overflow-x:clip;
          }
          .ws-settings-hero{
            margin:-2px 0 12px;
            padding:0 1px;
          }
          .ws-back{
            display:inline-flex;
            align-items:center;
            min-height:36px;
          }
          .ws-settings-title{
            font-size:30px;
            line-height:1;
            margin:7px 0 10px;
            letter-spacing:-.035em;
          }
          .ws-settings-meta{
            gap:6px;
            flex-wrap:nowrap;
            overflow-x:auto;
            scrollbar-width:none;
            margin-right:calc(-1 * var(--page-pad-x,12px));
            padding-right:var(--page-pad-x,12px);
            -webkit-overflow-scrolling:touch;
          }
          .ws-settings-meta::-webkit-scrollbar{display:none;}
          .ws-meta-pill{
            flex:0 0 auto;
            min-height:26px;
            padding:4px 9px;
            font-size:10.5px;
          }
          .ws-settings-email{
            flex:0 1 auto;
            min-width:0;
            max-width:170px;
            overflow:hidden;
            text-overflow:ellipsis;
            white-space:nowrap;
          }
          .ws-settings-layout{grid-template-columns:minmax(0,1fr);gap:12px;}
          .ws-settings-tabs{
            position:sticky;
            top:0;
            z-index:20;
            margin:0 calc(-1 * var(--page-pad-x,12px)) 4px;
            padding:7px var(--page-pad-x,12px) 8px;
            border:0;
            border-top:1px solid var(--border-soft);
            border-bottom:1px solid var(--border-soft);
            border-radius:0;
            background:color-mix(in srgb,var(--bg) 92%,transparent);
            backdrop-filter:blur(18px);
            -webkit-backdrop-filter:blur(18px);
          }
          .ws-settings-tabs-inner{
            display:flex;
            gap:7px;
            overflow-x:auto;
            padding-bottom:1px;
            scroll-snap-type:x proximity;
            scrollbar-width:none;
            -webkit-overflow-scrolling:touch;
          }
          .ws-settings-tabs-inner::-webkit-scrollbar{display:none;}
          .ws-settings-tabs-inner:has(.active) .ws-tab{scroll-snap-align:none;}
          .ws-tab{
            flex:0 0 auto;
            width:auto;
            min-width:0;
            min-height:36px;
            justify-content:center;
            gap:6px;
            padding:8px 12px;
            border-radius:999px;
            border:1px solid var(--border-soft);
            background:var(--surface);
            font-size:12px;
            font-weight:750;
            scroll-snap-align:start;
            box-shadow:none;
          }
          .ws-tab.active{
            background:color-mix(in srgb,var(--accent) 14%,var(--surface));
            border-color:color-mix(in srgb,var(--accent) 42%,var(--border-soft));
            box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--accent) 12%,transparent);
          }
          .ws-settings-panels{gap:9px;}
          .ws-card{
            width:100%;
            max-width:100%;
            overflow:hidden;
            overflow-wrap:break-word;
            padding:14px;
            border-radius:12px;
            background:color-mix(in srgb,var(--surface) 92%,var(--bg));
            box-shadow:none;
          }
          .ws-card-head{
            flex-direction:row;
            align-items:flex-start;
            gap:10px;
          }
          .ws-card-title-wrap{
            gap:10px;
            min-width:0;
          }
          .ws-card-title-wrap > div{
            min-width:0;
          }
          .ws-card-action{
            align-self:center;
            margin-left:auto;
          }
          .ws-card-icon{
            width:34px;
            height:34px;
            border-radius:10px;
          }
          .ws-section-label{
            font-size:9.5px;
            letter-spacing:.14em;
            margin-bottom:3px;
          }
          .ws-card-title{
            font-size:15.5px;
            line-height:1.22;
            letter-spacing:-.01em;
          }
          .ws-card-desc{
            font-size:12.5px;
            line-height:1.38;
            margin-top:3px;
            display:-webkit-box;
            -webkit-line-clamp:2;
            -webkit-box-orient:vertical;
            overflow:hidden;
          }
          .ws-card-body{margin-top:12px;}
          .ws-form-row input,.ws-form-row .ws-input,.ws-card input,.ws-card select,.ws-card textarea{min-width:0!important;max-width:100%;}
          .ws-profile-card{
            gap:12px;
            padding:14px;
            border-radius:13px;
          }
          .ws-avatar{
            width:48px;
            height:48px;
            font-size:15px;
          }
          .ws-profile-name{font-size:17px;}
          .ws-profile-mail{font-size:12.5px;}
          .ws-profile-role{
            margin-top:6px;
            padding:3px 7px;
            font-size:9.5px;
          }
          .ws-form-row{
            display:grid;
            grid-template-columns:minmax(0,1fr) auto;
            align-items:center;
            gap:8px;
          }
          .ws-form-row input{
            min-height:44px;
          }
          .ws-form-row .btn{
            min-height:42px;
            justify-content:center;
            padding:10px 13px;
          }
          .ws-card .btn{
            min-height:40px;
            justify-content:center;
            padding:9px 13px;
            border-radius:12px;
            font-size:12.5px;
            font-weight:800;
          }
          .ws-card .btn.primary{
            box-shadow:none;
          }
          .ws-card-body > .btn:not(.ws-danger-button){
            width:100%;
          }
          .ws-card-action .btn{
            min-width:0;
            white-space:nowrap;
          }
          .ws-system-action{
            width:auto;
            margin-top:0;
          }
          .ws-system-action svg{
            display:none;
          }
          .ws-danger-button{
            width:100%;
            min-height:42px;
          }
          .ws-mobile-break{
            align-items:flex-start;
            flex-direction:column;
            gap:10px;
          }
          .ws-mobile-break > .btn,
          .ws-mobile-break > select,
          .ws-mobile-break > div:last-child:not(:first-child){
            width:100%!important;
          }
          .ws-mobile-break > div[style*="display: flex"]{
            display:grid!important;
            grid-template-columns:1fr 1fr;
          }
          .ws-form-hint{
            font-size:12px;
            margin-top:6px;
          }
          .ws-member-row{align-items:flex-start;flex-wrap:wrap;padding:11px 10px;min-height:52px;}
          .ws-member-row > div[style*="flex: 1"]{min-width:0!important;}
          .ws-member-row > div[style*="flex: 1"] > div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
          .ws-member-row select{width:100%!important;}
          .ws-member-actions{display:grid!important;grid-template-columns:minmax(0,1fr) 42px;width:calc(100% - 40px);gap:7px!important;margin-left:40px;min-width:0;}
          .ws-member-actions .btn{width:42px;padding-left:0!important;padding-right:0!important;}
          .ws-invite-row{display:grid!important;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;}
          .ws-invite-row span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
          .ws-invite-row .btn{grid-column:1 / -1;width:100%;min-height:38px;}
          .ws-card + .ws-card { margin-top: 10px; }
          .ws-section-label { margin-bottom: 8px; margin-top: 4px; }
        }
        @media(max-width:380px){
          .workspace-settings-page{padding-left:12px!important;padding-right:12px!important;}
          .ws-settings-tabs{margin-left:-12px;margin-right:-12px;padding-left:12px;padding-right:12px;}
          .ws-settings-email{max-width:135px;}
          .ws-form-row{grid-template-columns:1fr;}
          .ws-form-row .btn{width:100%;}
          .ws-member-actions{width:100%;margin-left:0;}
        }
        .ws-crumbs{display:flex;align-items:center;gap:6px;min-width:0;margin:0 0 14px!important;padding:0!important;}
        .ws-crumbs .ws-back{width:34px;height:34px;min-height:34px;padding:0;margin:0 0 0 -6px;justify-content:center;}
        .ws-crumbs .ws-settings-title{margin:0!important;font-size:14px!important;line-height:1.2!important;letter-spacing:0!important;font-weight:650;color:var(--text-2);}
        .ws-crumb-sep{color:var(--text-3);font-size:14px;}
        .ws-crumb-space{font-size:14px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;}
      `}</style>

      {/* Etapa 9: kompaktní drobečková navigace místo velké hlavičky – obsah začíná hned pod ní. */}
      <div className="ws-settings-hero ws-crumbs">
        <button className="ws-back" aria-label="Zpět" title="Zpět" onClick={() => navigate(() => setPage(prevPage || 'dashboard'))}><Icon name="chevron-left" size={18} color="currentColor" strokeWidth={2} /></button>
        <h1 className="ws-settings-title">Nastavení</h1>
        <span className="ws-crumb-sep" aria-hidden="true">›</span>
        <span className="ws-crumb-space">{active?.name || 'Pracovní prostor'}</span>
      </div>

      <div className="ws-settings-layout">
        <aside className="ws-settings-tabs">
          <div ref={tabList} className="ws-settings-tabs-inner">
            {tabs.map((tab) => {
              const selected = activeTab === tab.id
              return (
                <button key={tab.id} aria-current={selected ? 'page' : undefined} onClick={() => !selected && navigate(() => setActiveTab(tab.id))} className={`ws-tab ${selected ? 'active' : ''}`}>
                  <Icon name={tab.icon} size={15} color="currentColor" strokeWidth={1.9} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
        </aside>

        <div className="ws-settings-panels">
          {showProfile && (
            <React.Suspense fallback={<PageLoading label="Načítám profil…" />}>
              <ProfileSettings key={JSON.stringify([userId,activeWorkspaceId])}
                settings={uiSettings} onDirty={setProfileDirty}
                userId={userId} workspaceId={activeWorkspaceId} workspace={active?.name}
                name={me?.displayName || ''} email={userEmail} role={roleCz(me?.role ?? workspaceRole)}
                saveName={updateProfileDisplayName} logout={logout}
                resetPassword={requestPasswordReset}
                admin={isSystemAdmin ? () => navigate(() => setPage('admin')) : undefined}
              />
            </React.Suspense>
          )}
          {!showProfile && activeTab === 'account' && (
            <>
              <section className="ws-card ws-profile-card">
                <div className="ws-avatar">{profileInitials}</div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="ws-profile-name">{me?.displayName || 'Bez jména'}</div>
                  <div className="ws-profile-mail">{userEmail}</div>
                  <span className="ws-profile-role">{roleCz(me?.role ?? workspaceRole)}</span>
                </div>
              </section>

              <Section label="Zobrazované jméno" description="Tohle jméno vidí ostatní členové workspace." icon="user">
                <div className="ws-form-row">
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
                    placeholder="Tvoje jméno..."
                    style={{ ...inputStyle, flex: 1, minWidth: 220 }}
                  />
                  <button className="btn primary" onClick={handleSaveName} disabled={!displayName.trim() || savingProfile || displayName.trim() === (me?.displayName || '')} style={{ opacity: !displayName.trim() || savingProfile || displayName.trim() === (me?.displayName || '') ? 0.5 : 1 }}>
                    {savingProfile ? 'Ukládám…' : 'Uložit'}
                  </button>
                </div>
              </Section>

              {isSystemAdmin && (
                <Section label="Správa systému" title="Administrace systému Zentero" description="Globální správa uživatelů, monitoring, logy a obnovení smazaných dat z koše." icon="settings" tone="accent" action={
                  <button className="btn primary ws-system-action" onClick={() => setPage('admin')}>
                    <Icon name="settings" size={14} color="currentColor" /> Otevřít
                  </button>
                } />
              )}

              <Section label="Heslo" title="Obnova hesla" description="Pošleme odkaz pro bezpečný reset hesla na e-mail účtu." icon="key-round">
                {resetSent ? (
                  <div style={{ fontSize: 13, color: 'var(--green)' }}>Odkaz pro reset hesla byl odeslán na {userEmail}.</div>
                ) : (
                  <button className="btn" onClick={handleResetPassword}>Odeslat odkaz pro reset hesla</button>
                )}
              </Section>

              <Section label="Odhlášení" title="Odhlásit se z aplikace" description="Ukončí aktuální relaci na tomto zařízení." icon="log-out" tone="danger">
                <button className="btn danger ws-danger-button" onClick={handleLogout}>Odhlásit se</button>
              </Section>
            </>
          )}

          {showSpace && (
            <React.Suspense fallback={<PageLoading label="Načítám prostor…" />}>
              <SpaceSettings key={JSON.stringify([userId, activeWorkspaceId])} app={preferences}
                membersPage={() => setActiveTab('members')} leave={() => handleLeave(true)}
                endpoint={inboxWebhookUrl} />
            </React.Suspense>
          )}
          {!showSpace && activeTab === 'workspace' && (
            <>
              <Section label="Název workspace" icon="briefcase">
                {editingName ? (
                  <div className="ws-form-row">
                    <input
                      autoFocus
                      value={newWsName}
                      onChange={(e) => setNewWsName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleRename(); if (e.key === 'Escape') setEditingName(false) }}
                      style={{ ...inputStyle, flex: 1, minWidth: 220 }}
                    />
                    <button className="btn primary" onClick={handleRename}>Uložit</button>
                    <button className="btn" onClick={() => setEditingName(false)}>Zrušit</button>
                  </div>
                ) : (
                  <div className="ws-mobile-break">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontFamily: 'var(--font-ui)', fontSize: isMobile ? 19 : 21, fontWeight: 650, lineHeight: 1.2, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{active?.name || 'Bez názvu'}</div>
                      <FormHint>{workspaceMembers.length} členů · tvoje role: {roleCz(workspaceRole)}</FormHint>
                    </div>
                    {isOwner && <button className="btn" onClick={() => { setEditingName(true); setNewWsName(active?.name ?? '') }}>Přejmenovat</button>}
                  </div>
                )}
              </Section>

              {canManageWebhook && (
                <Section
                  label="Integrace"
                  title="Inbox Webhook & Apple Shortcuts"
                  description="Vytvoř osobní API token pro rychlé přidávání úkolů do tohoto workspace z Apple Shortcuts, Terminálu nebo automatizací."
                  icon="zap"
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <code style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, background: 'var(--bg-2)', border: '1px solid var(--border-soft)', color: 'var(--text)', wordBreak: 'break-all', flex: 1 }}>
                        POST {inboxWebhookUrl}
                      </code>
                      <button type="button" className="btn" onClick={() => copyText(inboxWebhookUrl, 'URL endpointu')}>
                        Kopírovat URL
                      </button>
                    </div>

                    <form onSubmit={handleCreateWebhookToken} className="ws-form-row">
                      <input
                        value={webhookTokenName}
                        onChange={(e) => setWebhookTokenName(e.target.value)}
                        placeholder="Název tokenu (např. iPhone Shortcuts)"
                        maxLength={80}
                        style={{ ...inputStyle, flex: 1, minWidth: 200 }}
                      />
                      <button type="submit" className="btn primary" disabled={creatingWebhookToken}>
                        {creatingWebhookToken ? 'Vytvářím…' : 'Vytvořit token'}
                      </button>
                    </form>

                    {newWebhookToken && (
                      <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg-2)', border: '1px solid var(--accent, var(--border-soft))', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>
                          Nový token (zobrazuje se jen jednou):
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <code style={{ fontSize: 12, wordBreak: 'break-all', flex: 1, color: 'var(--text)' }}>{newWebhookToken}</code>
                          <button type="button" className="btn primary" onClick={() => copyText(newWebhookToken, 'Token')}>
                            Kopírovat token
                          </button>
                        </div>
                      </div>
                    )}

                    {loadingWebhookTokens ? (
                      <div style={mutedText}>Načítám tokeny…</div>
                    ) : webhookTokens.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {webhookTokens.map((t) => (
                          <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 10px', borderRadius: 10, background: 'var(--bg-2)', border: '1px solid var(--border-soft)' }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {t.name}
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
                                Vytvořeno {formatDate(t.created_at)}
                                {t.last_used_at ? ` · naposledy použito ${formatDate(t.last_used_at)}` : ' · zatím nepoužito'}
                              </div>
                            </div>
                            <button type="button" className="btn danger" onClick={() => handleRevokeWebhookToken(t.id)}>
                              Zrušit
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={mutedText}>Zatím nemáš žádný aktivní webhook token pro tento workspace.</div>
                    )}
                  </div>
                </Section>
              )}

              <Section label="Záloha dat" title="Export dat workspace" description="Stáhne lokální kopii projektů, úkolů, podúkolů a poznámek z tohoto workspace." icon="download">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn" onClick={() => handleExportWorkspace('json')}>Stáhnout JSON</button>
                  <button className="btn" onClick={() => handleExportWorkspace('markdown')}>Stáhnout Markdown</button>
                </div>
              </Section>

              <Section label="Nebezpečná zóna" title="Opustit workspace" description="Akce se týká jen tvého členství v tomto workspace." icon="alert-triangle" tone="danger">
                {!isOwner && (
                  <button
                    className="btn danger ws-danger-button"
                    onClick={isMobile ? () => setPendingAction({ type: 'leave' }) : () => handleLeave()}
                  >
                    Opustit workspace
                  </button>
                )}
                {isOwner && workspaceMembers.length === 1 && <div style={mutedText}>Workspace nelze opustit, jsi jediný člen.</div>}
                {isOwner && workspaceMembers.length > 1 && <div style={mutedText}>Jako owner nemůžeš workspace opustit. Nejprve předej ownership.</div>}
              </Section>
            </>
          )}

          {showTeam && (
            <React.Suspense fallback={<PageLoading label="Načítám členy týmu…" />}>
              <TeamSettings app={preferences} />
            </React.Suspense>
          )}
          {!showTeam && activeTab === 'members' && (
            <>
              <Section label={`Členové (${workspaceMembers.length})`} title="Tým workspace" description="Správa rolí a přístupů v aktuálním workspace." icon="users">
                <div className="ws-member-list">
                  {workspaceMembers.map((m) => {
                    const color = roleColor(m.role)
                    const roleOptions = ['admin', 'member', 'viewer'].filter((role) => canChangeMemberRole(workspaceRole, role))
                    const canChangeThisRole = canChangeMemberRole(workspaceRole, m.role)
                    const canRemoveThisMember = canRemoveMember(workspaceRole, m.role, { isSelf: m.userId === userId })
                    const canShowMemberActions = canChangeThisRole || canRemoveThisMember
                    return (
                      <div key={m.userId} className="ws-member-row interactive-row">
                        <div className="ws-member-avatar" style={{ background: `${color}22`, border: `1px solid ${color}55`, color }}>
                          {getInitials(m)}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, color: 'var(--text)', fontWeight: 750, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{getMemberLabel(m)}</div>
                          {m.email && m.displayName && <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{m.email}</div>}
                        </div>
                        {canShowMemberActions ? (
                          <div className="ws-member-actions" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            {canChangeThisRole ? (
                              <select value={m.role} onChange={(e) => handleRoleChange(m.userId, e.target.value)} style={{ ...inputStyle, width: 90, padding: '6px 8px', fontSize: 12 }}>
                                {roleOptions.map((role) => (
                                  <option key={role} value={role}>{role}</option>
                                ))}
                              </select>
                            ) : (
                              <span className="ws-role-badge" style={{ border: `1px solid ${color}44`, color, background: `${color}18` }}>{roleCz(m.role)}</span>
                            )}
                            {canRemoveThisMember && (
                              <button className="btn danger" style={{ padding: '7px 10px' }} onClick={() => isMobile ? setPendingAction({ type: 'remove', member: m }) : handleRemove(m)}>
                                <Icon name="trash" size={12} color="currentColor" strokeWidth={2} />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="ws-role-badge" style={{ border: `1px solid ${color}44`, color, background: `${color}18` }}>{roleCz(m.role)}</span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </Section>

              {canInvite && (
                <Section label="Pozvat člena" title="Pozvánka do workspace" description="Vygeneruj odkaz s rolí a pošli ho novému členovi." icon="user-plus">
                  <div className="chips" style={{ marginBottom: 12 }}>
                    {inviteRoleOptions.map((r) => (
                      <button key={r} className={`chip ${inviteRole === r ? 'active' : ''}`} onClick={() => { setInviteRole(r); setInviteLink('') }}>
                        {r}
                      </button>
                    ))}
                  </div>

                  {inviteLink ? (
                    <div>
                      <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 8 }}>Odkaz platí 7 dní.</div>
                      <div className="ws-form-row">
                        <input readOnly value={inviteLink} style={{ ...inputStyle, flex: 1, minWidth: 240 }} onClick={(e) => e.target.select()} />
                        <button className="btn primary" onClick={() => { navigator.clipboard.writeText(inviteLink); toast('Zkopírováno', 'success') }}>Kopírovat</button>
                        <button className="btn" onClick={() => { setInviteLink('') }}>Nový</button>
                      </div>
                    </div>
                  ) : (
                    <button className="btn primary" onClick={handleGenerateLink}>Vygenerovat odkaz</button>
                  )}

                  <FormHint>{loadingInvites ? 'Načítám pozvánky...' : `Čekající pozvánky: ${invites.length}`}</FormHint>
                  {invites.length > 0 && (
                    <div className="ws-invite-list" style={{ marginTop: 8 }}>
                      {invites.map((inv) => (
                        <div key={inv.id} className="ws-invite-row interactive-row">
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>{inv.role}</span>
                          <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>vyprší {formatDate(inv.expires_at, { day: 'numeric', month: 'numeric', year: 'numeric' })}</span>
                          <span style={{ flex: 1 }} />
                          <button className="btn danger" style={{ padding: '5px 9px' }} onClick={() => handleRevoke(inv.id)}>Zrušit</button>
                        </div>
                      ))}
                    </div>
                  )}
                </Section>
              )}
            </>
          )}

          {showDelivery && (
            <React.Suspense fallback={<PageLoading label="Načítám předvolby…" />}>
              <DeliverySettings key={JSON.stringify([userId, activeWorkspaceId])} userId={userId}
                workspace={active?.name} settings={uiSettings} push={push} />
            </React.Suspense>
          )}
          {!showDelivery && activeTab === 'notifications' && (
            <>
              <Section label="Notifikace" title="Push upozornění" description="Upozornění na blížící se termíny a připomínky." icon="bell">
                {!push.supported ? (
                  <div style={mutedText}>Push notifikace nejsou v tomto prohlížeči podporovány nebo není nastaven VAPID klíč.</div>
                ) : push.permission === 'denied' ? (
                  <div style={mutedText}>Notifikace jsou blokovány. Povol je v nastavení prohlížeče a stránku obnov.</div>
                ) : (
                  <div className="ws-mobile-break">
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{push.subscribed ? 'Notifikace jsou zapnuté' : 'Push notifikace'}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
                        {push.subscribed ? 'Upozorníme tě na blížící se termíny a připomínky.' : 'Dostávej upozornění i když je app zavřená.'}
                      </div>
                    </div>
                    <button
                      className={`btn${push.subscribed ? '' : ' primary'}`}
                      onClick={async () => {
                        if (push.phase === 'other' && !await confirm('Přesunout odběr z jiného prostoru sem?', {confirmLabel:'Přesunout'})) return
                        const action = push.subscribed ? push.unsubscribe : push.subscribe;
                        action().catch((err) => toast(err?.message || 'Nepodařilo se změnit nastavení notifikací', 'error'));
                      }}
                      disabled={push.loading}
                      style={{ flexShrink: 0, minWidth: 120 }}
                    >
                      {push.loading ? '…' : push.subscribed ? 'Vypnout' : 'Zapnout'}
                    </button>
                  </div>
                )}
              </Section>

              <Section label="Preference" title="Typy upozornění" description="Vyber si, které typy notifikací chceš dostávat." icon="sliders-horizontal">
                <div style={{ display: 'grid', gap: 12 }}>
                  {[
                    { key: 'push_task_reminders', label: 'Push připomínky úkolů', desc: 'Upozornění v čas nastavené připomínky', disabled: !push.subscribed },
                    { key: 'push_daily_digest', label: 'Push denní souhrn', desc: 'Ranní přehled úkolů na dnes', disabled: !push.subscribed },
                    { key: 'email_task_reminders', label: 'E-mailové připomínky úkolů', desc: 'E-mail v čas nastavené připomínky' },
                    { key: 'email_daily_digest', label: 'E-mailový denní souhrn', desc: 'Ranní přehled úkolů, termínů a projektů' },
                  ].map(({ key, label, desc, disabled }) => (
                    <div key={key} className="ws-mobile-break" style={{ alignItems: 'center', opacity: disabled ? 0.56 : 1 }}>
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{label}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{desc}</div>
                      </div>
                      <button
                        className={`btn${notifPrefs[key] ? ' primary' : ''}`}
                        onClick={() => handleSaveNotifPrefs({ [key]: !notifPrefs[key] })}
                        disabled={savingNotif || disabled}
                        style={{ flexShrink: 0, minWidth: 88 }}
                      >
                        {notifPrefs[key] ? 'Zapnuto' : 'Vypnuto'}
                      </button>
                    </div>
                  ))}

                  <div className="ws-mobile-break" style={{ alignItems: 'center', paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>Čas denního souhrnu</div>
                      <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Ve kolik hodin chceš ranní souhrn dostat (středoevropský čas, UTC+1/+2).</div>
                    </div>
                    <select
                      value={notifPrefs.digest_hour}
                      onChange={(e) => handleSaveNotifPrefs({ digest_hour: Number(e.target.value) })}
                      disabled={savingNotif || (!notifPrefs.email_daily_digest && !notifPrefs.push_daily_digest)}
                      style={{ ...inputStyle, width: 112, flexShrink: 0 }}
                    >
                      {Array.from({ length: 24 }, (_, h) => (
                        <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                      ))}
                    </select>
                  </div>
                </div>
              </Section>
            </>
          )}

          {showAppearance && (
            <React.Suspense fallback={<PageLoading label="Načítám vzhled…" />}>
              <AppearanceSettings key={userId} preferences={preferences} onDirty={setAppearanceDirty} />
            </React.Suspense>
          )}
          {activeTab === 'app' && (
            <>
              <Section label="O aplikaci" title={`Zentero ${APP_VERSION}`} description={`Vydáno ${formatDate(APP_RELEASE_DATE, { day: 'numeric', month: 'long', year: 'numeric' })}`} icon="zap"
                action={<button className="btn" onClick={() => window.dispatchEvent(new Event('app:whats-new'))}>Co je nového</button>} />
              <ViewportDiagnostics />
              {!APPEARANCE_PILOT && <>
              <Section label="Vzhled" title="Vizuální režim aplikace" icon="palette">
                <div style={{ display: 'grid', gap: 16 }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>Režim</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {[
                        { id: 'dark', label: 'Tmavý' },
                        { id: 'light', label: 'Světlý' },
                        { id: 'system', label: 'Systém' },
                      ].map((mode) => (
                        <button key={mode.id} onClick={() => { updateUiSettings({ themeMode: mode.id }) }} style={segmentedButton(uiSettings.themeMode === mode.id)}>
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>Accent barva</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))', gap: 8 }}>
                      {Object.entries(accentThemes || {}).map(([key, preset]) => {
                        const palette = preset[dk ? 'dark' : 'light']
                        const activePreset = uiSettings.accent === key
                        return (
                          <button key={key} onClick={() => updateUiSettings({ accent: key })} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '9px 10px', borderRadius: 10, border: `1px solid ${activePreset ? palette.accent : 'var(--border-soft)'}`, background: activePreset ? 'var(--accent-soft)' : 'var(--bg-2)', color: activePreset ? 'var(--accent)' : 'var(--text-2)', fontWeight: 800, fontSize: 12, textAlign: 'left' }}>
                            <span style={{ width: 18, height: 18, borderRadius: '50%', background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2})`, boxShadow: activePreset ? '0 0 0 3px var(--accent-soft)' : 'none', flexShrink: 0 }} />
                            {preset.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </Section>

              <Section label="Rozhraní" title="Hustota a animace" icon="sliders-horizontal">
                <div style={{ display: 'grid', gap: 14 }}>
                  <div className="ws-mobile-break">
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>Hustota UI</div>
                      <div style={{ ...mutedText, fontSize: 12 }}>Kompaktní režim zmenší mezery a zrychlí skenování delších seznamů.</div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={() => updateUiSettings({ density: 'comfortable' })} style={segmentedButton(uiSettings.density === 'comfortable')}>Pohodlná</button>
                      <button onClick={() => updateUiSettings({ density: 'compact' })} style={segmentedButton(uiSettings.density === 'compact')}>Kompaktní</button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>Omezit animace</div>
                      <div style={{ ...mutedText, fontSize: 12 }}>Vypne většinu přechodů a animací v rozhraní.</div>
                    </div>
                    <button onClick={() => updateUiSettings((prev) => ({ reducedMotion: !prev.reducedMotion }))} style={toggleStyle(uiSettings.reducedMotion)} aria-label="Omezit animace">
                      <span style={toggleKnobStyle(uiSettings.reducedMotion)} />
                    </button>
                  </div>
                </div>
              </Section>

              </>}
              <Section label="Start aplikace" title="Výchozí stránka" description="Tahle stránka se otevře po dalším načtení aplikace." icon="home">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {defaultPages.map((item) => (
                    <button key={item.id} onClick={() => updateUiSettings({ defaultPage: item.id })} style={segmentedButton(uiSettings.defaultPage === item.id)}>
                      {item.label}
                    </button>
                  ))}
                </div>
              </Section>

              <Section label="Workspace branding" title="Sdílené barvy workspace" icon="sparkles" action={
                <span style={{ fontSize: 12, fontWeight: 650, color: 'var(--text-3)', background: 'var(--bg-2)', border: '1px solid var(--border-soft)', borderRadius: 999, padding: '3px 9px' }}>V přípravě</span>
              }>
                <div style={mutedText}>Logo, ikona a sdílená accent barva workspace pro celý tým — uložení na backend bude součástí dalšího vydání. Osobní barva je tvoje lokální preference a ostatní ji nevidí.</div>
              </Section>
            </>
          )}
        </div>
      </div>

      {isMobile && pendingAction && (
        <>
          <div
            onClick={() => setPendingAction(null)}
            style={{ position: 'fixed', inset: 0, zIndex: 99998, background: 'rgba(0,0,0,0.45)' }}
          />
          <div
            style={{
              position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 99999,
              background: 'var(--bg-2)', borderRadius: '16px 16px 0 0',
              paddingBottom: 'calc(20px + var(--safe-area-inset-bottom, 0px))',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div style={{ width: 40, height: 4, borderRadius: 2, background: 'var(--border)', margin: '12px auto 8px' }} />
            <div style={{ padding: '12px 16px 16px' }}>
              <p style={{ fontSize: 14, color: 'var(--text)', marginBottom: 16, fontWeight: 600 }}>
                {pendingAction.type === 'leave' ? 'Opustit workspace?' : `Odebrat ${pendingAction.member?.email || pendingAction.member?.userId?.slice(0, 8) || 'člena'}?`}
              </p>
              <p style={{ fontSize: 13, color: 'var(--text-3)', marginBottom: 20, lineHeight: 1.5 }}>
                {pendingAction.type === 'leave'
                  ? 'Tato akce je nevratná. Přijdeš o přístup ke všem datům workspace.'
                  : 'Člen ztratí přístup k workspace.'}
              </p>
              <button
                onClick={async () => {
                  if (pendingAction.type === 'leave') await handleLeave(true)
                  else await handleRemove(pendingAction.member, true)
                  setPendingAction(null)
                }}
                style={{
                  width: '100%', padding: '13px', borderRadius: 12,
                  background: '#ef4444', color: '#fff', border: 'none',
                  fontSize: 15, fontWeight: 700, cursor: 'pointer', marginBottom: 8,
                }}
              >
                {pendingAction.type === 'leave' ? 'Odejít' : 'Odebrat'}
              </button>
              <button
                onClick={() => setPendingAction(null)}
                style={{
                  width: '100%', padding: '12px', borderRadius: 12,
                  background: 'var(--bg-2)', color: 'var(--text-2)',
                  border: '1px solid var(--border)', fontSize: 14, fontWeight: 600, cursor: 'pointer',
                }}
              >
                Zrušit
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
