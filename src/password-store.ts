import * as crypto from 'crypto'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { Injectable, Optional } from '@angular/core'
import { PlatformService, VaultService } from 'tabby-core'
import { PasswordStorageService } from 'tabby-ssh'

interface StoredSecretRecord {
    alg: 'safeStorage' | 'aes-256-gcm'
    data: string
    iv?: string
    tag?: string
    updatedAt: number
}

interface CredentialStoreFile {
    version: 1
    entries: Record<string, StoredSecretRecord>
}

const BRIDGE_INSTALLED_FLAG = '__sessionHubPasswordBridgeInstalled'

export function normalizeSshProfile(profile: any): any {
    const opt = profile?.options || {}
    return {
        ...profile,
        options: {
            ...opt,
            host: String(opt.host || '').trim(),
            port: Number(opt.port) || 22,
            user: String(opt.user || '').trim() || 'root',
        },
    }
}

export function getEndpointStorageKey(profile: any): string | null {
    const norm = normalizeSshProfile(profile)
    const host = (norm.options.host || '').toLowerCase()
    if (!host) return null
    const port = norm.options.port || 22
    const user = norm.options.user || 'root'
    return `ep:${user}@${host}:${port}`
}

export function getProfileIdStorageKey(profile: any): string | null {
    const id = typeof profile?.id === 'string' ? profile.id.trim() : ''
    return id ? `id:${id}` : null
}

@Injectable({ providedIn: 'root' })
export class SessionPasswordStore {
    private memoryCache = new Map<string, string>()
    private origSave?: (profile: any, password: string) => Promise<void>
    private origLoad?: (profile: any) => Promise<string | null>
    private origDelete?: (profile: any) => Promise<void>

    constructor(
        @Optional() private passwordStorage?: PasswordStorageService,
        @Optional() private vault?: VaultService,
        @Optional() private platform?: PlatformService,
    ) {}

    isNativeAvailable(): boolean {
        return Boolean(this.passwordStorage)
    }

    installBridge(): void {
        const svc: any = this.passwordStorage
        if (!svc || svc[BRIDGE_INSTALLED_FLAG]) return
        svc[BRIDGE_INSTALLED_FLAG] = true

        this.origSave = typeof svc.savePassword === 'function' ? svc.savePassword.bind(svc) : undefined
        this.origLoad = typeof svc.loadPassword === 'function' ? svc.loadPassword.bind(svc) : undefined
        this.origDelete = typeof svc.deletePassword === 'function' ? svc.deletePassword.bind(svc) : undefined

        svc.savePassword = async (profile: any, password: string): Promise<void> => {
            await this.savePassword(profile, password)
        }

        svc.loadPassword = async (profile: any): Promise<string | null> => {
            return this.loadPassword(profile)
        }

        svc.deletePassword = async (profile: any): Promise<void> => {
            await this.deletePassword(profile, true)
        }
    }

    async savePassword(profile: any, password: string): Promise<'native' | 'fallback'> {
        if (!password) {
            await this.deletePassword(profile, true)
            return 'native'
        }

        const norm = normalizeSshProfile(profile)
        let nativePersisted = false

        if (this.origSave || this.passwordStorage?.savePassword) {
            const saveFn = this.origSave || this.passwordStorage!.savePassword.bind(this.passwordStorage)
            const loadFn = this.origLoad || this.passwordStorage!.loadPassword.bind(this.passwordStorage)
            try {
                await saveFn(norm, password)
                if (this.isVaultEnabled()) {
                    nativePersisted = true
                } else {
                    const verified = await loadFn(norm)
                    if (verified === password) {
                        nativePersisted = true
                    }
                }
            } catch (err: any) {
                console.warn('[Session Hub] Native password storage unavailable, using encrypted local fallback:', err?.message || err)
            }
        }

        if (nativePersisted) {
            this.deleteFallback(norm, true)
            return 'native'
        }

        this.saveFallback(norm, password)
        return 'fallback'
    }

    async loadPassword(profile: any): Promise<string | null> {
        const norm = normalizeSshProfile(profile)

        if (this.origLoad || this.passwordStorage?.loadPassword) {
            const loadFn = this.origLoad || this.passwordStorage!.loadPassword.bind(this.passwordStorage)
            try {
                const nativePwd = await loadFn(norm)
                if (nativePwd) return nativePwd
                if (profile && (profile?.options?.port !== norm.options.port || profile?.options?.user !== norm.options.user)) {
                    const legacyNativePwd = await loadFn(profile)
                    if (legacyNativePwd) return legacyNativePwd
                }
            } catch {}
        }

        const fallbackPwd = this.loadFallback(norm)
        if (fallbackPwd) return fallbackPwd

        if (typeof profile?.options?.password === 'string' && profile.options.password.length > 0) {
            return profile.options.password
        }

        return null
    }

    async loadPasswordStrict(profile: any): Promise<{ password: string | null; failed: boolean }> {
        const norm = normalizeSshProfile(profile)
        let nativeFailed = false

        if (this.origLoad || this.passwordStorage?.loadPassword) {
            const loadFn = this.origLoad || this.passwordStorage!.loadPassword.bind(this.passwordStorage)
            try {
                const nativePwd = await loadFn(norm)
                if (nativePwd) return { password: nativePwd, failed: false }
                if (profile && (profile?.options?.port !== norm.options.port || profile?.options?.user !== norm.options.user)) {
                    const legacyNativePwd = await loadFn(profile)
                    if (legacyNativePwd) return { password: legacyNativePwd, failed: false }
                }
            } catch {
                nativeFailed = true
            }
        }

        const fallbackPwd = this.loadFallback(norm)
        if (fallbackPwd) return { password: fallbackPwd, failed: false }

        if (typeof profile?.options?.password === 'string' && profile.options.password.length > 0) {
            return { password: profile.options.password, failed: false }
        }

        return { password: null, failed: nativeFailed }
    }

    async deletePassword(profile: any, deleteEndpointKey = true): Promise<void> {
        const norm = normalizeSshProfile(profile)

        if (this.origDelete || this.passwordStorage?.deletePassword) {
            const deleteFn = this.origDelete || this.passwordStorage!.deletePassword.bind(this.passwordStorage)
            try {
                await deleteFn(norm)
            } catch {}
        }

        this.deleteFallback(norm, deleteEndpointKey)
    }

    loadFallback(profile: any): string | null {
        const idKey = getProfileIdStorageKey(profile)
        const epKey = getEndpointStorageKey(profile)

        if (idKey && this.memoryCache.has(idKey)) {
            return this.memoryCache.get(idKey) || null
        }
        if (epKey && this.memoryCache.has(epKey)) {
            return this.memoryCache.get(epKey) || null
        }

        const store = this.readStoreFile()
        for (const key of [idKey, epKey]) {
            if (!key) continue
            const rec = store.entries[key]
            if (!rec) continue
            const decrypted = this.decryptRecord(rec)
            if (decrypted) {
                this.memoryCache.set(key, decrypted)
                return decrypted
            }
        }

        return null
    }

    private saveFallback(profile: any, password: string): void {
        const idKey = getProfileIdStorageKey(profile)
        const epKey = getEndpointStorageKey(profile)
        const keys = [idKey, epKey].filter((k): k is string => Boolean(k))
        if (!keys.length) return

        for (const k of keys) {
            this.memoryCache.set(k, password)
        }

        try {
            const store = this.readStoreFile()
            for (const k of keys) {
                store.entries[k] = this.encryptValue(password)
            }
            this.writeStoreFile(store)
        } catch (err: any) {
            console.warn('[Session Hub] Encrypted fallback store write failed:', err?.message || err)
        }
    }

    private deleteFallback(profile: any, deleteEndpointKey: boolean): void {
        const idKey = getProfileIdStorageKey(profile)
        const epKey = deleteEndpointKey ? getEndpointStorageKey(profile) : null
        const keys = [idKey, epKey].filter((k): k is string => Boolean(k))
        if (!keys.length) return

        for (const k of keys) {
            this.memoryCache.delete(k)
        }

        try {
            const store = this.readStoreFile()
            let dirty = false
            for (const k of keys) {
                if (k in store.entries) {
                    delete store.entries[k]
                    dirty = true
                }
            }
            if (dirty) {
                this.writeStoreFile(store)
            }
        } catch {}
    }

    private isVaultEnabled(): boolean {
        try {
            return Boolean(this.vault?.isEnabled?.())
        } catch {
            return false
        }
    }

    private getStorageDir(): string {
        try {
            const cfgPath = this.platform?.getConfigPath?.()
            if (cfgPath) return path.dirname(cfgPath)
        } catch {}

        if (process.platform === 'win32') {
            const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
            return path.join(appData, 'tabby')
        }
        if (process.platform === 'darwin') {
            return path.join(os.homedir(), 'Library', 'Application Support', 'tabby')
        }
        return path.join(os.homedir(), '.config', 'tabby')
    }

    private getStoreFilePath(): string {
        return path.join(this.getStorageDir(), '.session-hub-credentials.json')
    }

    private getKeyFilePath(): string {
        return path.join(this.getStorageDir(), '.session-hub-credentials.key')
    }

    private getSafeStorage(): any | null {
        try {
            const req = (window as any)?.require
            if (!req) return null
            try {
                const remote = req('@electron/remote')
                if (remote?.safeStorage?.isEncryptionAvailable?.()) {
                    return remote.safeStorage
                }
            } catch {}
            try {
                const electron = req('electron')
                if (electron?.safeStorage?.isEncryptionAvailable?.()) {
                    return electron.safeStorage
                }
            } catch {}
        } catch {}
        return null
    }

    private getOrCreateLocalKey(): Buffer {
        const keyPath = this.getKeyFilePath()
        try {
            if (fs.existsSync(keyPath)) {
                const raw = fs.readFileSync(keyPath, 'utf8').trim()
                const buf = Buffer.from(raw, 'hex')
                if (buf.length === 32) return buf
            }
        } catch {}

        const dir = path.dirname(keyPath)
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
        const key = crypto.randomBytes(32)
        fs.writeFileSync(keyPath, key.toString('hex'), { encoding: 'utf8', mode: 0o600 })
        return key
    }

    private encryptValue(plain: string): StoredSecretRecord {
        const safeStorage = this.getSafeStorage()
        if (safeStorage) {
            try {
                const encrypted = safeStorage.encryptString(plain)
                return {
                    alg: 'safeStorage',
                    data: Buffer.from(encrypted).toString('base64'),
                    updatedAt: Date.now(),
                }
            } catch {}
        }

        const key = this.getOrCreateLocalKey()
        const iv = crypto.randomBytes(12)
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
        const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
        const tag = cipher.getAuthTag()
        return {
            alg: 'aes-256-gcm',
            iv: iv.toString('base64'),
            tag: tag.toString('base64'),
            data: encrypted.toString('base64'),
            updatedAt: Date.now(),
        }
    }

    private decryptRecord(rec: StoredSecretRecord): string | null {
        try {
            if (rec.alg === 'safeStorage') {
                const safeStorage = this.getSafeStorage()
                if (!safeStorage) return null
                return safeStorage.decryptString(Buffer.from(rec.data, 'base64'))
            }
            if (rec.alg === 'aes-256-gcm' && rec.iv && rec.tag) {
                const keyPath = this.getKeyFilePath()
                if (!fs.existsSync(keyPath)) return null
                const key = Buffer.from(fs.readFileSync(keyPath, 'utf8').trim(), 'hex')
                if (key.length !== 32) return null
                const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(rec.iv, 'base64'))
                decipher.setAuthTag(Buffer.from(rec.tag, 'base64'))
                const decrypted = Buffer.concat([
                    decipher.update(Buffer.from(rec.data, 'base64')),
                    decipher.final(),
                ])
                return decrypted.toString('utf8')
            }
        } catch {}
        return null
    }

    private readStoreFile(): CredentialStoreFile {
        const filePath = this.getStoreFilePath()
        try {
            if (fs.existsSync(filePath)) {
                const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
                if (parsed && typeof parsed === 'object' && parsed.entries && typeof parsed.entries === 'object') {
                    return { version: 1, entries: parsed.entries }
                }
            }
        } catch {}
        return { version: 1, entries: {} }
    }

    private writeStoreFile(store: CredentialStoreFile): void {
        const filePath = this.getStoreFilePath()
        fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 })
        fs.writeFileSync(filePath, JSON.stringify(store), { encoding: 'utf8', mode: 0o600 })
    }
}
