import { Injectable } from '@angular/core'
import { Subscription } from 'rxjs'
import { ConfigService } from 'tabby-core'
import { BaseTerminalTabComponent, TerminalDecorator } from 'tabby-terminal'
import { buildLogBaseName, SessionLogWriter } from './session-logger'
import { decodePayload, getSessionHubConfig, SessionLogMode } from './types'

interface TabRuntimeState {
    timer: ReturnType<typeof setTimeout> | null
    subs: Subscription[]
    logger: SessionLogWriter | null
    active: boolean
}

@Injectable()
export class SessionHubDecorator extends TerminalDecorator {
    private states = new WeakMap<BaseTerminalTabComponent<any>, TabRuntimeState>()

    constructor(private config: ConfigService) {
        super()
    }

    private isSshTab(tab: BaseTerminalTabComponent<any>): boolean {
        const profileType = (tab as any).profile?.type
        const componentName = tab.constructor?.name || ''
        return profileType === 'ssh' || componentName.includes('SSH')
    }

    attach(tab: BaseTerminalTabComponent<any>): void {
        if (!this.isSshTab(tab) || this.states.has(tab)) return

        const state: TabRuntimeState = { timer: null, subs: [], logger: null, active: true }
        this.states.set(tab, state)

        const originalDestroy = tab.ngOnDestroy.bind(tab)
        tab.ngOnDestroy = () => {
            this.detach(tab)
            originalDestroy()
        }

        const hubCfg = getSessionHubConfig(this.config)
        const profile = (tab as any).profile
        const profileId: string = profile?.id || ''
        const profileName: string = profile?.name || tab.title || 'SSH'
        const kaOverride = profileId ? hubCfg.profileKeepAlive[profileId] : undefined

        // 1. 经典 SSH 协议保活
        const protoMode = kaOverride?.protocolMode || 'inherit'
        const enableProtoKa = protoMode === 'enabled'
            ? true
            : protoMode === 'disabled'
                ? false
                : hubCfg.protocolKeepAliveEnabled
        const protoInterval = kaOverride?.protocolInterval ?? hubCfg.protocolKeepAliveInterval

        if (profile?.options) {
            if (enableProtoKa) {
                profile.options.keepaliveInterval = Math.max(5, protoInterval) * 1000
                if (!profile.options.keepaliveCountMax) {
                    profile.options.keepaliveCountMax = 3
                }
            } else if (protoMode === 'disabled') {
                profile.options.keepaliveInterval = 0
            }
        }

        // 2. 空闲自动输入保活（单会话覆盖优先，否则按全局开关且发送内容非空）
        const idleSeconds = kaOverride?.idleSeconds ?? hubCfg.idleSeconds
        const payload = kaOverride?.payload !== undefined ? kaOverride.payload : hubCfg.payload
        const resetOnOutput = kaOverride?.resetOnOutput ?? hubCfg.resetOnOutput
        const hasPayload = payload.length > 0

        let enableIdleString = false
        if (hasPayload) {
            if (kaOverride?.mode === 'enabled') enableIdleString = true
            else if (kaOverride?.mode === 'disabled') enableIdleString = false
            else enableIdleString = hubCfg.defaultEnabled
        }

        // 3. 会话日志（单会话覆盖优先，否则按全局开关）
        const logOverride = profileId ? hubCfg.profileLog[profileId] : undefined
        const logDirectory = logOverride?.directory?.trim() || hubCfg.logDirectory
        const logMode: SessionLogMode = logOverride?.logMode || hubCfg.logMode
        const logBaseName = buildLogBaseName(hubCfg.logFilenameTemplate, profileName)

        let enableLog = false
        if (logOverride?.mode === 'enabled') enableLog = true
        else if (logOverride?.mode === 'disabled') enableLog = false
        else enableLog = hubCfg.logDefaultEnabled

        // 4. 初始化日志写入器
        if (enableLog) {
            try {
                state.logger = new SessionLogWriter(logDirectory, logBaseName, logMode)
            } catch (err) {
                console.error('[Session Hub] Failed to initialize session log:', err)
            }
        }

        // 5. 初始化空闲自动输入定时器
        let resetIdleTimer = () => {}
        if (enableIdleString && hasPayload) {
            const idleMs = Math.max(5, idleSeconds) * 1000
            const dataToSend = decodePayload(payload)
            resetIdleTimer = () => {
                if (!state.active) return
                if (state.timer) clearTimeout(state.timer)
                state.timer = setTimeout(() => {
                    if (state.active && tab.session && tab.session.open) {
                        tab.sendInput(dataToSend)
                    }
                    resetIdleTimer()
                }, idleMs)
            }

            if (tab.input$) {
                state.subs.push(tab.input$.subscribe(() => resetIdleTimer()))
            }
            resetIdleTimer()
        }

        // 6. 绑定远端输出（写入日志 & 重置空闲计时）
        if (state.logger || (enableIdleString && hasPayload && resetOnOutput)) {
            let currentSessionSub: Subscription | null = null
            const bindSessionOutput = (session: any) => {
                if (currentSessionSub) {
                    currentSessionSub.unsubscribe()
                    currentSessionSub = null
                }
                if (session && session.output$) {
                    currentSessionSub = session.output$.subscribe((chunk: any) => {
                        if (state.logger) state.logger.write(chunk)
                        if (enableIdleString && hasPayload && resetOnOutput) resetIdleTimer()
                    })
                    state.subs.push(currentSessionSub)
                }
            }

            bindSessionOutput(tab.session)

            if (tab.sessionChanged$ && typeof tab.sessionChanged$.subscribe === 'function') {
                state.subs.push(
                    tab.sessionChanged$.subscribe((session: any) => {
                        bindSessionOutput(session)
                        if (enableIdleString && hasPayload) resetIdleTimer()
                    }),
                )
            }
        }
    }

    detach(tab: BaseTerminalTabComponent<any>): void {
        const state = this.states.get(tab)
        if (!state) return
        state.active = false
        if (state.timer) clearTimeout(state.timer)
        for (const sub of state.subs) sub.unsubscribe()
        state.subs = []
        if (state.logger) {
            state.logger.close()
            state.logger = null
        }
        this.states.delete(tab)
    }
}