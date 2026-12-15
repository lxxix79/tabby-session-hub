import { ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core'
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap'
import { ConfigService } from 'tabby-core'
import { tr } from './i18n'
import { getEndpointStorageKey, normalizeSshProfile, SessionPasswordStore } from './password-store'
import {
    ForwardedPortConfig,
    generateId,
    getSessionHubConfig,
    HubLanguage,
    LoginScriptConfig,
    normalizeGroupPath,
    OverrideMode,
    SessionLogMode,
} from './types'

type EditorSection = 'connection' | 'auth' | 'ports' | 'scripts' | 'keepalive' | 'log'

interface EditableLoginScript extends LoginScriptConfig {
    hideSend?: boolean
}

@Component({
    selector: 'tsh-session-editor-modal',
    styles: [`
        .tsh-editor {
            display: flex;
            min-height: 470px;
            max-height: 78vh;
        }
        .tsh-nav {
            width: 170px;
            flex-shrink: 0;
            padding: 16px 10px;
            border-right: 1px solid var(--bs-border-color, rgba(128,128,128,0.2));
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .tsh-nav-btn {
            border: none;
            background: transparent;
            color: inherit;
            text-align: left;
            padding: 10px 12px;
            border-radius: 8px;
            font-size: 13px;
            font-weight: 500;
            cursor: pointer;
            opacity: 0.78;
            display: flex;
            justify-content: space-between;
            align-items: center;
            transition: background 0.15s ease, opacity 0.15s ease;
        }
        .tsh-nav-btn:hover {
            background: rgba(128,128,128,0.12);
            opacity: 1;
        }
        .tsh-nav-btn.active {
            background: var(--bs-primary, #3b82f6);
            color: #fff;
            opacity: 1;
        }
        .tsh-body {
            flex: 1;
            padding: 20px 24px;
            overflow-y: auto;
        }
        .tsh-card {
            padding: 14px 16px;
            border-radius: 10px;
            background: rgba(128,128,128,0.07);
            border: 1px solid var(--bs-border-color, rgba(128,128,128,0.16));
            margin-bottom: 14px;
        }
        .tsh-seg {
            display: inline-flex;
            padding: 3px;
            border-radius: 8px;
            background: rgba(128,128,128,0.14);
            gap: 3px;
            flex-wrap: wrap;
        }
        .tsh-seg button {
            border: none;
            background: transparent;
            color: inherit;
            padding: 5px 11px;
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
        .tsh-pill {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 12px;
            font-size: 11px;
            background: rgba(128,128,128,0.18);
            cursor: pointer;
            margin-right: 6px;
        }
        .tsh-pill:hover {
            background: var(--bs-primary, #3b82f6);
            color: #fff;
        }
        .tsh-grid-2 {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 12px;
        }
        .tsh-pf-row {
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .tsh-pf-inputs {
            display: grid;
            grid-template-columns: 1fr 86px 22px 1fr 86px;
            gap: 6px;
            align-items: center;
        }
        .tsh-pf-inputs.dynamic {
            grid-template-columns: 1fr 86px 1fr;
        }
        .tsh-script-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
        }
        .tsh-script-opts {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
        }
    `],
    template: `
        <div class="modal-header py-2 px-3">
            <h5 class="modal-title m-0" style="font-size:15px;">
                Session Hub · {{ isNew ? t('editorNewTitle') : t('editorEditTitle') }}
            </h5>
            <button type="button" class="btn-close" aria-label="Close" (click)="activeModal.dismiss()"></button>
        </div>

        <div class="tsh-editor">
            <div class="tsh-nav">
                <button type="button" class="tsh-nav-btn" [class.active]="section === 'connection'" (click)="section = 'connection'">
                    <span>{{ t('navConn') }}</span>
                </button>
                <button type="button" class="tsh-nav-btn" [class.active]="section === 'auth'" (click)="section = 'auth'">
                    <span>{{ t('navAuth') }}</span>
                </button>
                <button type="button" class="tsh-nav-btn" [class.active]="section === 'ports'" (click)="section = 'ports'">
                    <span>{{ t('navPorts') }}</span>
                    <span class="badge bg-secondary" *ngIf="forwardedPorts.length">{{ forwardedPorts.length }}</span>
                </button>
                <button type="button" class="tsh-nav-btn" [class.active]="section === 'scripts'" (click)="section = 'scripts'">
                    <span>{{ t('navScripts') }}</span>
                    <span class="badge bg-secondary" *ngIf="loginScripts.length">{{ loginScripts.length }}</span>
                </button>
                <button type="button" class="tsh-nav-btn" [class.active]="section === 'keepalive'" (click)="section = 'keepalive'">
                    <span>{{ t('navKeepAlive') }}</span>
                    <span class="badge bg-info" *ngIf="kaMode === 'enabled' && kaPayload">STR</span>
                </button>
                <button type="button" class="tsh-nav-btn" [class.active]="section === 'log'" (click)="section = 'log'">
                    <span>{{ t('navLog') }}</span>
                    <span class="badge bg-success" *ngIf="logPolicy === 'enabled'">LOG</span>
                    <span class="badge bg-secondary" *ngIf="logPolicy === 'disabled'">OFF</span>
                </button>
            </div>

            <div class="tsh-body">
                <div *ngIf="section === 'connection'">
                    <div class="tsh-card">
                        <div class="mb-3">
                            <label class="form-label small text-muted">{{ t('sessionName') }}</label>
                            <input type="text" class="form-control" [(ngModel)]="name" [placeholder]="t('sessionNamePh')" />
                        </div>
                        <div class="mb-0">
                            <label class="form-label small text-muted">{{ t('groupLabel') }}</label>
                            <input type="text" class="form-control" list="tsh-group-list" [(ngModel)]="groupName" [placeholder]="t('groupPh')" />
                            <datalist id="tsh-group-list">
                                <option *ngFor="let g of existingGroupNames" [value]="g"></option>
                            </datalist>
                        </div>
                    </div>

                    <div class="tsh-card">
                        <div class="tsh-grid-2 mb-3">
                            <div>
                                <label class="form-label small text-muted">{{ t('hostLabel') }}</label>
                                <input type="text" class="form-control" [(ngModel)]="host" placeholder="10.0.0.1" />
                            </div>
                            <div>
                                <label class="form-label small text-muted">{{ t('portLabel') }}</label>
                                <div class="d-flex gap-2 align-items-center">
                                    <input type="number" class="form-control" [(ngModel)]="port" min="1" max="65535" />
                                    <span class="tsh-pill" (click)="port = 22">22</span>
                                    <span class="tsh-pill" (click)="port = 2222">2222</span>
                                </div>
                            </div>
                        </div>
                        <div>
                            <label class="form-label small text-muted">{{ t('userLabel') }}</label>
                            <input type="text" class="form-control" [(ngModel)]="user" placeholder="root" />
                        </div>
                    </div>
                </div>

                <div *ngIf="section === 'auth'">
                    <div class="tsh-card">
                        <div class="small text-muted mb-2">{{ t('authMethod') }}</div>
                        <div class="tsh-seg mb-3">
                            <button type="button" [class.active]="authMode === 'password'" (click)="authMode = 'password'">{{ t('authPwdSave') }}</button>
                            <button type="button" [class.active]="authMode === 'keyboardInteractive'" (click)="authMode = 'keyboardInteractive'">{{ t('authKbd') }}</button>
                            <button type="button" [class.active]="authMode === 'publicKey'" (click)="authMode = 'publicKey'">{{ t('authKey') }}</button>
                            <button type="button" [class.active]="authMode === 'agent'" (click)="authMode = 'agent'">SSH Agent</button>
                        </div>

                        <div *ngIf="authMode === 'password'">
                            <label class="form-label small text-muted">{{ t('pwdLabel') }}</label>
                            <div class="input-group">
                                <input
                                    [type]="showPassword ? 'text' : 'password'"
                                    class="form-control"
                                    [(ngModel)]="password"
                                    (ngModelChange)="onPasswordInput()"
                                    [placeholder]="t('pwdPh')"
                                    autocomplete="off"
                                    spellcheck="false"
                                />
                                <button type="button" class="btn btn-outline-secondary" (click)="showPassword = !showPassword">
                                    {{ showPassword ? t('hide') : t('show') }}
                                </button>
                            </div>
                            <div class="text-muted mt-2" style="font-size:11px;">
                                {{ t('pwdTip') }}
                            </div>
                        </div>

                        <div *ngIf="authMode === 'keyboardInteractive'">
                            <label class="form-label small text-muted">{{ t('kbdPwdLabel') }}</label>
                            <div class="input-group mb-2">
                                <input
                                    [type]="showPassword ? 'text' : 'password'"
                                    class="form-control"
                                    [(ngModel)]="password"
                                    (ngModelChange)="onPasswordInput()"
                                    [placeholder]="t('kbdPwdPh')"
                                    autocomplete="off"
                                    spellcheck="false"
                                />
                                <button type="button" class="btn btn-outline-secondary" (click)="showPassword = !showPassword">
                                    {{ showPassword ? t('hide') : t('show') }}
                                </button>
                            </div>
                            <div class="text-muted" style="font-size:11px;">
                                {{ t('kbdTip') }}
                            </div>
                        </div>

                        <div *ngIf="authMode === 'publicKey'">
                            <label class="form-label small text-muted">{{ t('keyPathLabel') }}</label>
                            <input type="text" class="form-control" [(ngModel)]="privateKeyPath" placeholder="C:\\Users\\you\\.ssh\\id_ed25519" />
                        </div>

                        <div *ngIf="authMode === 'agent'" class="d-flex justify-content-between align-items-center">
                            <span class="small">{{ t('agentForwardDesc') }}</span>
                            <toggle [(ngModel)]="agentForward"></toggle>
                        </div>
                    </div>

                    <div class="tsh-card">
                        <div class="mb-3">
                            <label class="form-label small text-muted">{{ t('jumpHostLabel') }}</label>
                            <select class="form-select" [(ngModel)]="jumpHost">
                                <option value="">{{ t('directConnect') }}</option>
                                <option *ngFor="let p of otherSshProfiles" [value]="p.id">
                                    {{ p.name }} ({{ p.options?.host }})
                                </option>
                            </select>
                        </div>

                        <div class="tsh-grid-2">
                            <div>
                                <label class="form-label small text-muted">{{ t('socksProxyHostLabel') }}</label>
                                <input type="text" class="form-control font-monospace" [(ngModel)]="socksProxyHost" placeholder="127.0.0.1" autocomplete="off" spellcheck="false" />
                            </div>
                            <div>
                                <label class="form-label small text-muted">{{ t('socksProxyPortLabel') }}</label>
                                <input type="number" class="form-control font-monospace" [(ngModel)]="socksProxyPort" min="1" max="65535" placeholder="29000" />
                            </div>
                        </div>
                        <div class="text-muted mt-2" style="font-size:11px;">
                            {{ t('socksProxyTip') }}
                        </div>
                    </div>
                </div>

                <div *ngIf="section === 'ports'">
                    <div *ngIf="!forwardedPorts.length" class="tsh-card text-center text-muted small py-4">
                        {{ t('noPorts') }}
                    </div>

                    <div class="tsh-card tsh-pf-row" *ngFor="let pf of forwardedPorts; let idx = index">
                        <div class="d-flex justify-content-between align-items-center">
                            <div class="tsh-seg">
                                <button type="button" [class.active]="pf.type === 'Local'" (click)="setPortForwardType(pf, 'Local')">Local</button>
                                <button type="button" [class.active]="pf.type === 'Remote'" (click)="setPortForwardType(pf, 'Remote')">Remote</button>
                                <button type="button" [class.active]="pf.type === 'Dynamic'" (click)="setPortForwardType(pf, 'Dynamic')">Dynamic</button>
                            </div>
                            <button type="button" class="btn btn-sm btn-outline-danger" (click)="removePortForward(idx)">{{ t('delete') }}</button>
                        </div>

                        <div class="tsh-pf-inputs" [class.dynamic]="pf.type === 'Dynamic'">
                            <input type="text" class="form-control form-control-sm" [(ngModel)]="pf.host" placeholder="127.0.0.1" />
                            <input type="number" class="form-control form-control-sm" [(ngModel)]="pf.port" [placeholder]="t('localPortPh')" />
                            <ng-container *ngIf="pf.type !== 'Dynamic'; else dynamicPfHint">
                                <span class="text-center text-muted">→</span>
                                <input type="text" class="form-control form-control-sm" [(ngModel)]="pf.targetAddress" [placeholder]="t('targetAddrPh')" />
                                <input type="number" class="form-control form-control-sm" [(ngModel)]="pf.targetPort" [placeholder]="t('targetPortPh')" />
                            </ng-container>
                            <ng-template #dynamicPfHint>
                                <span class="small text-muted ps-2">SOCKS5</span>
                            </ng-template>
                        </div>

                        <input type="text" class="form-control form-control-sm" [(ngModel)]="pf.description" [placeholder]="t('pfDescPh')" />
                    </div>

                    <button type="button" class="btn btn-outline-primary btn-sm w-100" (click)="addPortForward()">
                        {{ t('addPortRule') }}
                    </button>
                </div>

                <div *ngIf="section === 'scripts'">
                    <div class="text-muted mb-3" style="font-size:11.5px;">
                        {{ t('scriptsHint') }}
                    </div>

                    <div *ngIf="!loginScripts.length" class="tsh-card text-center text-muted small py-4">
                        {{ t('noScripts') }}
                    </div>

                    <div class="tsh-card tsh-pf-row" *ngFor="let sc of loginScripts; let idx = index">
                        <div class="tsh-script-opts">
                            <span class="small fw-semibold text-muted">#{{ idx + 1 }}</span>
                            <div class="d-flex align-items-center gap-3">
                                <label class="d-flex align-items-center gap-1 small mb-0">
                                    <input type="checkbox" [(ngModel)]="sc.isRegex" />
                                    {{ t('scriptRegex') }}
                                </label>
                                <label class="d-flex align-items-center gap-1 small mb-0">
                                    <input type="checkbox" [(ngModel)]="sc.optional" />
                                    {{ t('scriptOptional') }}
                                </label>
                                <div class="d-flex gap-1">
                                    <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="idx === 0" [title]="t('scriptMoveUp')" (click)="moveLoginScript(idx, -1)">↑</button>
                                    <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="idx === loginScripts.length - 1" [title]="t('scriptMoveDown')" (click)="moveLoginScript(idx, 1)">↓</button>
                                    <button type="button" class="btn btn-sm btn-outline-danger" (click)="removeLoginScript(idx)">{{ t('delete') }}</button>
                                </div>
                            </div>
                        </div>

                        <div class="tsh-script-grid">
                            <div>
                                <label class="form-label small text-muted mb-1">{{ t('scriptExpectLabel') }}</label>
                                <input type="text" class="form-control form-control-sm font-monospace" [(ngModel)]="sc.expect" [placeholder]="t('scriptExpectPh')" spellcheck="false" />
                            </div>
                            <div>
                                <label class="form-label small text-muted mb-1">{{ t('scriptSendLabel') }}</label>
                                <div class="input-group input-group-sm">
                                    <input [type]="sc.hideSend ? 'password' : 'text'" class="form-control font-monospace" [(ngModel)]="sc.send" [placeholder]="t('scriptSendPh')" autocomplete="off" spellcheck="false" />
                                    <button type="button" class="btn btn-outline-secondary" (click)="sc.hideSend = !sc.hideSend">
                                        {{ sc.hideSend ? t('show') : t('hide') }}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <button type="button" class="btn btn-outline-primary btn-sm w-100" (click)="addLoginScript()">
                        {{ t('addScriptRule') }}
                    </button>
                </div>

                <div *ngIf="section === 'keepalive'">
                    <div class="tsh-card">
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <div>
                                <div class="fw-semibold" style="font-size:13px;">{{ t('protoKaTitle') }}</div>
                                <div class="text-muted" style="font-size:11px;">{{ t('protoKaDesc') }}</div>
                            </div>
                            <div class="tsh-seg">
                                <button type="button" [class.active]="protoMode === 'inherit'" (click)="protoMode = 'inherit'">{{ t('followGlobal') }}</button>
                                <button type="button" [class.active]="protoMode === 'enabled'" (click)="protoMode = 'enabled'">{{ t('enable') }}</button>
                                <button type="button" [class.active]="protoMode === 'disabled'" (click)="protoMode = 'disabled'">{{ t('disable') }}</button>
                            </div>
                        </div>
                        <div *ngIf="protoMode === 'enabled'" class="mt-2 d-flex align-items-center gap-2">
                            <span class="small text-muted">{{ t('protoIntervalLabel') }}</span>
                            <input type="number" min="5" class="form-control form-control-sm" style="max-width:110px;" [(ngModel)]="protoInterval" />
                        </div>
                    </div>

                    <div class="tsh-card">
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <div>
                                <div class="fw-semibold" style="font-size:13px;">{{ t('idleStrTitle') }}</div>
                                <div class="text-muted" style="font-size:11px;">{{ t('idleStrDesc') }}</div>
                            </div>
                            <div class="tsh-seg">
                                <button type="button" [class.active]="kaMode === 'inherit'" (click)="kaMode = 'inherit'">{{ t('followGlobal') }}</button>
                                <button type="button" [class.active]="kaMode === 'enabled'" (click)="kaMode = 'enabled'">{{ t('enable') }}</button>
                                <button type="button" [class.active]="kaMode === 'disabled'" (click)="kaMode = 'disabled'">{{ t('disable') }}</button>
                            </div>
                        </div>

                        <div *ngIf="kaMode === 'enabled'" class="mt-3">
                            <div class="tsh-grid-2 mb-3">
                                <div>
                                    <label class="form-label small text-muted">{{ t('idlePeriodLabel') }}</label>
                                    <input type="number" min="5" class="form-control" [(ngModel)]="kaIdleSeconds" />
                                </div>
                                <div>
                                    <label class="form-label small text-muted">{{ t('payloadLabel') }}</label>
                                    <input type="text" class="form-control" [(ngModel)]="kaPayload" [placeholder]="t('payloadPh')" />
                                </div>
                            </div>

                            <div class="mb-3">
                                <span class="small text-muted me-2">{{ t('quickFill') }}</span>
                                <span class="tsh-pill" (click)="kaPayload = 'date\\r'">date\\r</span>
                                <span class="tsh-pill" (click)="kaPayload = ' \\b'">{{ t('spaceBs') }}</span>
                                <span class="tsh-pill" (click)="kaPayload = ''">{{ t('clearDisable') }}</span>
                            </div>

                            <div class="d-flex justify-content-between align-items-center">
                                <div>
                                    <div class="small">{{ t('resetOutputTitle') }}</div>
                                    <div class="text-muted" style="font-size:11px;">{{ t('resetOutputDesc') }}</div>
                                </div>
                                <toggle [(ngModel)]="kaResetOnOutput"></toggle>
                            </div>
                        </div>
                    </div>
                </div>

                <div *ngIf="section === 'log'">
                    <div class="tsh-card">
                        <div class="small text-muted mb-2">{{ t('sessionLogPolicy') }}</div>
                        <div class="tsh-seg">
                            <button type="button" [class.active]="logPolicy === 'inherit'" (click)="logPolicy = 'inherit'">{{ t('followGlobal') }}</button>
                            <button type="button" [class.active]="logPolicy === 'enabled'" (click)="logPolicy = 'enabled'">{{ t('enable') }}</button>
                            <button type="button" [class.active]="logPolicy === 'disabled'" (click)="logPolicy = 'disabled'">{{ t('disable') }}</button>
                        </div>
                    </div>

                    <div class="tsh-card" *ngIf="logPolicy === 'enabled'">
                        <div class="mb-3">
                            <div class="small text-muted mb-2">{{ t('logModeLabel') }}</div>
                            <div class="tsh-seg">
                                <button type="button" [class.active]="logMode === 'clean'" (click)="logMode = 'clean'">
                                    {{ t('cleanMode') }}
                                </button>
                                <button type="button" [class.active]="logMode === 'raw'" (click)="logMode = 'raw'">
                                    {{ t('rawMode') }}
                                </button>
                            </div>
                            <div class="text-muted mt-1" style="font-size:11px;">
                                {{ t('logModeDesc') }}
                            </div>
                        </div>

                        <div class="d-flex justify-content-between align-items-center mb-3">
                            <div>
                                <div class="small">{{ t('logTimestampTitle') }}</div>
                                <div class="text-muted" style="font-size:11px;">{{ t('logTimestampDesc') }}</div>
                            </div>
                            <toggle [(ngModel)]="logTimestamp"></toggle>
                        </div>

                        <div>
                            <label class="form-label small text-muted">{{ t('customLogDir') }}</label>
                            <input type="text" class="form-control font-monospace" [(ngModel)]="logDirectory" placeholder="D:\\Logs\\Prod" />
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <div class="modal-footer py-2 px-3">
            <button type="button" class="btn btn-link text-muted" (click)="activeModal.dismiss()">{{ t('cancel') }}</button>
            <button type="button" class="btn btn-primary" [disabled]="!host.trim()" (click)="save()">{{ t('saveSession') }}</button>
        </div>
    `,
})
export class SessionEditorModalComponent implements OnInit, OnDestroy {
    @Input() profile: any = null
    @Input() defaultGroupName = ''

    lang: HubLanguage = 'zh'
    section: EditorSection = 'connection'
    isNew = true

    name = ''
    groupName = ''
    host = ''
    port = 22
    user = 'root'

    authMode: 'password' | 'keyboardInteractive' | 'publicKey' | 'agent' = 'password'
    password = ''
    showPassword = false
    private passwordLoaded = false
    private passwordLoadFailed = false
    private hasSavedPassword = false
    private passwordDirty = false
    privateKeyPath = ''
    agentForward = false
    jumpHost = ''
    socksProxyHost = ''
    socksProxyPort: number | null = null

    forwardedPorts: ForwardedPortConfig[] = []
    loginScripts: EditableLoginScript[] = []

    protoMode: OverrideMode = 'inherit'
    protoInterval = 60

    kaMode: OverrideMode = 'inherit'
    kaIdleSeconds = 600
    kaPayload = ''
    kaResetOnOutput = true

    logPolicy: OverrideMode = 'inherit'
    logMode: SessionLogMode = 'clean'
    logTimestamp = false
    logDirectory = ''

    existingGroupNames: string[] = []
    otherSshProfiles: any[] = []

    constructor(
        public activeModal: NgbActiveModal,
        private config: ConfigService,
        private passwordStore: SessionPasswordStore,
        private cdr: ChangeDetectorRef,
    ) {}

    onPasswordInput(): void {
        this.passwordDirty = true
    }

    t(key: string): string {
        return tr(this.lang, key)
    }

    async ngOnInit(): Promise<void> {
        const hubCfg = getSessionHubConfig(this.config)
        this.lang = hubCfg.language

        const groups = this.config.store.groups || []
        this.existingGroupNames = groups.map((g: any) => g.name).filter(Boolean)

        const allProfiles = this.config.store.profiles || []
        const currentId = this.profile?.id || ''
        this.otherSshProfiles = allProfiles.filter((p: any) => p.type === 'ssh' && p.id !== currentId)

        this.protoInterval = hubCfg.protocolKeepAliveInterval
        this.kaIdleSeconds = hubCfg.idleSeconds
        this.kaPayload = hubCfg.payload
        this.kaResetOnOutput = hubCfg.resetOnOutput
        this.logMode = hubCfg.logMode
        this.logTimestamp = hubCfg.logTimestamp

        if (this.profile) {
            this.isNew = false
            this.name = this.profile.name || ''
            const grp = groups.find((g: any) => g.id === this.profile.group)
            this.groupName = grp?.name || ''

            const opt = this.profile.options || {}
            this.host = opt.host || ''
            this.port = opt.port || 22
            this.user = opt.user || ''
            this.jumpHost = opt.jumpHost || ''
            this.socksProxyHost = opt.socksProxyHost || ''
            this.socksProxyPort = opt.socksProxyPort ? Number(opt.socksProxyPort) : null
            this.agentForward = Boolean(opt.agentForward)

            if (opt.auth === 'publicKey' || (Array.isArray(opt.privateKeys) && opt.privateKeys.length > 0)) {
                this.authMode = 'publicKey'
                this.privateKeyPath = opt.privateKeys?.[0] || ''
            } else if (opt.auth === 'agent') {
                this.authMode = 'agent'
            } else if (opt.auth === 'keyboardInteractive') {
                this.authMode = 'keyboardInteractive'
            } else {
                this.authMode = 'password'
            }

            this.passwordStore.installBridge()
            try {
                const { password: savedPwd, failed } = await this.passwordStore.loadPasswordStrict(this.profile)
                this.passwordLoaded = true
                this.passwordLoadFailed = failed
                if (savedPwd) {
                    this.hasSavedPassword = true
                    if (!this.passwordDirty) {
                        this.password = savedPwd
                    }
                }
            } catch {
                this.passwordLoaded = true
                this.passwordLoadFailed = true
            }
            this.cdr.detectChanges()

            this.forwardedPorts = (opt.forwardedPorts || []).map((pf: any) => {
                const type: 'Local' | 'Remote' | 'Dynamic' = pf.type || 'Local'
                return {
                    type,
                    host: pf.host || '127.0.0.1',
                    port: pf.port || 0,
                    targetAddress: type === 'Dynamic' ? '' : (pf.targetAddress || ''),
                    targetPort: type === 'Dynamic' ? 0 : (pf.targetPort || 0),
                    description: pf.description || '',
                }
            })

            this.loginScripts = (opt.scripts || []).map((sc: any) => ({
                expect: sc.expect || '',
                send: sc.send || '',
                isRegex: Boolean(sc.isRegex),
                optional: Boolean(sc.optional),
                hideSend: /pass|pwd|otp|secret/i.test(sc.expect || ''),
            }))

            if (this.profile.id) {
                const kaOv = hubCfg.profileKeepAlive[this.profile.id]
                if (kaOv) {
                    this.protoMode = kaOv.protocolMode || 'inherit'
                    if (kaOv.protocolInterval) this.protoInterval = kaOv.protocolInterval
                    this.kaMode = kaOv.mode || 'inherit'
                    if (kaOv.idleSeconds) this.kaIdleSeconds = kaOv.idleSeconds
                    if (kaOv.payload !== undefined) this.kaPayload = kaOv.payload
                    if (typeof kaOv.resetOnOutput === 'boolean') this.kaResetOnOutput = kaOv.resetOnOutput
                }

                const logOv = hubCfg.profileLog[this.profile.id]
                if (logOv) {
                    this.logPolicy = logOv.mode || 'inherit'
                    if (logOv.logMode) this.logMode = logOv.logMode
                    if (typeof logOv.timestamp === 'boolean') this.logTimestamp = logOv.timestamp
                    if (logOv.directory) this.logDirectory = logOv.directory
                }
            }
        } else {
            this.isNew = true
            this.passwordLoaded = true
            this.groupName = this.defaultGroupName
        }
    }

    addPortForward(): void {
        this.forwardedPorts.push({
            type: 'Local',
            host: '127.0.0.1',
            port: 8080,
            targetAddress: '127.0.0.1',
            targetPort: 80,
            description: '',
        })
    }

    setPortForwardType(pf: ForwardedPortConfig, type: 'Local' | 'Remote' | 'Dynamic'): void {
        pf.type = type
        if (type === 'Dynamic') {
            pf.targetAddress = ''
            pf.targetPort = 0
        } else {
            if (!pf.targetAddress) pf.targetAddress = '127.0.0.1'
            if (!pf.targetPort) pf.targetPort = 80
        }
    }

    removePortForward(index: number): void {
        this.forwardedPorts.splice(index, 1)
    }

    addLoginScript(): void {
        this.loginScripts.push({
            expect: '',
            send: '',
            isRegex: false,
            optional: false,
            hideSend: false,
        })
    }

    removeLoginScript(index: number): void {
        this.loginScripts.splice(index, 1)
    }

    moveLoginScript(index: number, delta: number): void {
        const next = index + delta
        if (next < 0 || next >= this.loginScripts.length) return
        const [item] = this.loginScripts.splice(index, 1)
        this.loginScripts.splice(next, 0, item)
    }

    private ensureGroupId(name: string): string | undefined {
        const clean = normalizeGroupPath(name)
        if (!clean) return undefined
        if (!Array.isArray(this.config.store.groups)) this.config.store.groups = []
        const existing = this.config.store.groups.find((g: any) => normalizeGroupPath(g.name || '') === clean)
        if (existing) return existing.id
        const newGroup = { id: generateId('group'), name: clean }
        this.config.store.groups.push(newGroup)
        return newGroup.id
    }

    async save(): Promise<void> {
        const cleanHost = this.host.trim()
        if (!cleanHost) return

        const hubCfg = getSessionHubConfig(this.config)
        const groupId = this.ensureGroupId(this.groupName)
        const cleanPorts = this.forwardedPorts
            .filter(pf => pf.port > 0)
            .map(pf => ({
                type: pf.type,
                host: pf.host.trim() || '127.0.0.1',
                port: Number(pf.port),
                targetAddress: pf.type === 'Dynamic' ? '' : (pf.targetAddress.trim() || '127.0.0.1'),
                targetPort: pf.type === 'Dynamic' ? 0 : Number(pf.targetPort || 0),
                description: pf.description.trim(),
            }))

        const effectiveProtoEnabled = this.protoMode === 'enabled'
            ? true
            : this.protoMode === 'disabled'
                ? false
                : hubCfg.protocolKeepAliveEnabled
        const effectiveProtoInterval = this.protoMode === 'enabled'
            ? Number(this.protoInterval) || hubCfg.protocolKeepAliveInterval
            : hubCfg.protocolKeepAliveInterval

        const oldProfileSnapshot = !this.isNew && this.profile ? normalizeSshProfile(this.profile) : null
        const hasEffectivePassword = Boolean(this.password)
            || (!this.isNew && !this.passwordDirty && (
                this.hasSavedPassword
                || this.passwordLoadFailed
                || this.profile?.options?.auth === 'password'
            ))

        const authValue = this.authMode === 'publicKey'
            ? 'publicKey'
            : this.authMode === 'agent'
                ? 'agent'
                : this.authMode === 'keyboardInteractive'
                    ? 'keyboardInteractive'
                    : (hasEffectivePassword ? 'password' : null)

        const cleanScripts: LoginScriptConfig[] = this.loginScripts
            .filter(sc => (sc.expect || '').length > 0 || (sc.send || '').length > 0)
            .map(sc => ({
                expect: sc.expect || '',
                send: sc.send || '',
                isRegex: Boolean(sc.isRegex),
                optional: Boolean(sc.optional),
            }))

        const cleanSocksHost = this.socksProxyHost.trim()
        const cleanSocksPort = this.socksProxyPort ? Number(this.socksProxyPort) : null

        const options: any = {
            ...(this.profile?.options || {}),
            host: cleanHost,
            port: Number(this.port) || 22,
            user: this.user.trim() || 'root',
            auth: authValue,
            privateKeys: this.authMode === 'publicKey' && this.privateKeyPath.trim()
                ? [this.privateKeyPath.trim()]
                : [],
            agentForward: this.agentForward,
            jumpHost: this.jumpHost || null,
            forwardedPorts: cleanPorts,
            scripts: cleanScripts,
            keepaliveInterval: effectiveProtoEnabled ? Math.max(5, effectiveProtoInterval) * 1000 : 0,
            keepaliveCountMax: 3,
        }
        if (cleanSocksHost) {
            options.socksProxyHost = cleanSocksHost
            if (cleanSocksPort && cleanSocksPort >= 1 && cleanSocksPort <= 65535) {
                options.socksProxyPort = cleanSocksPort
            } else {
                delete options.socksProxyPort
            }
        } else {
            delete options.socksProxyHost
            delete options.socksProxyPort
        }
        delete options.password

        if (!Array.isArray(this.config.store.profiles)) this.config.store.profiles = []

        let targetId: string
        let targetProfile: any
        if (this.isNew) {
            targetId = generateId('ssh:hub')
            targetProfile = {
                id: targetId,
                type: 'ssh',
                name: this.name.trim() || `${options.user}@${cleanHost}`,
                options,
            }
            if (groupId) targetProfile.group = groupId
            this.config.store.profiles.push(targetProfile)
        } else {
            if (!this.profile.id) {
                this.profile.id = generateId('ssh:hub')
            }
            targetId = this.profile.id
            this.profile.name = this.name.trim() || `${options.user}@${cleanHost}`
            this.profile.options = options
            if (groupId) this.profile.group = groupId
            else delete this.profile.group
            targetProfile = this.profile
        }

        const pwdToSave = this.password
        this.passwordStore.installBridge()
        try {
            if (this.authMode === 'password' || this.authMode === 'keyboardInteractive') {
                if (pwdToSave) {
                    await this.passwordStore.savePassword(targetProfile, pwdToSave)
                    const oldEp = oldProfileSnapshot ? getEndpointStorageKey(oldProfileSnapshot) : null
                    const newEp = getEndpointStorageKey(targetProfile)
                    if (oldProfileSnapshot && oldEp && oldEp !== newEp) {
                        const sharedOld = (this.config.store.profiles || []).some(
                            (p: any) => p.type === 'ssh' && p.id !== targetId && getEndpointStorageKey(p) === oldEp,
                        )
                        if (!sharedOld) {
                            await this.passwordStore.deletePassword(oldProfileSnapshot, true)
                        }
                    }
                } else if (!this.isNew && this.passwordLoaded && !this.passwordLoadFailed && this.passwordDirty && this.hasSavedPassword) {
                    const ep = getEndpointStorageKey(targetProfile)
                    const shared = ep ? (this.config.store.profiles || []).some(
                        (p: any) => p.type === 'ssh' && p.id !== targetId && getEndpointStorageKey(p) === ep,
                    ) : false
                    await this.passwordStore.deletePassword(targetProfile, !shared)
                }
            } else if (!this.isNew && this.hasSavedPassword) {
                const ep = getEndpointStorageKey(targetProfile)
                const shared = ep ? (this.config.store.profiles || []).some(
                    (p: any) => p.type === 'ssh' && p.id !== targetId && getEndpointStorageKey(p) === ep,
                ) : false
                await this.passwordStore.deletePassword(targetProfile, !shared)
            }
        } catch (err: any) {
            console.warn('[Session Hub] Password update failed:', err?.message || 'Unknown error')
        }
        this.password = ''

        const nextKeepAlive = { ...(hubCfg.profileKeepAlive || {}) }
        if (this.kaMode === 'inherit' && this.protoMode === 'inherit') {
            delete nextKeepAlive[targetId]
        } else {
            nextKeepAlive[targetId] = {
                protocolMode: this.protoMode,
                protocolInterval: Number(this.protoInterval) || hubCfg.protocolKeepAliveInterval,
                mode: this.kaMode,
                idleSeconds: Number(this.kaIdleSeconds) || hubCfg.idleSeconds,
                payload: this.kaPayload,
                resetOnOutput: this.kaResetOnOutput,
            }
        }
        hubCfg.profileKeepAlive = nextKeepAlive

        const nextLog = { ...(hubCfg.profileLog || {}) }
        if (this.logPolicy === 'inherit') {
            delete nextLog[targetId]
        } else {
            const cleanDir = this.logDirectory.trim()
            nextLog[targetId] = cleanDir
                ? { mode: this.logPolicy, logMode: this.logMode, timestamp: this.logTimestamp, directory: cleanDir }
                : { mode: this.logPolicy, logMode: this.logMode, timestamp: this.logTimestamp }
        }
        hubCfg.profileLog = nextLog

        await this.config.save()
        this.activeModal.close(true)
    }

    ngOnDestroy(): void {
        this.password = ''
        this.showPassword = false
        this.loginScripts = []
    }
}
