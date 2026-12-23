import { useRequestedSettingsTab } from '../navigation/settingsTab.js'
import React, { useState } from 'react';
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { useConfirm } from '../components/Confirm.jsx'
import Icon from '../components/Icon.jsx'
import AppSettings from './AppSettings.jsx'
import { usePushNotifications } from '../hooks/usePushNotifications.js'
import { supabase } from '../supabase.js'
import { getFriendlyErrorMessage } from '../services/errorMessageService.js'
import PageLoading from '../components/states/PageLoading.jsx'

// Keep disabled builds free of the editor and its offline assets.
const AppearanceSettings = React.lazy(() => import('./AppearanceSettings.jsx'))

const TeamSettings = React.lazy(() => import('./TeamSettings.jsx'))
const DeliverySettings = React.lazy(() => import('./DeliverySettings.jsx'))
const SpaceSettings = React.lazy(() => import('./SpaceSettings.jsx'))
const ProfileSettings = React.lazy(() => import('./ProfileSettings.jsx'))

const tabs = [
  { id: 'account', label: 'Můj profil', icon: 'user' },
  { id: 'workspace', label: 'Prostor', icon: 'settings' },
  { id: 'members', label: 'Členové', icon: 'users' },
  { id: 'notifications', label: 'Upozornění', icon: 'bell' },
  ...([{ id: 'appearance', label: 'Vzhled', icon: 'palette' }]),
  { id: 'app', label: 'Aplikace', icon: 'sliders-horizontal' },
]

const ROLE_CZ = { owner: 'vlastník', admin: 'správce', member: 'člen', viewer: 'pozorovatel' }
function roleCz(role) { return ROLE_CZ[role] || role }


export default function WorkspaceSettingsPage({ initialTab = 'workspace' }) {
  const preferences = useApp()
  const { workspaces, activeWorkspaceId, workspaceMembers, workspaceRole, userId,
    removeMember, leaveWorkspace,
    setPage, prevPage, isMobile,
    userEmail, logout, updateProfileDisplayName,
    uiSettings, updateUiSettings, isSystemAdmin } = preferences
  const toast = useToast()
  const confirm = useConfirm()

  const active = workspaces.find((w) => w.id === activeWorkspaceId)
  const me = workspaceMembers.find((m) => m.userId === userId)
  const [activeTab, setActiveTab] = useState(initialTab)
  const [appearanceDirty, setAppearanceDirty] = useState(false)
  const [profileDirty, setProfileDirty] = useState(false)
  const push = usePushNotifications(activeTab === 'notifications')
  const showTeam = activeTab === 'members'
  const showDelivery = activeTab === 'notifications'
  const showSpace = activeTab === 'workspace'
  const showProfile = activeTab === 'account'
  const showAppearance = activeTab === 'appearance'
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

  const [pendingAction, setPendingAction] = useState(null)


  const inboxWebhookUrl = `${(import.meta.env.VITE_SUPABASE_URL || 'https://kdzztkclpfgnjjqovkns.supabase.co').replace(/\/$/, '')}/functions/v1/inbox-webhook`


  const [shownInitial, setShownInitial] = useState(initialTab)
  if (shownInitial !== initialTab) { setShownInitial(initialTab); setActiveTab(initialTab) }
  useRequestedSettingsTab(setActiveTab)

  const requestPasswordReset = async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(userEmail, {
      redirectTo: `${window.location.origin}?reset=1`,
    })
    if (error) throw error
  }

  const handleRemove = async (member, skipConfirm = false) => {
    if (!skipConfirm && !await confirm(`Odebrat ${member.email || member.userId.slice(0, 8)} z prostoru?`, { confirmLabel: 'Odebrat', confirmColor: '#f59e0b' })) return
    try {
      await removeMember(member.userId)
      toast('Člen odebrán', 'success')
    } catch (e) {
      toast(getFriendlyErrorMessage(e, 'Chyba'), 'error')
    }
  }

  const handleLeave = async (skipConfirm = false) => {
    if (!skipConfirm && !await confirm('Opustit tento prostor? Přijdeš o přístup ke všem jeho datům.', { confirmLabel: 'Opustit', confirmColor: '#f59e0b' })) return
    try {
      await leaveWorkspace()
      setPage('dashboard')
      toast('Prostor je opuštěný', 'success')
    } catch (e) {
      toast(getFriendlyErrorMessage(e, 'Chyba'), 'error')
    }
  }


  return (
    <div className="content workspace-settings-page ws-appearance">
      <style>{`
        .workspace-settings-page{width:100%;max-width:var(--page-max-reading,1200px);margin:0;box-sizing:border-box;}
        .workspace-settings-page.ws-appearance{max-width:var(--page-max-reading,1200px);}
        .ws-appearance .ws-settings-panels{grid-template-columns:minmax(0,1fr);}
        .workspace-settings-page *{box-sizing:border-box;}
        .ws-settings-hero{margin-bottom:20px;}
        .ws-back{display:inline-flex;align-items:center;gap:4px;min-height:32px;margin-left:-6px;padding:0 8px;border:0;border-radius:10px;background:none;cursor:pointer;color:var(--text-2);font-size:13px;font-weight:650;}
        .ws-back:hover{background:var(--bg-2);color:var(--text);}
        .ws-settings-title{margin:10px 0 9px;font-family:var(--font-ui);font-size:var(--page-title-size,clamp(26px,3vw,34px));line-height:1.05;color:var(--text);letter-spacing:var(--page-title-tracking,-.035em);font-weight:650;}
        .ws-settings-layout{display:flex;flex-direction:column;gap:20px;align-items:stretch;}
        .ws-settings-tabs{position:static;background:transparent;border:0;border-bottom:1px solid var(--hairline,var(--border-soft));border-radius:0;padding:0;}
        .ws-settings-tabs-inner{display:flex;flex-direction:row;align-items:center;gap:4px;overflow-x:auto;scrollbar-width:none;}
        .ws-settings-tabs-inner::-webkit-scrollbar{display:none;}
        .ws-tab{display:inline-flex;align-items:center;gap:8px;width:auto;flex:0 0 auto;padding:10px 14px 12px;border-radius:0;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--text-2);font-size:13.5px;font-weight:600;text-align:left;white-space:nowrap;cursor:pointer;transition:color .14s ease,border-color .14s ease;}
        .ws-tab:hover{background:transparent;color:var(--text);}
        .ws-tab.active{background:transparent;color:var(--accent);font-weight:700;border-color:transparent;border-bottom-color:var(--accent);}
        .ws-settings-panels{display:grid;gap:10px;min-width:0;}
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
        }
        @media(max-width:380px){
          .workspace-settings-page{padding-left:12px!important;padding-right:12px!important;}
          .ws-settings-tabs{margin-left:-12px;margin-right:-12px;padding-left:12px;padding-right:12px;}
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

          {showSpace && (
            <React.Suspense fallback={<PageLoading label="Načítám prostor…" />}>
              <SpaceSettings key={JSON.stringify([userId, activeWorkspaceId])} app={preferences}
                membersPage={() => setActiveTab('members')} leave={() => handleLeave(true)}
                endpoint={inboxWebhookUrl} />
            </React.Suspense>
          )}

          {showTeam && (
            <React.Suspense fallback={<PageLoading label="Načítám členy týmu…" />}>
              <TeamSettings app={preferences} />
            </React.Suspense>
          )}

          {showDelivery && (
            <React.Suspense fallback={<PageLoading label="Načítám předvolby…" />}>
              <DeliverySettings key={JSON.stringify([userId, activeWorkspaceId])} userId={userId}
                workspace={active?.name} settings={uiSettings} push={push} />
            </React.Suspense>
          )}

          {showAppearance && (
            <React.Suspense fallback={<PageLoading label="Načítám vzhled…" />}>
              <AppearanceSettings key={userId} preferences={preferences} onDirty={setAppearanceDirty} />
            </React.Suspense>
          )}
          {activeTab === 'app' && <AppSettings settings={uiSettings} onChange={updateUiSettings} />}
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
                {pendingAction.type === 'leave' ? 'Opustit prostor?' : `Odebrat ${pendingAction.member?.email || pendingAction.member?.userId?.slice(0, 8) || 'člena'}?`}
              </p>
              <p style={{ fontSize: 13, color: 'var(--text-3)', marginBottom: 20, lineHeight: 1.5 }}>
                {pendingAction.type === 'leave'
                  ? 'Přijdeš o přístup ke všem jeho datům. Nepůjde to vrátit.'
                  : 'Člen přijde o přístup k prostoru.'}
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
