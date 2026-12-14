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

    private collectEntriesFromDir(rootDir: string): RawImportEntry[] {
        const entries: RawImportEntry[] = []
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
        const items = await parseImportedFiles(files, this.source, fromDirectory)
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
        for (const item of toImport) {
            const groupId = this.ensureGroupId(item.groupName)
            const profile: any = {
                id: generateId('ssh:hub'),
                type: 'ssh',
                name: item.name,
                options: {
                    host: item.host,
                    port: item.port || 22,
                    user: item.user || 'root',
                    auth: item.privateKey ? 'publicKey' : null,
                    privateKeys: item.privateKey ? [item.privateKey] : [],
                    forwardedPorts: item.forwardedPorts || [],
                    scripts: item.scripts || [],
                },
            }
            if (groupId) profile.group = groupId
            this.config.store.profiles.push(profile)
        }

        await this.config.save()
        this.activeModal.close(toImport.length)
    }
}
