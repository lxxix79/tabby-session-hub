import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit } from '@angular/core'
import { NgbModal } from '@ng-bootstrap/ng-bootstrap'
import { Subscription } from 'rxjs'
import { ConfigService, ProfilesService } from 'tabby-core'
import { tr } from './i18n'
import { SessionImportModalComponent } from './import.modal'
import { getEndpointStorageKey, SessionPasswordStore } from './password-store'
import { SessionEditorModalComponent } from './session-editor.modal'
import { generateId, getSessionHubConfig, HubLanguage } from './types'

interface GroupBucket {
    id: string
    name: string
    collapsed: boolean
    profiles: any[]
}

@Component({
    selector: 'tsh-sidebar',
    styles: [`
        .tsh-edge-trigger {
            position: fixed;
            left: 0;
            top: 0;
            bottom: 0;
            width: 6px;
            z-index: 1029;
            background: transparent;
            transition: background 0.15s ease;
        }
        .tsh-edge-trigger:hover {
            background: var(--bs-primary, #3b82f6);
            opacity: 0.45;
        }
        .tsh-panel {
            position: fixed;
            left: 0;
            top: 0;
            bottom: 0;
            z-index: 1030;
            display: flex;
            flex-direction: column;
            background: var(--theme-bg-more, var(--bs-body-bg, #1b1e24));
            color: var(--theme-fg, var(--bs-body-color, #e6edf3));
            border-right: 1px solid var(--bs-border-color, rgba(128,128,128,0.22));
            transition: transform 0.16s ease, box-shadow 0.16s ease;
        }
        .tsh-panel.overlay {
            box-shadow: 6px 0 24px rgba(0, 0, 0, 0.35);
            backdrop-filter: blur(12px);
        }
        .tsh-panel.hidden {
            transform: translateX(-102%);
            pointer-events: none;
        }
        .tsh-header {
            padding: 10px 10px 8px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            border-bottom: 1px solid var(--bs-border-color, rgba(128,128,128,0.16));
            user-select: none;
        }
        .tsh-title {
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.6px;
            text-transform: uppercase;
            opacity: 0.85;
        }
        .tsh-icon-btn {
            border: none;
            background: transparent;
            color: inherit;
            width: 24px;
            height: 24px;
            border-radius: 6px;
            font-size: 12.5px;
            cursor: pointer;
            opacity: 0.78;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            user-select: none;
        }
        .tsh-icon-btn:hover {
            background: rgba(128,128,128,0.16);
            opacity: 1;
        }
        .tsh-icon-btn.active {
            background: var(--bs-primary, #3b82f6);
            color: #fff;
            opacity: 1;
        }
        .tsh-lang-btn {
            width: auto;
            padding: 0 6px;
            font-size: 10.5px;
            font-weight: 700;
            border: 1px solid var(--bs-border-color, rgba(128,128,128,0.26));
        }
        .tsh-search-wrap {
            padding: 8px 10px;
        }
        .tsh-search {
            width: 100%;
            font-size: 12px;
            padding: 5px 9px;
            border-radius: 7px;
            border: 1px solid var(--bs-border-color, rgba(128,128,128,0.22));
            background: rgba(128,128,128,0.08);
            color: inherit;
            outline: none;
        }
        .tsh-search:focus {
            border-color: var(--bs-primary, #3b82f6);
        }
        .tsh-tree {
            flex: 1;
            overflow-y: auto;
            padding: 0 6px 10px;
        }
        .tsh-group-hdr {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 6px 6px 4px;
            font-size: 11px;
            font-weight: 600;
            opacity: 0.68;
            cursor: pointer;
            border-radius: 6px;
            user-select: none;
        }
        .tsh-group-hdr:hover {
            background: rgba(128,128,128,0.1);
            opacity: 1;
        }
        .tsh-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 6px 8px;
            margin: 2px 0;
            border-radius: 7px;
            cursor: pointer;
            gap: 6px;
        }
        .tsh-item:hover {
            background: rgba(128,128,128,0.14);
        }
        .tsh-item-main {
            min-width: 0;
            flex: 1;
        }
        .tsh-item-name {
            font-size: 12.5px;
            font-weight: 500;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            user-select: none;
        }
        .tsh-item-sub {
            font-size: 10.5px;
            opacity: 0.65;
            font-family: monospace;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            user-select: text;
            cursor: text;
        }
        .tsh-badges {
            display: flex;
            gap: 3px;
            flex-shrink: 0;
            user-select: none;
        }
        .tsh-badge {
            font-size: 9.5px;
            padding: 1px 5px;
            border-radius: 9px;
            background: rgba(59,130,246,0.18);
            color: var(--bs-primary, #60a5fa);
            font-weight: 600;
        }
        .tsh-badge.pf {
            background: rgba(16,185,129,0.18);
            color: #34d399;
        }
        .tsh-badge.log {
            background: rgba(245,158,11,0.18);
            color: #fbbf24;
        }
        .tsh-badge.log-off {
            background: rgba(128,128,128,0.18);
            color: inherit;
            opacity: 0.65;
        }
        .tsh-actions {
            display: none;
            gap: 2px;
            flex-shrink: 0;
            user-select: none;
        }
        .tsh-item:hover .tsh-badges {
            display: none;
        }
        .tsh-item:hover .tsh-actions {
            display: flex;
        }
        .tsh-footer {
            padding: 7px 10px;
            border-top: 1px solid var(--bs-border-color, rgba(128,128,128,0.16));
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 11px;
            opacity: 0.78;
            user-select: none;
        }
        .tsh-resizer {
            position: absolute;
            top: 0;
            right: -3px;
            bottom: 0;
            width: 6px;
            cursor: col-resize;
            user-select: none;
        }
    `],
    template: `
        <div
            class="tsh-edge-trigger"
            *ngIf="!pinned && !hoverOpen"
            (mouseenter)="onEdgeEnter()"
        ></div>

        <aside
            class="tsh-panel"
            [class.overlay]="!pinned"
            [class.hidden]="!pinned && !hoverOpen"
            [style.width.px]="width"
            (mouseenter)="onPanelEnter()"
            (mouseleave)="onPanelLeave()"
        >
            <div class="tsh-header">
                <span class="tsh-title">Session Hub</span>
                <div class="d-flex gap-1 align-items-center">
                    <button type="button" class="tsh-icon-btn" [title]="t('newSession')" (click)="openEditor(null)">＋</button>
                    <button type="button" class="tsh-icon-btn" [title]="t('importSessions')" (click)="openImport()">⤓</button>
                    <button
                        type="button"
                        class="tsh-icon-btn tsh-lang-btn"
                        [title]="t('langSwitchTitle')"
                        (click)="toggleLanguage()"
                    >{{ lang === 'zh' ? 'EN' : '中' }}</button>
                    <button
                        type="button"
                        class="tsh-icon-btn"
                        [class.active]="pinned"
                        [title]="pinned ? t('pinTitle') : t('unpinTitle')"
                        (click)="togglePin()"
                    >📌</button>
                </div>
            </div>

            <div class="tsh-search-wrap">
                <input
                    type="text"
                    class="tsh-search"
                    [placeholder]="t('searchPlaceholder')"
                    [(ngModel)]="searchText"
                    (ngModelChange)="rebuildTree()"
                />
            </div>

            <div class="tsh-tree">
                <div *ngIf="!buckets.length" class="text-center text-muted small py-4 px-2">
                    {{ t('emptyHint1') }}<br />
                    <strong>＋</strong> {{ t('emptyHint2') }} <strong>⤓</strong> {{ t('emptyHint3') }}
                </div>

                <div *ngFor="let bucket of buckets" class="mb-1">
                    <div class="tsh-group-hdr" (click)="toggleGroup(bucket)">
                        <span>{{ bucket.collapsed ? '▸' : '▾' }} {{ bucket.name }}</span>
                        <span>{{ bucket.profiles.length }}</span>
                    </div>

                    <div *ngIf="!bucket.collapsed">
                        <div
                            class="tsh-item"
                            *ngFor="let p of bucket.profiles"
                            (dblclick)="connect(p)"
                            [title]="(p.options?.user || 'root') + '@' + (p.options?.host || '') + ' (' + t('dblClickConnect') + ')'"
                        >
                            <div class="tsh-item-main">
                                <div class="tsh-item-name">{{ p.name }}</div>
                                <div
                                    class="tsh-item-sub"
                                    (dblclick)="$event.stopPropagation()"
                                >{{ p.options?.user || 'root' }}@{{ p.options?.host }}</div>
                            </div>

                            <div class="tsh-badges">
                                <span class="tsh-badge" *ngIf="getKeepAliveBadge(p.id) as ka">{{ ka }}</span>
                                <span class="tsh-badge log" *ngIf="getLogMode(p.id) === 'enabled'">LOG</span>
                                <span class="tsh-badge log-off" *ngIf="getLogMode(p.id) === 'disabled'">NO LOG</span>
                                <span class="tsh-badge pf" *ngIf="p.options?.forwardedPorts?.length">
                                    PF {{ p.options.forwardedPorts.length }}
                                </span>
                            </div>

                            <div class="tsh-actions">
                                <button type="button" class="tsh-icon-btn" [title]="t('edit')" (click)="$event.stopPropagation(); openEditor(p)">✎</button>
                                <button type="button" class="tsh-icon-btn" [title]="t('clone')" (click)="$event.stopPropagation(); cloneProfile(p)">⧉</button>
                                <button type="button" class="tsh-icon-btn" [title]="t('delete')" (click)="$event.stopPropagation(); deleteProfile(p)">✕</button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="tsh-footer">
                <span>{{ t('totalSshPrefix') }}{{ totalCount }}{{ t('totalSshSuffix') }}</span>
                <span style="cursor:pointer;" (click)="openImport()">{{ t('migrateImport') }}</span>
            </div>

            <div class="tsh-resizer" (mousedown)="startResize($event)"></div>
        </aside>
    `,
})
export class SessionHubSidebarComponent implements OnInit, OnDestroy {
    lang: HubLanguage = 'zh'
    pinned = true
    hoverOpen = false
    width = 250
    searchText = ''

    buckets: GroupBucket[] = []
    totalCount = 0

    private expandedMap = new Set<string>()
    private hideTimer: ReturnType<typeof setTimeout> | null = null
    private resizing = false
    private configSub: Subscription | null = null

    constructor(
        private config: ConfigService,
        private profilesService: ProfilesService,
        private ngbModal: NgbModal,
        private cdr: ChangeDetectorRef,
        private passwordStore: SessionPasswordStore,
    ) {}

    t(key: string): string {
        return tr(this.lang, key)
    }

    ngOnInit(): void {
        const hubCfg = getSessionHubConfig(this.config)
        this.lang = hubCfg.language
        this.pinned = hubCfg.sidebarPinned
        this.width = hubCfg.sidebarWidth
        this.rebuildTree()
        this.applyLayoutOffset()

        this.configSub = this.config.changed$.subscribe(() => {
            const updated = getSessionHubConfig(this.config)
            this.lang = updated.language
            this.pinned = updated.sidebarPinned
            this.width = updated.sidebarWidth
            this.rebuildTree()
            this.applyLayoutOffset()
            this.cdr.detectChanges()
        })
    }

    ngOnDestroy(): void {
        if (this.configSub) this.configSub.unsubscribe()
        if (this.hideTimer) clearTimeout(this.hideTimer)
        const appRoot = document.querySelector('app-root') as HTMLElement | null
        if (appRoot) appRoot.style.paddingLeft = ''
    }

    async toggleLanguage(): Promise<void> {
        this.lang = this.lang === 'zh' ? 'en' : 'zh'
        const hubCfg = getSessionHubConfig(this.config)
        hubCfg.language = this.lang
        this.rebuildTree()
        await this.config.save()
    }

    rebuildTree(): void {
        const allProfiles = (this.config.store.profiles || []).filter((p: any) => p.type === 'ssh')
        const groups = this.config.store.groups || []
        const groupMap = new Map<string, string>()
        for (const g of groups) {
            if (g?.id) groupMap.set(g.id, g.name || this.t('unnamedGroup'))
        }

        const q = this.searchText.trim().toLowerCase()
        const filtered = allProfiles.filter((p: any) => {
            if (!q) return true
            const gName = (p.group ? groupMap.get(p.group) : '') || ''
            return (p.name || '').toLowerCase().includes(q)
                || (p.options?.host || '').toLowerCase().includes(q)
                || (p.options?.user || '').toLowerCase().includes(q)
                || gName.toLowerCase().includes(q)
        })

        this.totalCount = allProfiles.length
        const bucketMap = new Map<string, GroupBucket>()

        for (const p of filtered) {
            const gId = p.group && groupMap.has(p.group) ? p.group : '__ungrouped__'
            const gName = gId === '__ungrouped__' ? this.t('ungrouped') : (groupMap.get(gId) || this.t('ungrouped'))
            if (!bucketMap.has(gId)) {
                bucketMap.set(gId, {
                    id: gId,
                    name: gName,
                    collapsed: q ? false : !this.expandedMap.has(gId),
                    profiles: [],
                })
            }
            bucketMap.get(gId)!.profiles.push(p)
        }

        this.buckets = Array.from(bucketMap.values()).sort((a, b) => {
            if (a.id === '__ungrouped__') return 1
            if (b.id === '__ungrouped__') return -1
            return a.name.localeCompare(b.name)
        })
    }

    getKeepAliveBadge(profileId: string): string {
        if (!profileId) return ''
        const hubCfg = getSessionHubConfig(this.config)
        const ov = hubCfg.profileKeepAlive[profileId]
        if (ov?.mode === 'enabled' && ov.payload) {
            return `KA ${ov.idleSeconds ?? hubCfg.idleSeconds}s`
        }
        return ''
    }

    getLogMode(profileId: string): string {
        if (!profileId) return ''
        const hubCfg = getSessionHubConfig(this.config)
        return hubCfg.profileLog[profileId]?.mode || ''
    }

    toggleGroup(bucket: GroupBucket): void {
        bucket.collapsed = !bucket.collapsed
        if (!bucket.collapsed) this.expandedMap.add(bucket.id)
        else this.expandedMap.delete(bucket.id)
    }

    async togglePin(): Promise<void> {
        this.pinned = !this.pinned
        if (!this.pinned) this.hoverOpen = false
        const hubCfg = getSessionHubConfig(this.config)
        hubCfg.sidebarPinned = this.pinned
        this.applyLayoutOffset()
        await this.config.save()
    }

    onEdgeEnter(): void {
        if (this.hideTimer) clearTimeout(this.hideTimer)
        this.hoverOpen = true
    }

    onPanelEnter(): void {
        if (this.hideTimer) clearTimeout(this.hideTimer)
    }

    onPanelLeave(): void {
        if (this.pinned || this.resizing) return
        if (this.hideTimer) clearTimeout(this.hideTimer)
        this.hideTimer = setTimeout(() => {
            this.hoverOpen = false
            this.cdr.detectChanges()
        }, 220)
    }

    startResize(event: MouseEvent): void {
        event.preventDefault()
        this.resizing = true
    }

    @HostListener('window:mousemove', ['$event'])
    onWindowMouseMove(event: MouseEvent): void {
        if (!this.resizing) return
        const nextWidth = Math.max(190, Math.min(420, event.clientX))
        this.width = nextWidth
        if (this.pinned) this.applyLayoutOffset()
    }

    @HostListener('window:mouseup')
    async onWindowMouseUp(): Promise<void> {
        if (!this.resizing) return
        this.resizing = false
        const hubCfg = getSessionHubConfig(this.config)
        hubCfg.sidebarWidth = this.width
        await this.config.save()
    }

    private applyLayoutOffset(): void {
        const appRoot = document.querySelector('app-root') as HTMLElement | null
        if (!appRoot) return
        appRoot.style.boxSizing = 'border-box'
        appRoot.style.paddingLeft = this.pinned ? `${this.width}px` : '0px'
        setTimeout(() => window.dispatchEvent(new Event('resize')), 60)
    }

    async connect(profile: any): Promise<void> {
        if (!this.pinned) this.hoverOpen = false
        this.passwordStore.installBridge()
        const all = await this.profilesService.getProfiles()
        const resolved = (profile?.id ? all.find(p => p.id === profile.id) : all.find(p => p === profile)) || profile

        let launchProfile = resolved
        if (!this.passwordStore.isNativeAvailable() && !resolved?.options?.password) {
            const fallbackPwd = this.passwordStore.loadFallback(resolved)
            if (fallbackPwd) {
                launchProfile = JSON.parse(JSON.stringify(resolved))
                launchProfile.options = { ...(launchProfile.options || {}), password: fallbackPwd }
            }
        }

        await this.profilesService.openNewTabForProfile(launchProfile)
    }

    async openEditor(profile: any): Promise<void> {
        const modalRef = this.ngbModal.open(SessionEditorModalComponent, {
            size: 'lg',
            centered: true,
            backdrop: 'static',
        })
        modalRef.componentInstance.profile = profile
        try {
            const saved = await modalRef.result
            if (saved) this.rebuildTree()
        } catch {}
    }

    async openImport(): Promise<void> {
        const modalRef = this.ngbModal.open(SessionImportModalComponent, {
            size: 'lg',
            centered: true,
            backdrop: 'static',
        })
        try {
            const count = await modalRef.result
            if (count > 0) this.rebuildTree()
        } catch {}
    }

    async cloneProfile(profile: any): Promise<void> {
        const copy = JSON.parse(JSON.stringify(profile))
        copy.id = generateId('ssh:hub')
        copy.name = `${profile.name} (Copy)`
        if (copy.options && 'password' in copy.options) {
            delete copy.options.password
        }
        this.config.store.profiles.push(copy)

        const hubCfg = getSessionHubConfig(this.config)
        if (profile.id && hubCfg.profileKeepAlive[profile.id]) {
            hubCfg.profileKeepAlive = {
                ...hubCfg.profileKeepAlive,
                [copy.id]: { ...hubCfg.profileKeepAlive[profile.id] },
            }
        }
        if (profile.id && hubCfg.profileLog[profile.id]) {
            hubCfg.profileLog = {
                ...hubCfg.profileLog,
                [copy.id]: { ...hubCfg.profileLog[profile.id] },
            }
        }
        await this.config.save()
        this.rebuildTree()
    }

    async deleteProfile(profile: any): Promise<void> {
        const idx = (this.config.store.profiles || []).findIndex((p: any) => p === profile || (profile.id && p.id === profile.id))
        if (idx >= 0) {
            this.config.store.profiles.splice(idx, 1)
            const hubCfg = getSessionHubConfig(this.config)
            if (profile.id) {
                const nextKa = { ...hubCfg.profileKeepAlive }
                delete nextKa[profile.id]
                hubCfg.profileKeepAlive = nextKa

                const nextLog = { ...hubCfg.profileLog }
                delete nextLog[profile.id]
                hubCfg.profileLog = nextLog
            }
            const ep = getEndpointStorageKey(profile)
            const sharedEndpoint = ep
                ? (this.config.store.profiles || []).some((p: any) => p.type === 'ssh' && getEndpointStorageKey(p) === ep)
                : false
            try {
                await this.passwordStore.deletePassword(profile, !sharedEndpoint)
            } catch {}
            await this.config.save()
            this.rebuildTree()
        }
    }
}
