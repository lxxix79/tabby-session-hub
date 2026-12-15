import { Injectable, Optional } from '@angular/core'
import { Subscription } from 'rxjs'
import { ConfigService } from 'tabby-core'
import { BaseTerminalTabComponent, TerminalDecorator } from 'tabby-terminal'
import { SessionPasswordStore } from './password-store'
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

    constructor(
        private config: ConfigService,
        @Optional() private passwordStore?: SessionPasswordStore,
    ) {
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
        let profile = (tab as any).profile
        this.passwordStore?.installBridge()
        if (this.passwordStore && !this.passwordStore.isNativeAvailable() && profile?.options && !profile.options.password) {
            const fallbackPwd = this.passwordStore.loadFallback(profile)
            if (fallbackPwd) {
                const ephemeral = JSON.parse(JSON.stringify(profile))
                ephemeral.options = { ...(ephemeral.options || {}), password: fallbackPwd }
                ;(tab as any).profile = ephemeral
                profile = ephemeral
            }
        }
        const profileId: string = profile?.id || ''
        const profileName: string = profile?.name || tab.title || 'SSH'
        const kaOverride = profileId ? hubCfg.profileKeepAlive[profileId] : undefined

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

        const logOverride = profileId ? hubCfg.profileLog[profileId] : undefined
        const logDirectory = logOverride?.directory?.trim() || hubCfg.logDirectory
        const logMode: SessionLogMode = logOverride?.logMode || hubCfg.logMode
        const logTimestamp: boolean = typeof logOverride?.timestamp === 'boolean'
            ? logOverride.timestamp
            : hubCfg.logTimestamp
        const logBaseName = buildLogBaseName(hubCfg.logFilenameTemplate, profileName)

        let enableLog = false
        if (logOverride?.mode === 'enabled') enableLog = true
        else if (logOverride?.mode === 'disabled') enableLog = false
        else enableLog = hubCfg.logDefaultEnabled

        if (enableLog) {
            try {
                state.logger = new SessionLogWriter(logDirectory, logBaseName, logMode, logTimestamp)
            } catch (err) {
                console.error('[Session Hub] Failed to initialize session log:', err)
            }
        }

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
