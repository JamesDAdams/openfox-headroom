import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { register, deactivate } from './index.js'
import * as client from './client.js'

describe('openfox-headroom plugin', () => {
  let calls: Record<string, any>
  let mockSettings: Record<string, any>
  let mockLogger: any
  let registry: any

  beforeEach(() => {
    calls = {}
    mockSettings = {}
    mockLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }
    registry = {
      context: {
        settings: vi.fn(() => mockSettings),
        publish: vi.fn((panelId, key, value) => {
          calls[`published_${panelId}_${key}`] = value
        }),
        notify: vi.fn(),
        logger: mockLogger,
      },
      registerSettings: vi.fn((s) => {
        calls.settings = s
      }),
      registerMessageTransform: vi.fn((t) => {
        calls.transform = t
      }),
      registerRpc: vi.fn((name, handler) => {
        calls[`rpc_${name}`] = handler
      }),
      registerUiPanel: vi.fn((p) => {
        calls.panel = p
      }),
      registerUiAction: vi.fn((a) => {
        calls.action = a
      }),
      registerUiComponent: vi.fn((c) => {
        calls[`component_${c.id}`] = c
      }),
      registerSettingsTab: vi.fn((tab) => {
        calls.settingsTab = tab
      }),
      registerAsset: vi.fn((asset) => {
        calls.asset = asset
      }),
    }
  })

  afterEach(async () => {
    await deactivate()
    vi.restoreAllMocks()
  })

  it('registers all contributions during register()', () => {
    register(registry)

    expect(registry.registerSettings).toHaveBeenCalled()
    expect(calls.settings.fields.some((f: any) => f.key === 'daemonStatus' && f.type === 'status')).toBe(true)
    expect(calls.settings.fields.some((f: any) => f.key === 'startProxy' && f.type === 'button')).toBe(true)
    expect(calls.settings.fields.some((f: any) => f.key === 'restartProxy' && f.type === 'button')).toBe(true)
    expect(calls.settings.fields.some((f: any) => f.key === 'stopProxy' && f.type === 'button')).toBe(true)

    expect(registry.registerMessageTransform).toHaveBeenCalled()
    expect(calls.transform.id).toBe('headroom')
    expect(calls.transform.priority).toBe(50)

    expect(registry.registerUiPanel).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'headroom-dashboard',
        kind: 'iframe',
        url: 'http://127.0.0.1:8787/dashboard',
        size: '3xl',
      }),
    )

    expect(registry.registerUiComponent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'headroom-header-btn',
        zone: 'header.actions',
      }),
    )

    expect(calls.action).toMatchObject({
      slot: 'plugin.menu',
      onActivate: { kind: 'openPanel', panelId: 'headroom-dashboard' },
    })

    const showHeaderButton = calls.settings.fields.find((f: any) => f.key === 'showHeaderButton')
    expect(showHeaderButton?.default).toBe(false)

    expect(registry.registerUiComponent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'headroom-stats-summary',
        zone: 'stats.modal.summary',
      }),
    )

    expect(registry.registerRpc).toHaveBeenCalledWith('startProxy', expect.any(Function))
    expect(registry.registerRpc).toHaveBeenCalledWith('stopProxy', expect.any(Function))
    expect(registry.registerRpc).toHaveBeenCalledWith('restartProxy', expect.any(Function))
    expect(registry.registerRpc).toHaveBeenCalledWith('installCli', expect.any(Function))
    expect(registry.registerRpc).toHaveBeenCalledWith('getStatus', expect.any(Function))
    expect(registry.registerRpc).toHaveBeenCalledWith('getSessionStats', expect.any(Function))
    expect(registry.registerRpc).toHaveBeenCalledWith('checkHealth', expect.any(Function))
    expect(registry.registerRpc).toHaveBeenCalledWith('refreshStatus', expect.any(Function))
  })

  it('publishes green status dot when proxy is running', async () => {
    vi.spyOn(client, 'checkHeadroomAvailability').mockResolvedValue({
      available: true,
      installed: true,
      running: true,
      version: '0.37.0',
      proxyUrl: 'http://127.0.0.1:8787',
    })

    register(registry)
    await calls.rpc_refreshStatus()

    expect(registry.context.publish).toHaveBeenCalledWith(
      'headroom-header-btn',
      'content',
      expect.objectContaining({
        type: 'button',
        icon: expect.stringContaining('#22c55e'),
      }),
    )
  })

  it('publishes red status dot when proxy is stopped', async () => {
    vi.spyOn(client, 'checkHeadroomAvailability').mockResolvedValue({
      available: false,
      installed: true,
      running: false,
      version: '0.37.0',
      proxyUrl: 'http://127.0.0.1:8787',
    })

    register(registry)
    await calls.rpc_refreshStatus()

    expect(registry.context.publish).toHaveBeenCalledWith(
      'headroom-header-btn',
      'content',
      expect.objectContaining({
        type: 'button',
        icon: expect.stringContaining('#ef4444'),
      }),
    )
  })

  it('getStatus returns status object with localized text and tone', async () => {
    vi.spyOn(client, 'checkHeadroomAvailability').mockResolvedValue({
      available: true,
      installed: true,
      running: true,
      version: '0.37.0',
      proxyUrl: 'http://127.0.0.1:8787',
    })

    register(registry)
    const status = await calls.rpc_getStatus()
    expect(status.running).toBe(true)
    expect(status.tone).toBe('success')
    expect(status.text.en).toContain('Running (http://127.0.0.1:8787)')
  })

  it('hides header button when showHeaderButton is false', async () => {
    mockSettings['showHeaderButton'] = false
    vi.spyOn(client, 'checkHeadroomAvailability').mockResolvedValue({
      available: true,
      installed: true,
      running: true,
      version: '0.37.0',
      proxyUrl: 'http://127.0.0.1:8787',
    })

    register(registry)
    await calls.rpc_refreshStatus()

    expect(registry.context.publish).toHaveBeenCalledWith(
      'headroom-header-btn',
      'content',
      expect.objectContaining({
        type: 'stack',
        children: [],
      }),
    )
  })

  it('registers an empty header slot when showHeaderButton is false', () => {
    mockSettings['showHeaderButton'] = false
    vi.spyOn(client, 'checkHeadroomAvailability').mockReturnValue(new Promise(() => {}) as any)

    register(registry)

    expect(calls['component_headroom-header-btn'].component).toEqual({
      type: 'stack',
      direction: 'row',
      children: [],
    })
  })

  it('re-registers the header button when showHeaderButton changes', async () => {
    mockSettings['showHeaderButton'] = true
    vi.spyOn(client, 'checkHeadroomAvailability').mockResolvedValue({
      available: true,
      installed: true,
      running: true,
      version: '0.37.0',
      proxyUrl: 'http://127.0.0.1:8787',
    })

    register(registry)
    await calls.rpc_refreshStatus()
    expect(calls['component_headroom-header-btn'].component.type).toBe('button')

    mockSettings['showHeaderButton'] = false
    await calls.rpc_refreshStatus()

    expect(calls['component_headroom-header-btn'].component).toEqual({
      type: 'stack',
      direction: 'row',
      children: [],
    })
  })

  it('launches proxy on startup when autoStart is true', async () => {
    mockSettings['autoStart'] = true
    const startSpy = vi.spyOn(client, 'startHeadroomProxy').mockResolvedValue({
      success: true,
      message: 'started',
    })

    register(registry)
    expect(startSpy).toHaveBeenCalled()
  })

  it('invokes startProxy, stopProxy, and restartProxy RPC handlers', async () => {
    register(registry)

    const startSpy = vi.spyOn(client, 'startHeadroomProxy').mockResolvedValue({ success: true, message: 'ok' })
    const stopSpy = vi.spyOn(client, 'stopHeadroomProxy').mockResolvedValue({ success: true, message: 'stopped' })
    const restartSpy = vi.spyOn(client, 'restartHeadroomProxy').mockResolvedValue({ success: true, message: 'restarted' })

    const startRes = await calls.rpc_startProxy()
    expect(startSpy).toHaveBeenCalled()
    expect(startRes.success).toBe(true)

    const stopRes = await calls.rpc_stopProxy()
    expect(stopSpy).toHaveBeenCalled()
    expect(stopRes.success).toBe(true)

    const restartRes = await calls.rpc_restartProxy()
    expect(restartSpy).toHaveBeenCalled()
    expect(restartRes.success).toBe(true)

    const installSpy = vi.spyOn(client, 'installHeadroomCli').mockResolvedValue({ success: true, message: 'installed' })
    const installRes = await calls.rpc_installCli()
    expect(installSpy).toHaveBeenCalled()
    expect(installRes.success).toBe(true)
    expect(registry.context.notify).toHaveBeenCalled()
  })

  it('compresses messages via transform and updates session token stats', async () => {
    register(registry)

    const compressSpy = vi.spyOn(client, 'compressMessagesWithHeadroom').mockResolvedValue({
      messages: [{ role: 'user', content: 'compressed prompt' }],
      tokensBefore: 100,
      tokensAfter: 40,
      tokensSaved: 60,
      compressionRatio: 0.4,
      transformsApplied: ['smart_crusher'],
      compressed: true,
    })

    const initialMessages = [{ role: 'user' as const, content: 'original prompt' }]
    const result = await calls.transform.transform(initialMessages, { model: 'gpt-4o', sessionId: 'sess-123' })

    expect(compressSpy).toHaveBeenCalledWith({
      messages: initialMessages,
      model: 'gpt-4o',
      headroomUrl: 'http://127.0.0.1:8787',
      frozenMessageCount: undefined,
      tokenBudget: undefined,
    })

    expect(result.messages[0].content).toBe('compressed prompt')
    expect(result.metadata.tokensSaved).toBe(60)

    const stats = await calls.rpc_getSessionStats({}, { sessionId: 'sess-123' })
    expect(stats.tokensSaved).toBe(60)
    expect(stats.compressionsCount).toBe(1)
  })

  it('serves the stats summary card from the live session stats RPC', async () => {
    register(registry)

    vi.spyOn(client, 'compressMessagesWithHeadroom').mockResolvedValue({
      messages: [{ role: 'user', content: 'compressed prompt' }],
      tokensBefore: 100,
      tokensAfter: 40,
      tokensSaved: 60,
      compressionRatio: 0.4,
      transformsApplied: ['smart_crusher'],
      compressed: true,
    })
    await calls.transform.transform([{ role: 'user' as const, content: 'original prompt' }], {
      model: 'gpt-4o',
      sessionId: 'sess-123',
    })

    // The card declares an RPC content source so the modal always resolves
    // fresh numbers instead of relying on values published mid-compression.
    expect(calls['component_headroom-stats-summary'].contentSource).toEqual({
      kind: 'rpc',
      method: 'headroom.getStatsSummary',
      refreshMs: 5000,
    })

    const summary = await calls['rpc_headroom.getStatsSummary']({}, { sessionId: 'sess-123' })
    const items = summary.content.children[0].items
    expect(items[0].value).toBe('60')
    expect(items[1].value).toBe('60.0%')
    expect(items[2].value).toBe('1')

    // A session that never compressed renders zeroes, not raw placeholders.
    const empty = await calls['rpc_headroom.getStatsSummary']({}, { sessionId: 'other-session' })
    const emptyItems = empty.content.children[0].items
    expect(emptyItems[0].value).toBe('0')
    expect(emptyItems[1].value).toBe('0%')
    expect(emptyItems[2].value).toBe('0')
  })
})
