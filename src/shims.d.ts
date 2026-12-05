declare module '@angular/common' {
    export class CommonModule {}
}

declare module '@angular/forms' {
    export class FormsModule {}
}

declare module '@angular/core' {
    export function Component(meta: any): ClassDecorator
    export function NgModule(meta: any): ClassDecorator
    export function Injectable(meta?: any): ClassDecorator
    export function Input(bindingName?: string): PropertyDecorator
    export function Optional(): ParameterDecorator
    export function HostListener(eventName: string, args?: string[]): MethodDecorator
    export function createComponent<C>(component: any, options: any): {
        instance: C
        hostView: any
        changeDetectorRef: ChangeDetectorRef
    }
    export interface OnInit {
        ngOnInit(): void
    }
    export interface OnDestroy {
        ngOnDestroy(): void
    }
    export class ApplicationRef {
        attachView(viewRef: any): void
    }
    export class EnvironmentInjector {}
    export class ChangeDetectorRef {
        detectChanges(): void
    }
}

declare module '@ng-bootstrap/ng-bootstrap' {
    export class NgbActiveModal {
        close(result?: any): void
        dismiss(reason?: any): void
    }
    export class NgbModal {
        open(content: any, options?: any): {
            componentInstance: any
            result: Promise<any>
        }
    }
}

declare module 'rxjs' {
    export class Subscription {
        unsubscribe(): void
    }
    export class Observable<T = any> {
        subscribe(next?: (value: T) => void, error?: (err: any) => void): Subscription
        pipe(...ops: any[]): Observable<any>
    }
}

declare module 'rxjs/operators' {
    export function take(count: number): any
}

declare module 'tabby-core' {
    export default class TabbyCoreModule {}
    export class ConfigProvider {
        defaults: any
    }
    export class ConfigService {
        store: any
        ready$: { pipe(...ops: any[]): any; subscribe(fn: (v: any) => void): any }
        changed$: { subscribe(fn: (v: any) => void): any }
        save(): Promise<void>
    }
    export class ProfilesService {
        getProfiles(): Promise<any[]>
        openNewTabForProfile(profile: any): Promise<any>
    }
    export class PlatformService {
        getConfigPath?(): string | null
        pickDirectory?(): Promise<string | null>
        showMessageBox?(options: any): Promise<any>
    }
    export class VaultService {
        isEnabled?(): boolean
        isOpen?(): boolean
    }
    export class AppService {}
}

declare module 'tabby-settings' {
    export class SettingsTabProvider {
        id: string
        icon: string
        title: string
        getComponentType(): any
    }
}

declare module 'tabby-ssh' {
    export class PasswordStorageService {
        savePassword(profile: any, password: string): Promise<void>
        loadPassword(profile: any): Promise<string | null>
        deletePassword(profile: any): Promise<void>
    }
}

declare module 'tabby-terminal' {
    export class BaseTerminalTabComponent<T = any> {
        title: string
        profile: any
        session: any
        input$: { subscribe(fn: (v: any) => void): any }
        sessionChanged$?: { subscribe(fn: (v: any) => void): any }
        sendInput(data: string): void
        ngOnDestroy(): void
    }
    export class TerminalDecorator {
        attach(tab: BaseTerminalTabComponent<any>): void | Promise<void>
        detach(tab: BaseTerminalTabComponent<any>): void
    }
}
