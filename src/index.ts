import { CommonModule } from '@angular/common'
import { ApplicationRef, createComponent, EnvironmentInjector, NgModule } from '@angular/core'
import { FormsModule } from '@angular/forms'
import { take } from 'rxjs/operators'
import TabbyCoreModule, { ConfigProvider, ConfigService } from 'tabby-core'
import { SettingsTabProvider } from 'tabby-settings'
import { TerminalDecorator } from 'tabby-terminal'
import { SessionImportModalComponent } from './import.modal'
import { SessionPasswordStore } from './password-store'
import { SessionHubDecorator } from './session-automation.decorator'
import { SessionEditorModalComponent } from './session-editor.modal'
import { SessionHubSettingsTabComponent, SessionHubSettingsTabProvider } from './settings.component'
import { SessionHubSidebarComponent } from './sidebar.component'
import { SessionHubConfigProvider } from './types'

@NgModule({
    imports: [
        CommonModule,
        FormsModule,
        TabbyCoreModule,
    ],
    declarations: [
        SessionHubSidebarComponent,
        SessionEditorModalComponent,
        SessionImportModalComponent,
        SessionHubSettingsTabComponent,
    ],
    providers: [
        { provide: ConfigProvider, useClass: SessionHubConfigProvider, multi: true },
        { provide: SettingsTabProvider, useClass: SessionHubSettingsTabProvider, multi: true },
        { provide: TerminalDecorator, useClass: SessionHubDecorator, multi: true },
    ],
})
export default class SessionHubModule {
    private static mounted = false

    constructor(
        private appRef: ApplicationRef,
        private injector: EnvironmentInjector,
        private config: ConfigService,
        private passwordStore: SessionPasswordStore,
    ) {
        this.passwordStore.installBridge()
        this.config.ready$.pipe(take(1)).subscribe(() => {
            this.passwordStore.installBridge()
            this.mountSidebar()
        })
    }

    private mountSidebar(): void {
        if (SessionHubModule.mounted) return
        SessionHubModule.mounted = true

        const hostElement = document.createElement('div')
        hostElement.id = 'tabby-session-hub-root'
        document.body.appendChild(hostElement)

        const compRef = createComponent(SessionHubSidebarComponent, {
            environmentInjector: this.injector,
            hostElement,
        })
        this.appRef.attachView(compRef.hostView)
        compRef.changeDetectorRef.detectChanges()
    }
}
