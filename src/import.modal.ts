import * as fs from 'fs'
import * as path from 'path'
import { ChangeDetectorRef, Component, OnInit } from '@angular/core'
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap'
import { ConfigService } from 'tabby-core'
import { tr } from './i18n'
import { ImportSourceType, parseImportedEntries, parseImportedFiles, RawImportEntry } from './importers'
import { generateId, getSessionHubConfig, HubLanguage, ImportedSession, normalizeGroupPath } from './types'

const SUPPORTED_EXTS = new Set(['.xts', '.xsh', '.mxtsessions', '.ini', '.xml'])

@Component({
    selector: 'tsh-import-modal',
    styles: [`
        .tsh-seg {
            display: inline-flex;
            padding: 3px;
            border-radius: 8px;
            background: rgba(128,128,128,0.14);
            gap: 3px;
        }
        .tsh-seg button {
            border: none;
            background: transparent;
            color: inherit;
            padding: 6px 12px;
            border-radius: 6px;
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
            opacity: 0.78;
        }
        .tsh-seg button.active {
            background: var(--bs-primary, #3b82f6);
            color: #fff;
            opacity: 1;
        }
        .tsh-drop-box {
            border: 1px dashed var(--bs-border-color, rgba(128,128,128,0.35));
            border-radius: 10px;
            padding: 16px;
            background: rgba(128,128,128,0.05);
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            align-items: center;
            justify-content: space-between;
        }
        .tsh-preview-list {
            max-height: 280px;
            overflow-y: auto;
            border: 1px solid var(--bs-border-color, rgba(128,128,128,0.18));
            border-radius: 8px;
        }
        .tsh-preview-row {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 8px 12px;
            border-bottom: 1px solid var(--bs-border-color, rgba(128,128,128,0.1));
            font-size: 12px;
        }
        .tsh-preview-row:last-child {
            border-bottom: none;
        }
    `],
    template: `
        <div class="modal-header py-2 px-3">
            <h5 class="modal-title m-0" style="font-size:15px;">Session Hub · {{ t('importTitle') }}</h5>
            <button type="button" class="btn-close" aria-label="Close" (click)="activeModal.dismiss()"></button>
        </div>

        <div class="modal-body">
            <div class="mb-3">
                <div class="small text-muted mb-2">{{ t('selectSource') }}</div>
                <div class="tsh-seg">
                    <button type="button" [class.active]="source === 'auto'" (click)="source = 'auto'">{{ t('autoDetect') }}</button>
                    <button type="button" [class.active]="source === 'xshell'" (click)="source = 'xshell'">Xshell (.xts / .xsh)</button>
                    <button type="button" [class.active]="source === 'mobaxterm'" (click)="source = 'mobaxterm'">MobaXterm (.mxtsessions)</button>
                    <button type="button" [class.active]="source === 'securecrt'" (click)="source = 'securecrt'">SecureCRT (.ini / .xml)</button>
                </div>
            </div>

            <div class="tsh-drop-box mb-3">
                <div class="small text-muted">
                    <div><strong>{{ t('folderImportTitle') }}</strong>: {{ t('folderImportDesc') }}</div>
                    <div><strong>{{ t('fileImportTitle') }}</strong>: {{ t('fileImportDesc') }}</div>
                </div>
                <div class="d-flex gap-2">
                    <button type="button" class="btn btn-outline-primary btn-sm" (click)="pickFolder(folderInput)">
                        {{ t('pickFolder') }}
                    </button>
                    <input #folderInput type="file" hidden webkitdirectory multiple (change)="onFilesSelected($event, true)" />
                    <label class="btn btn-primary btn-sm mb-0">
                        {{ t('pickFiles') }}
                        <input type="file" hidden multiple accept=".xts,.xsh,.mxtsessions,.ini,.xml" (change)="onFilesSelected($event, false)" />
                    </label>
                </div>
            </div>

            <div class="small text-muted mb-2" *ngIf="statusMsg">{{ statusMsg }}</div>

            <div *ngIf="parsed.length">
                <div class="d-flex justify-content-between align-items-center mb-2 small">
                    <div>
                        <strong>{{ parsed.length }}</strong> SSH · <strong>{{ selectedCount }}</strong> selected
                    </div>
                    <div class="d-flex gap-3 align-items-center">
                        <label class="d-flex align-items-center gap-1 mb-0">
                            <input type="checkbox" [(ngModel)]="skipDuplicates" (ngModelChange)="applyDuplicateSelection()" />
                            {{ t('skipDuplicates') }}
                        </label>
                        <button type="button" class="btn btn-link btn-sm p-0" (click)="toggleAll(true)">{{ t('selectAll') }}</button>
                        <button type="button" class="btn btn-link btn-sm p-0" (click)="toggleAll(false)">{{ t('selectNone') }}</button>
                    </div>
                </div>

                <div class="tsh-preview-list">
                    <div class="tsh-preview-row" *ngFor="let item of parsed">
                        <input type="checkbox" [(ngModel)]="item.selected" />
                        <div class="flex-grow-1 text-truncate">
                            <div class="fw-semibold text-truncate">
                                {{ item.name }}
                                <span class="badge bg-secondary ms-1" *ngIf="item.groupName">{{ item.groupName }}</span>
                                <span
                                    class="badge bg-info text-dark ms-1"
                                    *ngIf="item.socksProxyHost"
                                    [title]="item.socksProxyHost + (item.socksProxyPort ? ':' + item.socksProxyPort : '')"
                                >SOCKS{{ item.socksProxyPort ? ' :' + item.socksProxyPort : '' }}</span>
                                <span
                                    class="badge bg-secondary ms-1"
                                    *ngIf="item.jumpHostName"
                                    [title]="item.jumpHostName"
                                >JUMP</span>
                                <span class="badge bg-info ms-1" *ngIf="item.forwardedPorts.length">PF {{ item.forwardedPorts.length }}</span>
                                <span class="badge bg-primary ms-1" *ngIf="item.scripts.length">SCR {{ item.scripts.length }}</span>
                                <span class="badge bg-warning text-dark ms-1" *ngIf="item.isDuplicate">{{ t('duplicateBadge') }}</span>
                            </div>
                            <div class="text-muted font-monospace" style="font-size:11px;">
                                {{ item.user || '(default)' }}@{{ item.host }}:{{ item.port }}
                            </div>
                        </div>
                        <span class="badge bg-dark text-uppercase">{{ item.source }}</span>
                    </div>
                </div>

                <div class="text-muted mt-2" style="font-size:11px;">
                    {{ t('pwdImportNote') }}
                </div>
            </div>
        </div>

        <div class="modal-footer py-2 px-3">
            <button type="button" class="btn btn-link text-muted" (click)="activeModal.dismiss()">{{ t('cancel') }}</button>
            <button type="button" class="btn btn-primary" [disabled]="selectedCount === 0" (click)="confirmImport()">
                {{ t('importSelectedBtn') }} ({{ selectedCount }})
            </button>
        </div>
    `,
})
export class SessionImportModalComponent implements OnInit {
    lang: HubLanguage = 'zh'
    source: ImportSourceType = 'auto'
    parsed: ImportedSession[] = []
    skipDuplicates = true
    statusMsg = ''

    constructor(
        public activeModal: NgbActiveModal,
        private config: ConfigService,
        private cdr: ChangeDetectorRef,
    ) {}

    t(key: string): string {
        return tr(this.lang, key)
    }

    ngOnInit(): void {
        this.lang = getSessionHubConfig(this.config).language
    }

    get selectedCount(): number {
        return this.parsed.filter(x => x.selected).length
    }

    private finalizeParsed(items: ImportedSession[]): void {
        const existingProfiles = (this.config.store.profiles || []).filter((p: any) => p.type === 'ssh')
        for (const item of items) {
            item.isDuplicate = existingProfiles.some((p: any) =>
                p.name === item.name
                && p.options?.host === item.host
                && (p.options?.port || 22) === item.port,
            )
            if (this.skipDuplicates && item.isDuplicate) item.selected = false
        }

        this.parsed = items
        this.statusMsg = items.length ? '' : this.t('noSessionsFound')
        this.cdr.detectChanges()
    }

    private collectProxyDirEntries(proxyDir: string, seenFullPaths: Set<string>): RawImportEntry[] {
        const entries: RawImportEntry[] = []
        const walk = (currentDir: string) => {
            let dirItems: fs.Dirent[]
            try {
                dirItems = fs.readdirSync(currentDir, { withFileTypes: true })
            } catch {
                return
            }

            for (const dirent of dirItems) {
                const fullPath = path.join(currentDir, dirent.name)
                if (dirent.isDirectory()) {
                    walk(fullPath)
                } else if (dirent.isFile() && path.extname(dirent.name).toLowerCase() === '.ini') {
                    const resolved = path.resolve(fullPath)
                    if (seenFullPaths.has(resolved)) continue
                    seenFullPaths.add(resolved)
                    try {
                        const buf = fs.readFileSync(fullPath)
                        const relInside = path.relative(proxyDir, fullPath).replace(/\\/g, '/')
                        entries.push({
                            name: dirent.name,
                            relPath: `Common/Proxy/${relInside}`,
                            bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
                        })
                    } catch {}
                }
            }
        }
        walk(proxyDir)
        return entries
    }

    private discoverNearbyProxyEntries(startDirs: string[], seenFullPaths: Set<string>): RawImportEntry[] {
        const extra: RawImportEntry[] = []
        const checkedDirs = new Set<string>()

        for (const startDir of startDirs) {
            let current = (startDir || '').trim()
            for (let level = 0; level < 6 && current; level++) {
                const candidates = [
                    path.join(current, 'com', 'Common', 'Proxy'),
                    path.join(current, 'Common', 'Proxy'),
                    path.join(current, 'Proxy'),
                ]
                for (const candidate of candidates) {
                    const resolved = path.resolve(candidate)
                    if (checkedDirs.has(resolved)) continue
                    checkedDirs.add(resolved)
                    try {
                        if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
                            extra.push(...this.collectProxyDirEntries(resolved, seenFullPaths))
                        }
                    } catch {}
                }
                const parent = path.dirname(current)
                if (!parent || parent === current) break
                current = parent
            }
        }

        return extra
    }

    private collectEntriesFromDir(rootDir: string): RawImportEntry[] {
        const entries: RawImportEntry[] = []
        const seenFullPaths = new Set<string>()
        const rootName = path.basename(rootDir)

        const walk = (currentDir: string) => {
            let dirItems: fs.Dirent[]
            try {
                dirItems = fs.readdirSync(currentDir, { withFileTypes: true })
            } catch {
                return
            }

            for (const dirent of dirItems) {
                const fullPath = path.join(currentDir, dirent.name)
                if (dirent.isDirectory()) {
                    walk(fullPath)
                } else if (dirent.isFile()) {
                    const ext = path.extname(dirent.name).toLowerCase()
                    if (!SUPPORTED_EXTS.has(ext)) continue
                    const resolved = path.resolve(fullPath)
                    if (seenFullPaths.has(resolved)) continue
                    seenFullPaths.add(resolved)
                    try {
                        const buf = fs.readFileSync(fullPath)
                        const relInside = path.relative(rootDir, fullPath).replace(/\\/g, '/')
                        const relPath = rootName ? `${rootName}/${relInside}` : relInside
                        entries.push({
                            name: dirent.name,
                            relPath,
                            bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
                        })
                    } catch {}
                }
            }
        }

        walk(rootDir)

        // Auto-discover sibling/ancestor Xshell Common/Proxy/*.ini even if user picked only Sessions/ or a subfolder
        const hasXshell = entries.some(e => {
            const lower = e.name.toLowerCase()
            return lower.endsWith('.xsh') || lower.endsWith('.xts')
        })
        if (hasXshell) {
            entries.push(...this.discoverNearbyProxyEntries([rootDir], seenFullPaths))
        }

        return entries
    }

    async pickFolder(folderInput: HTMLInputElement): Promise<void> {
        try {
            const req = (window as any).require
            const remote = req ? req('@electron/remote') : null
            if (remote?.dialog?.showOpenDialog) {
                const res = await remote.dialog.showOpenDialog({
                    properties: ['openDirectory'],
                })
                if (res.canceled || !res.filePaths?.[0]) return
                this.statusMsg = this.t('parsingFiles')
                this.cdr.detectChanges()
                const entries = this.collectEntriesFromDir(res.filePaths[0])
                const items = parseImportedEntries(entries, this.source)
                this.finalizeParsed(items)
                return
            }
        } catch {}

        folderInput.click()
    }

    async onFilesSelected(event: Event, fromDirectory = false): Promise<void> {
        const input = event.target as HTMLInputElement
        const files = Array.from(input.files || [])
        if (!files.length) return

        this.statusMsg = this.t('parsingFiles')

        // When running inside Electron, auto-discover nearby Xshell Common/Proxy/*.ini via file.path
        let extraProxyEntries: RawImportEntry[] = []
        try {
            const seenFullPaths = new Set<string>()
            const startDirs = new Set<string>()
            let hasXshell = false
            for (const f of files) {
                const lower = f.name.toLowerCase()
                if (lower.endsWith('.xsh') || lower.endsWith('.xts')) hasXshell = true
                const rawPath = (f as any).path
                if (typeof rawPath === 'string' && rawPath) {
                    const resolved = path.resolve(rawPath)
                    seenFullPaths.add(resolved)
                    startDirs.add(path.dirname(resolved))
                }
            }
            if (hasXshell && startDirs.size > 0) {
                extraProxyEntries = this.discoverNearbyProxyEntries(Array.from(startDirs), seenFullPaths)
            }
        } catch {}

        const items = await parseImportedFiles(files, this.source, fromDirectory, extraProxyEntries)
        this.finalizeParsed(items)
        input.value = ''
    }

    applyDuplicateSelection(): void {
        for (const item of this.parsed) {
            if (item.isDuplicate) item.selected = !this.skipDuplicates
        }
    }

    toggleAll(state: boolean): void {
        for (const item of this.parsed) item.selected = state
    }

    private ensureGroupId(name: string): string | undefined {
        const clean = normalizeGroupPath(name)
        if (!clean) return undefined
        if (!Array.isArray(this.config.store.groups)) this.config.store.groups = []
        const existing = this.config.store.groups.find((g: any) => normalizeGroupPath(g.name || '') === clean)
        if (existing) return existing.id
        const created = { id: generateId('group'), name: clean }
        this.config.store.groups.push(created)
        return created.id
    }

    async confirmImport(): Promise<void> {
        if (!Array.isArray(this.config.store.profiles)) this.config.store.profiles = []

        const toImport = this.parsed.filter(x => x.selected)
        const pendingJumpLinks: Array<{ profile: any; jumpHostName: string }> = []

        for (const item of toImport) {
            const groupId = this.ensureGroupId(item.groupName)
            const options: any = {
                host: item.host,
                port: item.port || 22,
                user: item.user || 'root',
                auth: item.privateKey ? 'publicKey' : null,
                privateKeys: item.privateKey ? [item.privateKey] : [],
                forwardedPorts: item.forwardedPorts || [],
                scripts: item.scripts || [],
            }
            if (item.socksProxyHost) {
                options.socksProxyHost = item.socksProxyHost
                if (item.socksProxyPort && item.socksProxyPort >= 1 && item.socksProxyPort <= 65535) {
                    options.socksProxyPort = item.socksProxyPort
                }
            }

            const profile: any = {
                id: generateId('ssh:hub'),
                type: 'ssh',
                name: item.name,
                options,
            }
            if (groupId) profile.group = groupId
            this.config.store.profiles.push(profile)

            if (item.jumpHostName) {
                pendingJumpLinks.push({ profile, jumpHostName: item.jumpHostName })
            }
        }

        if (pendingJumpLinks.length > 0) {
            const allSsh = (this.config.store.profiles || []).filter((p: any) => p.type === 'ssh')
            const groupNameById = new Map<string, string>()
            for (const g of this.config.store.groups || []) {
                if (g?.id) groupNameById.set(g.id, normalizeGroupPath(g.name || ''))
            }

            for (const { profile, jumpHostName } of pendingJumpLinks) {
                const targetFull = normalizeGroupPath(jumpHostName).toLowerCase()
                const targetBase = (jumpHostName.replace(/\\/g, '/').split('/').pop() || '').trim().toLowerCase()

                const match = allSsh.find((p: any) => {
                    if (p === profile || !p?.id) return false
                    const gName = p.group ? (groupNameById.get(p.group) || '') : ''
                    const full = normalizeGroupPath(gName ? `${gName}/${p.name || ''}` : (p.name || '')).toLowerCase()
                    return full === targetFull
                }) || allSsh.find((p: any) =>
                    p !== profile && p?.id && (p.name || '').trim().toLowerCase() === targetBase,
                )

                if (match?.id) {
                    profile.options.jumpHost = match.id
                }
            }
        }

        await this.config.save()
        this.activeModal.close(toImport.length)
    }
}
