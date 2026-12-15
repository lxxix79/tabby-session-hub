import * as fs from 'fs'
import * as path from 'path'
import { Component, Injectable } from '@angular/core'
import { ConfigService, PlatformService } from 'tabby-core'
import { SettingsTabProvider } from 'tabby-settings'
import { tr } from './i18n'
import { getSessionHubConfig, HubLanguage, SessionHubConfig } from './types'

@Component({
    selector: 'tsh-settings-tab',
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
            padding: 5px 12px;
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
    `],
    template: `
        <h3>Session Hub</h3>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('uiLanguage') }}</div>
                <div class="description">{{ t('uiLanguageDesc') }}</div>
            </div>
            <div class="tsh-seg">
                <button type="button" [class.active]="hub.language === 'zh'" (click)="setLang('zh')">
                    中文
                </button>
                <button type="button" [class.active]="hub.language === 'en'" (click)="setLang('en')">
                    English
                </button>
            </div>
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('pinSidebar') }}</div>
                <div class="description">{{ t('pinSidebarDesc') }}</div>
            </div>
            <toggle [(ngModel)]="hub.sidebarPinned" (ngModelChange)="save()"></toggle>
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('sidebarWidth') }}</div>
                <div class="description">{{ t('sidebarWidthDesc') }}</div>
            </div>
            <input
                type="number"
                min="190"
                max="420"
                class="form-control"
                style="max-width: 140px;"
                [(ngModel)]="hub.sidebarWidth"
                (ngModelChange)="save()"
            />
        </div>

        <hr />
        <h4 class="mb-3">Keep-Alive (SSH)</h4>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('protoKaSettingTitle') }}</div>
                <div class="description">{{ t('protoKaSettingDesc') }}</div>
            </div>
            <toggle [(ngModel)]="hub.protocolKeepAliveEnabled" (ngModelChange)="save()"></toggle>
        </div>

        <div class="form-line" *ngIf="hub.protocolKeepAliveEnabled">
            <div class="header">
                <div class="title">{{ t('protoIntervalSettingTitle') }}</div>
                <div class="description">{{ t('protoIntervalSettingDesc') }}</div>
            </div>
            <input
                type="number"
                min="5"
                class="form-control"
                style="max-width: 140px;"
                [(ngModel)]="hub.protocolKeepAliveInterval"
                (ngModelChange)="save()"
            />
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('kaDefaultEnableTitle') }}</div>
                <div class="description">{{ t('kaDefaultEnableDesc') }}</div>
            </div>
            <toggle [(ngModel)]="hub.defaultEnabled" (ngModelChange)="save()"></toggle>
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('idlePeriodSettingTitle') }}</div>
                <div class="description">{{ t('idlePeriodSettingDesc') }}</div>
            </div>
            <input
                type="number"
                min="5"
                class="form-control"
                style="max-width: 140px;"
                [(ngModel)]="hub.idleSeconds"
                (ngModelChange)="save()"
            />
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('payloadSettingTitle') }}</div>
                <div class="description">{{ t('payloadSettingDesc') }}</div>
            </div>
            <input
                type="text"
                class="form-control"
                style="max-width: 240px;"
                [placeholder]="t('payloadSettingPh')"
                [(ngModel)]="hub.payload"
                (ngModelChange)="save()"
            />
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('resetOutputSettingTitle') }}</div>
                <div class="description">{{ t('resetOutputSettingDesc') }}</div>
            </div>
            <toggle [(ngModel)]="hub.resetOnOutput" (ngModelChange)="save()"></toggle>
        </div>

        <hr />
        <h4 class="mb-3">Session Log (SSH)</h4>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('logDefaultEnableTitle') }}</div>
                <div class="description">{{ t('logDefaultEnableDesc') }}</div>
            </div>
            <toggle [(ngModel)]="hub.logDefaultEnabled" (ngModelChange)="save()"></toggle>
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('logModeSettingTitle') }}</div>
                <div class="description">{{ t('logModeSettingDesc') }}</div>
            </div>
            <div class="tsh-seg">
                <button type="button" [class.active]="hub.logMode === 'clean'" (click)="hub.logMode = 'clean'; save()">
                    Clean
                </button>
                <button type="button" [class.active]="hub.logMode === 'raw'" (click)="hub.logMode = 'raw'; save()">
                    Raw
                </button>
            </div>
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('logTimestampSettingTitle') }}</div>
                <div class="description">{{ t('logTimestampSettingDesc') }}</div>
            </div>
            <toggle [(ngModel)]="hub.logTimestamp" (ngModelChange)="save()"></toggle>
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('logDirSettingTitle') }}</div>
                <div class="description">{{ t('logDirSettingDesc') }}</div>
            </div>
            <div class="input-group" style="max-width: 340px;">
                <input
                    type="text"
                    class="form-control font-monospace"
                    [(ngModel)]="hub.logDirectory"
                    (ngModelChange)="save()"
                />
                <button type="button" class="btn btn-secondary" (click)="browseLogDir()">Browse...</button>
            </div>
        </div>

        <div class="form-line">
            <div class="header">
                <div class="title">{{ t('logTplSettingTitle') }}</div>
                <div class="description">{{ t('logTplSettingDesc') }}</div>
            </div>
            <input
                type="text"
                class="form-control font-monospace"
                style="max-width: 260px;"
                [(ngModel)]="hub.logFilenameTemplate"
                (ngModelChange)="save()"
            />
        </div>
    `,
})
export class SessionHubSettingsTabComponent {
    hub: SessionHubConfig

    constructor(
        public config: ConfigService,
        private platform: PlatformService,
    ) {
        this.hub = getSessionHubConfig(this.config)
    }

    t(key: string): string {
        return tr(this.hub.language, key)
    }

    setLang(lang: HubLanguage): void {
        this.hub.language = lang
        this.save()
    }

    save(): void {
        this.config.save()
    }

    private resolveExistingDir(targetDir: string): string | undefined {
        let current = (targetDir || '').trim()
        while (current) {
            try {
                if (fs.existsSync(current)) {
                    return current
                }
            } catch {}
            const parent = path.dirname(current)
            if (!parent || parent === current) break
            current = parent
        }
        return undefined
    }

    async browseLogDir(): Promise<void> {
        const defaultPath = this.resolveExistingDir(this.hub.logDirectory)

        try {
            const req = (window as any).require
            const remote = req ? req('@electron/remote') : null
            if (remote?.dialog?.showOpenDialog) {
                const res = await remote.dialog.showOpenDialog({
                    defaultPath,
                    properties: ['openDirectory', 'createDirectory'],
                })
                if (!res.canceled && res.filePaths?.[0]) {
                    this.hub.logDirectory = res.filePaths[0]
                    this.save()
                }
                return
            }
        } catch {}

        try {
            if (typeof this.platform.pickDirectory === 'function') {
                const dir = await this.platform.pickDirectory()
                if (dir) {
                    this.hub.logDirectory = dir
                    this.save()
                }
            }
        } catch {}
    }
}

@Injectable()
export class SessionHubSettingsTabProvider extends SettingsTabProvider {
    id = 'session-hub'
    icon = 'server'
    title = 'Session Hub'

    getComponentType(): any {
        return SessionHubSettingsTabComponent
    }
}
