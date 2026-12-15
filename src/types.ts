import * as os from 'os'
import * as path from 'path'
import { Injectable } from '@angular/core'
import { ConfigProvider, ConfigService } from 'tabby-core'

export interface ForwardedPortConfig {
    type: 'Local' | 'Remote' | 'Dynamic'
    host: string
    port: number
    targetAddress: string
    targetPort: number
    description: string
}

export interface LoginScriptConfig {
    expect: string
    send: string
    isRegex: boolean
    optional: boolean
}

export type OverrideMode = 'inherit' | 'enabled' | 'disabled'
export type SessionLogMode = 'clean' | 'raw'
export type HubLanguage = 'zh' | 'en'

export interface ProfileKeepAliveOverride {
    protocolMode?: OverrideMode
    protocolInterval?: number
    mode: OverrideMode
    idleSeconds?: number
    payload?: string
    resetOnOutput?: boolean
}

export interface ProfileLogOverride {
    mode: OverrideMode
    logMode?: SessionLogMode
    timestamp?: boolean
    directory?: string
}

export interface SessionHubConfig {
    language: HubLanguage
    sidebarPinned: boolean
    sidebarWidth: number
    protocolKeepAliveEnabled: boolean
    protocolKeepAliveInterval: number
    defaultEnabled: boolean
    idleSeconds: number
    payload: string
    resetOnOutput: boolean
    profileKeepAlive: Record<string, ProfileKeepAliveOverride>
    logDefaultEnabled: boolean
    logDirectory: string
    logFilenameTemplate: string
    logMode: SessionLogMode
    logTimestamp: boolean
    profileLog: Record<string, ProfileLogOverride>
    starredProfiles: string[]
    starredGroups: string[]
    groupProfileOrder: Record<string, string[]>
}

export interface ImportedSession {
    selected: boolean
    isDuplicate?: boolean
    source: 'xshell' | 'mobaxterm' | 'securecrt'
    name: string
    groupName: string
    host: string
    port: number
    user: string
    privateKey?: string
    socksProxyHost?: string
    socksProxyPort?: number
    jumpHostName?: string
    forwardedPorts: ForwardedPortConfig[]
    scripts: LoginScriptConfig[]
}

export function getDefaultLogDir(): string {
    return path.join(os.homedir(), 'SessionHubLogs')
}

export const DEFAULT_HUB_CONFIG: SessionHubConfig = {
    language: 'zh',
    sidebarPinned: true,
    sidebarWidth: 250,
    protocolKeepAliveEnabled: true,
    protocolKeepAliveInterval: 60,
    defaultEnabled: false,
    idleSeconds: 600,
    payload: '',
    resetOnOutput: true,
    profileKeepAlive: {},
    logDefaultEnabled: true,
    logDirectory: getDefaultLogDir(),
    logFilenameTemplate: '{session}-{date}-{time}',
    logMode: 'clean',
    logTimestamp: false,
    profileLog: {},
    starredProfiles: [],
    starredGroups: [],
    groupProfileOrder: {},
}

@Injectable()
export class SessionHubConfigProvider extends ConfigProvider {
    defaults = {
        sessionHub: {
            ...DEFAULT_HUB_CONFIG,
            profileKeepAlive: {},
            profileLog: {},
            starredProfiles: [],
            starredGroups: [],
            groupProfileOrder: {},
        },
    }
}

export function getSessionHubConfig(config: ConfigService): SessionHubConfig {
    if (!config.store.sessionHub) {
        config.store.sessionHub = {
            ...DEFAULT_HUB_CONFIG,
            profileKeepAlive: {},
            profileLog: {},
            starredProfiles: [],
            starredGroups: [],
            groupProfileOrder: {},
        }
    }
    const raw = config.store.sessionHub
    if (raw.language !== 'zh' && raw.language !== 'en') raw.language = DEFAULT_HUB_CONFIG.language
    if (typeof raw.sidebarPinned !== 'boolean') raw.sidebarPinned = DEFAULT_HUB_CONFIG.sidebarPinned
    if (typeof raw.sidebarWidth !== 'number' || raw.sidebarWidth < 180) raw.sidebarWidth = DEFAULT_HUB_CONFIG.sidebarWidth

    if (typeof raw.protocolKeepAliveEnabled !== 'boolean') {
        raw.protocolKeepAliveEnabled = DEFAULT_HUB_CONFIG.protocolKeepAliveEnabled
    }
    if (typeof raw.protocolKeepAliveInterval !== 'number' || raw.protocolKeepAliveInterval < 5) {
        raw.protocolKeepAliveInterval = DEFAULT_HUB_CONFIG.protocolKeepAliveInterval
    }

    if (typeof raw.defaultEnabled !== 'boolean') raw.defaultEnabled = DEFAULT_HUB_CONFIG.defaultEnabled
    if (typeof raw.idleSeconds !== 'number' || raw.idleSeconds < 5) raw.idleSeconds = DEFAULT_HUB_CONFIG.idleSeconds
    if (typeof raw.payload !== 'string') raw.payload = DEFAULT_HUB_CONFIG.payload
    if (typeof raw.resetOnOutput !== 'boolean') raw.resetOnOutput = DEFAULT_HUB_CONFIG.resetOnOutput
    if (!raw.profileKeepAlive || typeof raw.profileKeepAlive !== 'object') raw.profileKeepAlive = {}

    if (typeof raw.logDefaultEnabled !== 'boolean') raw.logDefaultEnabled = DEFAULT_HUB_CONFIG.logDefaultEnabled
    if (typeof raw.logDirectory !== 'string' || !raw.logDirectory.trim()) raw.logDirectory = getDefaultLogDir()
    if (typeof raw.logFilenameTemplate !== 'string' || !raw.logFilenameTemplate.trim()) {
        raw.logFilenameTemplate = DEFAULT_HUB_CONFIG.logFilenameTemplate
    }
    if (raw.logMode !== 'clean' && raw.logMode !== 'raw') raw.logMode = DEFAULT_HUB_CONFIG.logMode
    if (typeof raw.logTimestamp !== 'boolean') raw.logTimestamp = DEFAULT_HUB_CONFIG.logTimestamp
    if (!raw.profileLog || typeof raw.profileLog !== 'object') raw.profileLog = {}
    if (!Array.isArray(raw.starredProfiles)) raw.starredProfiles = []
    if (!Array.isArray(raw.starredGroups)) raw.starredGroups = []
    if (!raw.groupProfileOrder || typeof raw.groupProfileOrder !== 'object') raw.groupProfileOrder = {}

    return raw as SessionHubConfig
}

export function generateId(prefix: string): string {
    return `${prefix}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function splitGroupPath(raw: string): string[] {
    return (raw || '')
        .replace(/\\/g, '/')
        .split('/')
        .map(part => part.trim())
        .filter(Boolean)
}

export function normalizeGroupPath(raw: string): string {
    return splitGroupPath(raw).join(' / ')
}

export function decodePayload(raw: string): string {
    return (raw || '')
        .replace(/\\r/g, '\r')
        .replace(/\\n/g, '\n')
        .replace(/\\b/g, '\b')
        .replace(/\\t/g, '\t')
}
