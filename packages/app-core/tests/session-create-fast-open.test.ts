import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HistoryEntry } from '../src/types'

const { proxy, transport, configure, storage, authenticate, acp, codex } = vi.hoisted(() => ({
  configure: { configureHistory: vi.fn() },
  proxy: {
    sessionHistory: vi.fn(), messageFeedbackList: vi.fn(), sessionModels: vi.fn(),
    sessionList: vi.fn(), sessionCreate: vi.fn(), sessionProjections: vi.fn(),
    sessionSelectPermission: vi.fn(), hostDescribe: vi.fn(), workspaceList: vi.fn(),
  },
  transport: {
    connect: vi.fn(), close: vi.fn(), checkHealth: vi.fn(), refreshBackends: vi.fn(),
    hasCodex: vi.fn(), hasCursor: vi.fn(), hasAntigravity: vi.fn(), hasPi: vi.fn(), hasOpencode: vi.fn(), hasClaude: vi.fn(), hasHermes: vi.fn(), hasKimi: vi.fn(), hasCopilot: vi.fn(),
    requireClaude: vi.fn(), requireHermes: vi.fn(), requireKimi: vi.fn(), requireCopilot: vi.fn(),
  },
  acp: {
    call: vi.fn(), transferCall: vi.fn(), openStream: vi.fn(), prompt: vi.fn(),
    sessionModels: vi.fn(), selectModel: vi.fn(), archiveSession: vi.fn(), createSession: vi.fn(),
  },
  storage: {
    saveRecentWorkspaces: vi.fn(), saveLastConnectedDeviceId: vi.fn(), loadCodexPermissionPresets: vi.fn(), saveCodexPermissionPreset: vi.fn(),
  },
  codex: { request: vi.fn(), subscribe: vi.fn() },
  authenticate: vi.fn(),
}))

vi.mock('expo-haptics', () => ({ impactAsync: async () => undefined, ImpactFeedbackStyle: { Light: 'light' } }))
vi.mock('../src/services/network-route', () => ({ resolveAutomaticPreferredTransports: async () => ['relay'] }))
vi.mock('../src/services/connection', () => ({
  AndroidRemoteConnection: class {
    configureHistory(compact: boolean) { return configure.configureHistory(compact) }
    requireProxy() { return proxy }
    connect = transport.connect
    close = transport.close
    checkHealth = transport.checkHealth
    refreshBackends = transport.refreshBackends
    hasCodex = transport.hasCodex
    requireCodex() { return codex }
    hasCursor = transport.hasCursor
    hasPi = transport.hasPi
    hasAntigravity = transport.hasAntigravity
    hasOpencode = transport.hasOpencode
    hasClaude = transport.hasClaude
    hasHermes = transport.hasHermes
    hasKimi = transport.hasKimi
    hasCopilot = transport.hasCopilot
    requireCursor() { return acp }
    requireAntigravity() { return acp }
    requirePi() { return acp }
    requireOpencode() { return acp }
    requireClaude() { transport.requireClaude(); return acp }
    requireHermes() { transport.requireHermes(); return acp }
    requireKimi() { transport.requireKimi(); return acp }
    requireCopilot() { transport.requireCopilot(); return acp }
    getNetworkDetails() { return Promise.resolve(undefined) }
    getStats() { return { mode: 'Relay', connected: true } }
  },
}))
vi.mock('../src/services/storage', () => storage)
vi.mock('../src/services/login', () => ({}))
vi.mock('../src/services/server-session', () => ({ serverSession: { authenticate } }))

import { useAppStore } from '../src/state/store'
import { useBrowseMemory } from '../src/services/browse-memory'
import { strings } from '../src/locales/i18n'
import type { RemoteSession } from '../src/types'

const workspace = {
  workspaceId: 'w1', backend: 'harness' as const, path: '/repo', title: 'repo',
  sessionIds: [] as string[], createdAt: '', updatedAt: '',
}

const page = (events: HistoryEntry[]) => ({ events, throughSeq: 0, hasMore: false })

const findSession = (id: string): RemoteSession | undefined =>
  useAppStore.getState().sessions.find(item => item.sessionId === id)

beforeEach(() => {
  vi.resetAllMocks()
  transport.checkHealth.mockResolvedValue(true)
  transport.hasCodex.mockReturnValue(false)
  transport.hasCursor.mockReturnValue(false)
  transport.hasPi.mockReturnValue(false)
  transport.hasAntigravity.mockReturnValue(false)
  transport.hasOpencode.mockReturnValue(false)
  transport.hasClaude.mockReturnValue(false)
  transport.hasHermes.mockReturnValue(false)
  transport.hasKimi.mockReturnValue(false)
  transport.hasCopilot.mockReturnValue(false)
  configure.configureHistory.mockReset().mockResolvedValue(undefined)
  proxy.sessionHistory.mockResolvedValue(page([]))
  proxy.messageFeedbackList.mockResolvedValue([])
  proxy.sessionModels.mockResolvedValue(undefined)
  proxy.sessionList.mockRejectedValue(new Error('sessionList must not gate a new chat'))
  storage.loadCodexPermissionPresets.mockResolvedValue({})
  useBrowseMemory.setState({
    entries: {}, catalogs: {}, hostModes: {}, resume: false, notifications: true, autoConnectHost: true, ready: true,
  })
  useAppStore.setState({
    ...useAppStore.getInitialState(),
    selectedDevice: { deviceId: 'dev-1', identityKey: 'key-1' } as never,
    config: { baseUrl: 'https://example.com', account: 'test' },
    connection: { phase: 'connected', stats: { mode: 'Relay', connected: true } },
    workspaces: [structuredClone(workspace)],
    sessions: [],
    defaultPermissionPreset: 'default',
  })
})

describe('new Harness chat opens without a catalog scan', () => {
  it('selects the created session immediately and skips list, feedback and model round trips', async () => {
    proxy.sessionCreate.mockResolvedValueOnce({ sessionId: 'new-fast' })
    let finishHistory!: (value: ReturnType<typeof page>) => void
    proxy.sessionHistory.mockReturnValueOnce(new Promise(resolve => { finishHistory = resolve }))
    // Even a stalled history-mode round trip must not block a blank new chat.
    let finishConfigure!: () => void
    configure.configureHistory.mockReturnValueOnce(new Promise<void>(resolve => { finishConfigure = resolve }))
    const creating = useAppStore.getState().createSession('w1')
    await vi.waitFor(() => expect(proxy.sessionHistory).toHaveBeenCalledOnce())
    expect(configure.configureHistory).toHaveBeenCalledWith(false)

    // The session is already visible and current while history is still loading.
    const loading = useAppStore.getState()
    expect(loading.selectedSession).toMatchObject({
      sessionId: 'new-fast', backend: 'harness', blank: true, running: false, updatedAt: expect.any(Number),
    })
    expect(loading.selectedSession?.projections?.values?.permissions).toEqual({ currentValue: 'default' })
    expect(loading.sessions.filter(item => item.sessionId === 'new-fast')).toHaveLength(1)
    expect(loading.workspaces[0]?.sessionIds[0]).toBe('new-fast')
    expect(loading.busyAction).toBe('session:new-fast')
    expect(proxy.sessionCreate).toHaveBeenCalledWith('w1')
    expect(proxy.sessionList).not.toHaveBeenCalled()
    expect(proxy.messageFeedbackList).not.toHaveBeenCalled()

    finishHistory(page([]))
    expect(await creating).toBe(true)
    finishConfigure()
    const ready = useAppStore.getState()
    expect(ready.busyAction).toBeUndefined()
    expect(ready.selectedSession?.sessionId).toBe('new-fast')
    expect(findSession('new-fast')?.updatedAt).toEqual(expect.any(Number))
    // A blank idle conversation has no ratings and needs no feedback request.
    expect(proxy.messageFeedbackList).not.toHaveBeenCalled()
    expect(await vi.waitFor(() => expect(proxy.sessionModels).toHaveBeenCalledWith('new-fast')))
  })

  it('proves the explicit default permission with one projection read instead of the full catalog', async () => {
    useAppStore.setState({ defaultPermissionPreset: 'danger-full-access' })
    proxy.sessionCreate.mockResolvedValueOnce({ sessionId: 'new-perm' })
    proxy.sessionSelectPermission.mockResolvedValueOnce(undefined)
    proxy.sessionProjections.mockResolvedValueOnce({
      permissions: { currentValue: 'danger-full-access', options: [{ value: 'danger-full-access', name: 'danger-full-access' }] },
      title: 'Projected title',
    })
    expect(await useAppStore.getState().createSession('w1')).toBe(true)
    expect(proxy.sessionSelectPermission).toHaveBeenCalledWith('new-perm', 'danger-full-access')
    expect(proxy.sessionProjections).toHaveBeenCalledWith('new-perm')
    expect(proxy.sessionList).not.toHaveBeenCalled()
    expect(proxy.messageFeedbackList).not.toHaveBeenCalled()
    const state = useAppStore.getState()
    expect(state.selectedSession?.sessionId).toBe('new-perm')
    expect(state.selectedSession?.projections?.values?.permissions).toEqual({
      currentValue: 'danger-full-access', options: [{ value: 'danger-full-access', name: 'danger-full-access' }],
    })
  })

  it('refuses to open when the Host projection does not confirm the requested permission', async () => {
    useAppStore.setState({ defaultPermissionPreset: 'danger-full-access' })
    proxy.sessionCreate.mockResolvedValueOnce({ sessionId: 'new-unconfirmed' })
    proxy.sessionSelectPermission.mockResolvedValueOnce(undefined)
    proxy.sessionProjections.mockResolvedValueOnce({ permissions: { currentValue: 'default' } })
    expect(await useAppStore.getState().createSession('w1')).toBe(false)
    expect(proxy.sessionHistory).not.toHaveBeenCalled()
    expect(proxy.sessionList).not.toHaveBeenCalled()
    expect(useAppStore.getState().selectedSession?.sessionId).not.toBe('new-unconfirmed')
    expect(useAppStore.getState().error).toBe(strings.settings.defaultPermissionNotConfirmed)
  })

  it('falls back to the catalog row when the Host does not expose session/projections', async () => {
    useAppStore.setState({ defaultPermissionPreset: 'workspace-write' })
    proxy.sessionCreate.mockResolvedValueOnce({ sessionId: 'new-legacy' })
    proxy.sessionSelectPermission.mockResolvedValueOnce(undefined)
    proxy.sessionProjections.mockRejectedValueOnce(Object.assign(new Error('unknown endpoint'), { code: 'METHOD_NOT_FOUND' }))
    proxy.sessionList.mockResolvedValueOnce([{
      sessionId: 'new-legacy', backend: 'harness', updatedAt: 50, running: false, blank: true,
      projections: { values: { permissions: { currentValue: 'workspace-write' } } },
    }])
    expect(await useAppStore.getState().createSession('w1')).toBe(true)
    expect(proxy.sessionProjections).toHaveBeenCalledWith('new-legacy')
    expect(proxy.sessionList).toHaveBeenCalledOnce()
    expect(useAppStore.getState().selectedSession).toMatchObject({
      sessionId: 'new-legacy', updatedAt: 50, projections: { values: { permissions: { currentValue: 'workspace-write' } } },
    })
  })

  it('still requests ratings before releasing a non-blank conversation', async () => {
    const existing: RemoteSession = { sessionId: 's-old', backend: 'harness', updatedAt: 10, running: false, blank: false }
    useAppStore.setState({ sessions: [existing] })
    let finishFeedback!: (rows: []) => void
    proxy.messageFeedbackList.mockReturnValueOnce(new Promise(resolve => { finishFeedback = resolve }))
    const opening = useAppStore.getState().openSession(existing)
    await vi.waitFor(() => expect(proxy.messageFeedbackList).toHaveBeenCalledWith('s-old'))
    expect(useAppStore.getState().busyAction).toBe('session:s-old')
    finishFeedback([])
    expect(await opening).toBe(true)
    expect(useAppStore.getState().busyAction).toBeUndefined()
  })
})
