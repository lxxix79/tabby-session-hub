import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit } from '@angular/core'
import { NgbModal } from '@ng-bootstrap/ng-bootstrap'
import { Subscription } from 'rxjs'
import { ConfigService, ProfilesService } from 'tabby-core'
import { tr } from './i18n'
import { SessionImportModalComponent } from './import.modal'
import { getEndpointStorageKey, SessionPasswordStore } from './password-store'
import { SessionEditorModalComponent } from './session-editor.modal'
import { generateId, getSessionHubConfig, HubLanguage, normalizeGroupPath, splitGroupPath } from './types'

interface GroupTreeNode {
    key: string
    name: string
    fullPath: string
    groupId: string | null
    depth: number
    collapsed: boolean
    profiles: any[]
    children: GroupTreeNode[]
    totalCount: number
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
        .tsh-nested-branch {
            margin-left: 11px;
            padding-left: 7px;
            border-left: 1px solid var(--bs-border-color, rgba(128,128,128,0.22));
        }
        .tsh-group-hdr {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            padding: 5px 6px;
            font-size: 11px;
            font-weight: 600;
            opacity: 0.72;
            cursor: pointer;
            border-radius: 6px;
            user-select: none;
            transition: background 0.12s ease, opacity 0.12s ease;
        }
        .tsh-group-hdr:hover {
            background: rgba(128,128,128,0.1);
            opacity: 1;
        }
        .tsh-group-hdr.editing {
            background: rgba(74, 120, 171, 0.16);
            opacity: 1;
        }
        .tsh-group-hdr.confirming {
            background: rgba(239, 68, 68, 0.12);
            opacity: 1;
        }
        .tsh-group-label {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            min-width: 0;
            flex: 1;
        }
        .tsh-group-name {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .tsh-group-right {
            display: inline-flex;
            align-items: center;
            gap: 3px;
            flex-shrink: 0;
        }
        .tsh-group-count {
            min-width: 16px;
            text-align: right;
            opacity: 0.8;
        }
        .tsh-group-btn {
            border: 1px solid transparent;
            background: transparent;
            color: inherit;
            height: 20px;
            min-width: 20px;
            padding: 0 5px;
            border-radius: 5px;
            font-size: 11px;
            line-height: 1;
            cursor: pointer;
            opacity: 0.72;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            transition: background 0.12s ease, opacity 0.12s ease, border-color 0.12s ease, color 0.12s ease;
        }
        .tsh-group-btn:hover {
            background: rgba(128,128,128,0.2);
            opacity: 1;
        }
        .tsh-group-btn.active {
            background: #345c88;
            border-color: #4672a3;
            color: #eef4fb;
            opacity: 1;
            font-weight: 600;
        }
        .tsh-group-star-btn,
        .tsh-group-del-btn {
            opacity: 0;
        }
        .tsh-group-hdr:hover .tsh-group-star-btn,
        .tsh-group-hdr:hover .tsh-group-del-btn {
            opacity: 0.72;
        }
        .tsh-group-hdr:hover .tsh-group-star-btn:hover {
            opacity: 1;
            color: #eab308;
        }
        .tsh-group-hdr.confirming .tsh-group-del-btn,
        .tsh-group-hdr:hover .tsh-group-del-btn:hover {
            opacity: 1;
            color: #f87171;
            background: rgba(239, 68, 68, 0.16);
        }
        .tsh-edit-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            padding: 5px 7px;
            margin: 3px 0 5px;
            border-radius: 6px;
            background: rgba(74, 120, 171, 0.12);
            border: 1px solid rgba(74, 120, 171, 0.28);
            font-size: 11px;
            user-select: none;
        }
        .tsh-select-all {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            margin: 0;
            cursor: pointer;
            font-weight: 500;
            white-space: nowrap;
        }
        .tsh-edit-bar-actions {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            flex-shrink: 0;
        }
        .tsh-bar-btn {
            border: 1px solid var(--bs-border-color, rgba(128,128,128,0.3));
            background: transparent;
            color: inherit;
            height: 21px;
            padding: 0 7px;
            border-radius: 5px;
            font-size: 10.5px;
            font-weight: 600;
            line-height: 1;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            white-space: nowrap;
            transition: background 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
        }
        .tsh-bar-btn:hover:not(:disabled) {
            background: rgba(128,128,128,0.18);
        }
        .tsh-bar-btn:disabled {
            opacity: 0.38;
            cursor: not-allowed;
        }
        .tsh-bar-btn.danger {
            border-color: rgba(239, 68, 68, 0.45);
            color: #f87171;
            background: rgba(239, 68, 68, 0.08);
        }
        .tsh-bar-btn.danger:hover:not(:disabled) {
            background: rgba(239, 68, 68, 0.2);
            border-color: rgba(239, 68, 68, 0.7);
        }
        .tsh-bar-btn.danger-solid {
            border-color: #dc2626;
            background: #dc2626;
            color: #fff;
        }
        .tsh-bar-btn.danger-solid:hover {
            background: #b91c1c;
            border-color: #b91c1c;
        }
        .tsh-confirm-bar {
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 7px 8px;
            margin: 3px 0 6px;
            border-radius: 6px;
            background: rgba(239, 68, 68, 0.12);
            border: 1px solid rgba(239, 68, 68, 0.36);
            font-size: 11px;
            user-select: none;
        }
        .tsh-confirm-text {
            line-height: 1.38;
            word-break: break-word;
        }
        .tsh-confirm-actions {
            display: flex;
            justify-content: flex-end;
            gap: 6px;
        }
        .tsh-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 6px 8px;
            margin: 4px 0;
            border-radius: 7px;
            border: 1px solid rgba(128,128,128,0.16);
            background: rgba(128,128,128,0.045);
            box-shadow: 0 1px 0 rgba(0,0,0,0.06);
            cursor: pointer;
            gap: 6px;
            transition: background 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
        }
        .tsh-item:hover {
            background: rgba(128,128,128,0.14);
            border-color: rgba(128,128,128,0.32);
        }
        .tsh-item.reordering {
            cursor: pointer;
            border-style: dashed;
            border-color: rgba(128,128,128,0.36);
            background: rgba(128,128,128,0.06);
        }
        .tsh-item.reordering:hover {
            background: rgba(128,128,128,0.12);
            border-color: rgba(128,128,128,0.42);
        }
        .tsh-item.reordering.selected {
            border-style: solid;
            border-color: rgba(59, 130, 246, 0.58);
            background: rgba(59, 130, 246, 0.12);
        }
        .tsh-item.reordering.selected:hover {
            border-color: rgba(59, 130, 246, 0.75);
            background: rgba(59, 130, 246, 0.16);
        }
        .tsh-item.reordering .tsh-item-sub {
            user-select: none;
            cursor: pointer;
        }
        .tsh-item.dragging {
            opacity: 0.35;
        }
        .tsh-item.drop-before {
            box-shadow: 0 -2px 0 0 #4d7bb0;
        }
        .tsh-item.drop-after {
            box-shadow: 0 2px 0 0 #4d7bb0;
        }
        .tsh-item-check {
            width: 14px;
            height: 14px;
            margin: 0;
            cursor: pointer;
            flex-shrink: 0;
            accent-color: var(--bs-primary, #3b82f6);
        }
        .tsh-drag-handle {
            font-size: 12px;
            opacity: 0.58;
            cursor: grab;
            flex-shrink: 0;
            line-height: 1;
            user-select: none;
            padding: 2px 2px;
        }
        .tsh-drag-handle:active {
            cursor: grabbing;
        }
        .tsh-item-main {
            min-width: 0;
            flex: 1;
        }
        .tsh-item-name-row {
            display: flex;
            align-items: center;
            gap: 4px;
            min-width: 0;
        }
        .tsh-pinned-star {
            border: none;
            background: transparent;
            padding: 0;
            margin: 0;
            color: #eab308;
            font-size: 12px;
            line-height: 1;
            cursor: pointer;
            flex-shrink: 0;
            opacity: 0.92;
            transition: transform 0.1s ease, opacity 0.12s ease;
        }
        .tsh-pinned-star:hover {
            opacity: 1;
            transform: scale(1.15);
        }
        .tsh-star-btn:hover {
            color: #eab308;
        }
        .tsh-item-name {
            font-size: 12.5px;
            font-weight: 500;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            user-select: none;
            min-width: 0;
        }
        .tsh-item-sub {
            font-size: 10.5px;
            opacity: 0.68;
            font-family: monospace;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            user-select: text;
            cursor: copy;
            display: inline-flex;
            align-items: center;
            gap: 5px;
            max-width: 100%;
        }
        .tsh-item-sub:hover {
            opacity: 0.95;
        }
        .tsh-copied-pill {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            font-size: 9.5px;
            font-weight: 600;
            color: #34d399;
            flex-shrink: 0;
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
        .tsh-badge.scr {
            background: rgba(168,85,247,0.18);
            color: #c084fc;
        }
        .tsh-badge.socks {
            background: rgba(14,165,233,0.18);
            color: #38bdf8;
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
                <div *ngIf="!treeNodes.length" class="text-center text-muted small py-4 px-2">
                    {{ t('emptyHint1') }}<br />
                    <strong>＋</strong> {{ t('emptyHint2') }} <strong>⤓</strong> {{ t('emptyHint3') }}
                </div>

                <ng-container *ngFor="let node of treeNodes">
                    <ng-container *ngTemplateOutlet="groupNodeTpl; context: { $implicit: node }"></ng-container>
                </ng-container>

                <ng-template #groupNodeTpl let-node>
                    <div class="mb-1">
                        <div
                            class="tsh-group-hdr"
                            [class.editing]="isNodeEditing(node)"
                            [class.confirming]="confirmDeleteNodeKey === node.key"
                            [title]="node.fullPath || node.name"
                            (click)="toggleGroup(node)"
                        >
                            <span class="tsh-group-label">
                                <span>{{ node.collapsed ? '▸' : '▾' }}</span>
                                <button
                                    *ngIf="node.key !== '__ungrouped__' && isGroupStarred(node.key)"
                                    type="button"
                                    class="tsh-pinned-star"
                                    [title]="t('unstarGroup')"
                                    (click)="$event.stopPropagation(); toggleGroupStar(node)"
                                >★</button>
                                <span class="tsh-group-name">{{ node.name }}</span>
                            </span>
                            <span class="tsh-group-right" (click)="$event.stopPropagation()">
                                <ng-container *ngIf="isNodeEditing(node); else groupNormalActions">
                                    <button
                                        type="button"
                                        class="tsh-group-btn active"
                                        [title]="t('doneGroupOrder')"
                                        (click)="stopGroupEdit()"
                                    >✓</button>
                                </ng-container>
                                <ng-template #groupNormalActions>
                                    <button
                                        *ngIf="node.key !== '__ungrouped__' && !isGroupStarred(node.key)"
                                        type="button"
                                        class="tsh-group-btn tsh-group-star-btn"
                                        [title]="t('starGroup')"
                                        (click)="toggleGroupStar(node)"
                                    >☆</button>
                                    <button
                                        *ngIf="!searchText.trim() && node.groupId && node.profiles.length > 0"
                                        type="button"
                                        class="tsh-group-btn"
                                        [title]="t('editGroupOrder')"
                                        (click)="startGroupEdit(node)"
                                    >✎</button>
                                    <button
                                        *ngIf="!searchText.trim() && node.key !== '__ungrouped__' && node.totalCount > 0"
                                        type="button"
                                        class="tsh-group-btn tsh-group-del-btn"
                                        [title]="t('deleteFolderTree')"
                                        (click)="requestDeleteFolder(node)"
                                    >✕</button>
                                    <span class="tsh-group-count">{{ node.totalCount }}</span>
                                </ng-template>
                            </span>
                        </div>

                        <div
                            class="tsh-confirm-bar"
                            *ngIf="confirmDeleteNodeKey === node.key"
                            (click)="$event.stopPropagation()"
                        >
                            <div class="tsh-confirm-text">
                                {{ t('confirmFolderDeletePrefix') }}<strong>{{ node.name }}</strong>{{ t('confirmFolderDeleteMid') }}<strong>{{ node.totalCount }}</strong>{{ t('confirmFolderDeleteSuffix') }}
                            </div>
                            <div class="tsh-confirm-actions">
                                <button type="button" class="tsh-bar-btn" (click)="cancelDeleteFolder()">{{ t('cancel') }}</button>
                                <button type="button" class="tsh-bar-btn danger-solid" (click)="confirmDeleteFolder(node)">{{ t('confirmDelete') }}</button>
                            </div>
                        </div>

                        <div *ngIf="!node.collapsed" [class.tsh-nested-branch]="node.depth > 0 || node.children.length > 0">
                            <ng-container *ngFor="let child of node.children">
                                <ng-container *ngTemplateOutlet="groupNodeTpl; context: { $implicit: child }"></ng-container>
                            </ng-container>

                            <ng-container *ngIf="isNodeEditing(node)">
                                <div
                                    class="tsh-confirm-bar"
                                    *ngIf="confirmBatchDelete && getSelectedCount(node) > 0; else groupEditBarTpl"
                                    (click)="$event.stopPropagation()"
                                >
                                    <div class="tsh-confirm-text">
                                        {{ t('confirmBatchDeletePrefix') }}<strong>{{ getSelectedCount(node) }}</strong>{{ t('confirmBatchDeleteSuffix') }}
                                    </div>
                                    <div class="tsh-confirm-actions">
                                        <button type="button" class="tsh-bar-btn" (click)="confirmBatchDelete = false">{{ t('cancel') }}</button>
                                        <button type="button" class="tsh-bar-btn danger-solid" (click)="confirmDeleteSelected(node)">{{ t('confirmDelete') }}</button>
                                    </div>
                                </div>

                                <ng-template #groupEditBarTpl>
                                    <div class="tsh-edit-bar" (click)="$event.stopPropagation()">
                                        <label class="tsh-select-all">
                                            <input
                                                type="checkbox"
                                                class="tsh-item-check"
                                                [checked]="isAllSelected(node)"
                                                [indeterminate]="getSelectedCount(node) > 0 && !isAllSelected(node)"
                                                (change)="toggleSelectAll(node)"
                                            />
                                            <span>{{ getSelectedCount(node) > 0 ? (getSelectedCount(node) + '/' + node.profiles.length) : t('selectAll') }}</span>
                                        </label>

                                        <div class="tsh-edit-bar-actions">
                                            <button
                                                *ngIf="node.groupId && hasCustomOrder(node.groupId)"
                                                type="button"
                                                class="tsh-bar-btn"
                                                [title]="t('resetGroupOrder')"
                                                (click)="resetGroupOrder(node.groupId)"
                                            >A-Z</button>
                                            <button
                                                type="button"
                                                class="tsh-bar-btn danger"
                                                [disabled]="getSelectedCount(node) === 0"
                                                (click)="requestBatchDelete(node)"
                                            >{{ t('delete') }}<ng-container *ngIf="getSelectedCount(node) > 0"> ({{ getSelectedCount(node) }})</ng-container></button>
                                        </div>
                                    </div>
                                </ng-template>
                            </ng-container>

                            <div
                                class="tsh-item"
                                *ngFor="let p of node.profiles; let idx = index"
                                [class.reordering]="isNodeEditing(node)"
                                [class.selected]="isNodeEditing(node) && isProfileSelected(p)"
                                [class.dragging]="node.groupId && dragGroupId === node.groupId && dragIndex === idx"
                                [class.drop-before]="node.groupId && dragGroupId === node.groupId && dragOverIndex === idx && dragIndex !== null && dragIndex > idx"
                                [class.drop-after]="node.groupId && dragGroupId === node.groupId && dragOverIndex === idx && dragIndex !== null && dragIndex < idx"
                                [attr.draggable]="isNodeEditing(node) ? 'true' : null"
                                (click)="isNodeEditing(node) ? onToggleSelect($event, node, idx, p) : null"
                                (dragstart)="onItemDragStart($event, node, idx, p)"
                                (dragover)="onItemDragOver($event, node, idx, p)"
                                (dragleave)="onItemDragLeave(node, idx)"
                                (drop)="onItemDrop($event, node, idx, p)"
                                (dragend)="onItemDragEnd()"
                                (dblclick)="isNodeEditing(node) ? null : connect(p)"
                                [title]="isNodeEditing(node) ? t('dragToReorder') : ((p.options?.user || 'root') + '@' + (p.options?.host || '') + ' (' + t('dblClickConnect') + ')')"
                            >
                                <input
                                    *ngIf="isNodeEditing(node)"
                                    type="checkbox"
                                    class="tsh-item-check"
                                    [checked]="isProfileSelected(p)"
                                    (click)="$event.stopPropagation(); onToggleSelect($event, node, idx, p)"
                                    (dblclick)="$event.stopPropagation()"
                                />

                                <div class="tsh-item-main">
                                    <div class="tsh-item-name-row">
                                        <button
                                            *ngIf="isStarred(p.id)"
                                            type="button"
                                            class="tsh-pinned-star"
                                            [title]="t('unstarSession')"
                                            (click)="$event.stopPropagation(); toggleStar(p)"
                                            (dblclick)="$event.stopPropagation()"
                                        >★</button>
                                        <div class="tsh-item-name">{{ p.name }}</div>
                                    </div>
                                    <div
                                        class="tsh-item-sub"
                                        [title]="isNodeEditing(node) ? '' : t('copyAddrTip')"
                                        (click)="onAddressClick($event, p)"
                                        (contextmenu)="onAddressContextMenu($event, p)"
                                        (dblclick)="$event.stopPropagation()"
                                    >
                                        <span class="text-truncate">{{ p.options?.user || 'root' }}@{{ p.options?.host }}</span>
                                        <span class="tsh-copied-pill" *ngIf="copiedProfileKey === getProfileCopyKey(p)">✓ {{ t('copied') }}</span>
                                    </div>
                                </div>

                                <span
                                    *ngIf="isNodeEditing(node)"
                                    class="tsh-drag-handle"
                                    [title]="t('dragToReorder')"
                                    (click)="$event.stopPropagation()"
                                >⋮⋮</span>

                                <div class="tsh-badges" *ngIf="!isNodeEditing(node)">
                                    <span class="tsh-badge" *ngIf="getKeepAliveBadge(p.id) as ka">{{ ka }}</span>
                                    <span class="tsh-badge log" *ngIf="getLogMode(p.id) === 'enabled'">LOG</span>
                                    <span class="tsh-badge log-off" *ngIf="getLogMode(p.id) === 'disabled'">NO LOG</span>
                                    <span class="tsh-badge socks" *ngIf="p.options?.socksProxyHost">SOCKS</span>
                                    <span class="tsh-badge scr" *ngIf="p.options?.scripts?.length">
                                        SCR {{ p.options.scripts.length }}
                                    </span>
                                    <span class="tsh-badge pf" *ngIf="p.options?.forwardedPorts?.length">
                                        PF {{ p.options.forwardedPorts.length }}
                                    </span>
                                </div>

                                <div class="tsh-actions" *ngIf="!isNodeEditing(node)">
                                    <button
                                        *ngIf="!isStarred(p.id)"
                                        type="button"
                                        class="tsh-icon-btn tsh-star-btn"
                                        [title]="t('starSession')"
                                        (click)="$event.stopPropagation(); toggleStar(p)"
                                        (dblclick)="$event.stopPropagation()"
                                    >☆</button>
                                    <button type="button" class="tsh-icon-btn" [title]="t('edit')" (click)="$event.stopPropagation(); openEditor(p)">✎</button>
                                    <button type="button" class="tsh-icon-btn" [title]="t('clone')" (click)="$event.stopPropagation(); cloneProfile(p)">⧉</button>
                                    <button type="button" class="tsh-icon-btn" [title]="t('delete')" (click)="$event.stopPropagation(); deleteProfile(p)">✕</button>
                                </div>
                            </div>
                        </div>
                    </div>
                </ng-template>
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

    treeNodes: GroupTreeNode[] = []
    totalCount = 0
    editingGroupId: string | null = null
    dragGroupId: string | null = null
    dragIndex: number | null = null
    dragProfileId: string | null = null
    dragOverIndex: number | null = null
    confirmBatchDelete = false
    confirmDeleteNodeKey: string | null = null

    copiedProfileKey: string | null = null

    private selectedProfileIds = new Set<string>()
    private lastSelectedIndex: number | null = null
    private expandedMap = new Set<string>()
    private starredSet = new Set<string>()
    private starredGroupSet = new Set<string>()
    private copiedTimer: ReturnType<typeof setTimeout> | null = null
    private hideTimer: ReturnType<typeof setTimeout> | null = null
    private resizing = false
    private configSub: Subscription | null = null
    private keydownCaptureHandler: ((ev: KeyboardEvent) => void) | null = null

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

        this.keydownCaptureHandler = (ev: KeyboardEvent) => this.onGlobalKeyDownCapture(ev)
        window.addEventListener('keydown', this.keydownCaptureHandler, true)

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
        if (this.copiedTimer) clearTimeout(this.copiedTimer)
        if (this.keydownCaptureHandler) {
            window.removeEventListener('keydown', this.keydownCaptureHandler, true)
            this.keydownCaptureHandler = null
        }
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

    isNodeEditing(node: GroupTreeNode): boolean {
        return Boolean(node?.groupId && this.editingGroupId === node.groupId)
    }

    rebuildTree(): void {
        const hubCfg = getSessionHubConfig(this.config)
        this.starredSet = new Set(hubCfg.starredProfiles || [])
        this.starredGroupSet = new Set(hubCfg.starredGroups || [])

        const allProfiles = (this.config.store.profiles || []).filter((p: any) => p.type === 'ssh')
        const groups = this.config.store.groups || []
        const groupMap = new Map<string, string>()
        for (const g of groups) {
            if (g?.id) {
                const normalized = normalizeGroupPath(g.name || '')
                groupMap.set(g.id, normalized || g.name || this.t('unnamedGroup'))
            }
        }

        const q = this.searchText.trim().toLowerCase()
        if (q) {
            if (this.editingGroupId) this.stopGroupEdit()
            if (this.confirmDeleteNodeKey) this.confirmDeleteNodeKey = null
        }

        const filtered = allProfiles.filter((p: any) => {
            if (!q) return true
            const gName = (p.group ? groupMap.get(p.group) : '') || ''
            return (p.name || '').toLowerCase().includes(q)
                || (p.options?.host || '').toLowerCase().includes(q)
                || (p.options?.user || '').toLowerCase().includes(q)
                || gName.toLowerCase().includes(q)
        })

        this.totalCount = allProfiles.length

        const rootNodesMap = new Map<string, GroupTreeNode>()
        const allGroupIdsPresent = new Set<string>()
        const allNodeKeysPresent = new Set<string>()
        let ungroupedNode: GroupTreeNode | null = null

        const addUngrouped = (p: any) => {
            if (!ungroupedNode) {
                ungroupedNode = {
                    key: '__ungrouped__',
                    name: this.t('ungrouped'),
                    fullPath: this.t('ungrouped'),
                    groupId: '__ungrouped__',
                    depth: 0,
                    collapsed: q ? false : !this.expandedMap.has('__ungrouped__'),
                    profiles: [],
                    children: [],
                    totalCount: 0,
                }
            }
            ungroupedNode.profiles.push(p)
            allGroupIdsPresent.add('__ungrouped__')
            allNodeKeysPresent.add('__ungrouped__')
        }

        for (const p of filtered) {
            const rawGId = p.group && groupMap.has(p.group) ? p.group : '__ungrouped__'
            if (rawGId === '__ungrouped__') {
                addUngrouped(p)
                continue
            }

            const fullGroupName = groupMap.get(rawGId) || this.t('unnamedGroup')
            const segments = splitGroupPath(fullGroupName)
            while (segments.length > 0 && segments[0].toLowerCase() === 'xshell') {
                segments.shift()
            }
            if (segments.length === 0) {
                addUngrouped(p)
                continue
            }
            const pathParts = segments

            let currentMap = rootNodesMap
            let parentKey = 'path:'
            let parentPath = ''
            let leafNode: GroupTreeNode | null = null

            for (let depth = 0; depth < pathParts.length; depth++) {
                const seg = pathParts[depth]
                const segLower = seg.toLowerCase()
                const nodeKey = `${parentKey}/${segLower}`
                const nodeFullPath = parentPath ? `${parentPath} / ${seg}` : seg

                let node = currentMap.get(segLower)
                if (!node) {
                    node = {
                        key: nodeKey,
                        name: seg,
                        fullPath: nodeFullPath,
                        groupId: null,
                        depth,
                        collapsed: q ? false : !this.expandedMap.has(nodeKey),
                        profiles: [],
                        children: [],
                        totalCount: 0,
                    }
                    currentMap.set(segLower, node)
                    allNodeKeysPresent.add(nodeKey)
                }

                if (depth === pathParts.length - 1) {
                    leafNode = node
                } else {
                    const childMap = ((node as any).__childMap ||= new Map<string, GroupTreeNode>())
                    currentMap = childMap
                    parentKey = nodeKey
                    parentPath = nodeFullPath
                }
            }

            if (leafNode) {
                if (!leafNode.groupId) {
                    leafNode.groupId = rawGId
                }
                allGroupIdsPresent.add(leafNode.groupId)
                leafNode.profiles.push(p)
            }
        }

        const sortGroupNodes = (nodes: GroupTreeNode[]): GroupTreeNode[] => {
            return nodes.sort((a, b) => {
                const sa = this.isGroupStarred(a.key) ? 0 : 1
                const sb = this.isGroupStarred(b.key) ? 0 : 1
                if (sa !== sb) return sa - sb
                return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
            })
        }

        let activeEditingNode: GroupTreeNode | null = null
        const finalizeNode = (node: GroupTreeNode): GroupTreeNode => {
            const childMap: Map<string, GroupTreeNode> | undefined = (node as any).__childMap
            if (childMap) {
                node.children = sortGroupNodes(
                    Array.from(childMap.values()).map(child => finalizeNode(child)),
                )
                delete (node as any).__childMap
            }
            const customOrder = node.groupId ? hubCfg.groupProfileOrder?.[node.groupId] : undefined
            node.profiles = this.sortBucketProfiles(node.profiles, customOrder)
            node.totalCount = node.profiles.length + node.children.reduce((acc, c) => acc + c.totalCount, 0)
            if (this.editingGroupId && node.groupId === this.editingGroupId) {
                activeEditingNode = node
            }
            return node
        }

        const roots = sortGroupNodes(
            Array.from(rootNodesMap.values()).map(node => finalizeNode(node)),
        )

        if (ungroupedNode) {
            roots.push(finalizeNode(ungroupedNode))
        }

        this.treeNodes = roots

        if (this.editingGroupId && !allGroupIdsPresent.has(this.editingGroupId)) {
            this.stopGroupEdit()
        } else if (activeEditingNode) {
            const validIds = new Set<string>(
                (activeEditingNode as GroupTreeNode).profiles.map(p => p?.id).filter(Boolean),
            )
            for (const id of Array.from(this.selectedProfileIds)) {
                if (!validIds.has(id)) this.selectedProfileIds.delete(id)
            }
            if (this.selectedProfileIds.size === 0) {
                this.confirmBatchDelete = false
            }
        }

        if (this.confirmDeleteNodeKey && !allNodeKeysPresent.has(this.confirmDeleteNodeKey)) {
            this.confirmDeleteNodeKey = null
        }
    }

    private compareNatural(a: any, b: any): number {
        const nameCmp = (a?.name || '').localeCompare(b?.name || '', undefined, {
            numeric: true,
            sensitivity: 'base',
        })
        if (nameCmp !== 0) return nameCmp
        const hostCmp = (a?.options?.host || '').localeCompare(b?.options?.host || '', undefined, {
            numeric: true,
            sensitivity: 'base',
        })
        if (hostCmp !== 0) return hostCmp
        return (a?.id || '').localeCompare(b?.id || '')
    }

    private sortBucketProfiles(profiles: any[], customOrder?: string[]): any[] {
        const orderMap = new Map<string, number>()
        if (Array.isArray(customOrder)) {
            customOrder.forEach((id, idx) => {
                if (id && !orderMap.has(id)) orderMap.set(id, idx)
            })
        }

        const sortPartition = (items: any[]): any[] => {
            return items.slice().sort((a, b) => {
                const idxA = a?.id && orderMap.has(a.id) ? orderMap.get(a.id)! : -1
                const idxB = b?.id && orderMap.has(b.id) ? orderMap.get(b.id)! : -1
                if (idxA >= 0 && idxB >= 0) return idxA - idxB
                if (idxA >= 0) return -1
                if (idxB >= 0) return 1
                return this.compareNatural(a, b)
            })
        }

        const starred: any[] = []
        const unstarred: any[] = []
        for (const p of profiles) {
            if (this.isStarred(p?.id)) starred.push(p)
            else unstarred.push(p)
        }
        return [...sortPartition(starred), ...sortPartition(unstarred)]
    }

    isStarred(profileId?: string): boolean {
        return Boolean(profileId && this.starredSet.has(profileId))
    }

    isGroupStarred(nodeKey?: string): boolean {
        return Boolean(nodeKey && this.starredGroupSet.has(nodeKey))
    }

    async toggleGroupStar(node: GroupTreeNode): Promise<void> {
        if (!node?.key || node.key === '__ungrouped__') return
        const hubCfg = getSessionHubConfig(this.config)
        const current = Array.isArray(hubCfg.starredGroups) ? hubCfg.starredGroups : []
        if (current.includes(node.key)) {
            hubCfg.starredGroups = current.filter(item => item !== node.key)
        } else {
            hubCfg.starredGroups = [...current, node.key]
        }
        await this.config.save()
        this.rebuildTree()
        this.cdr.detectChanges()
    }

    getProfileCopyKey(profile: any): string {
        return profile?.id || `${profile?.options?.user || 'root'}@${profile?.options?.host || ''}`
    }

    private copyToClipboard(text: string): boolean {
        if (!text) return false
        try {
            const electron = (window as any).require?.('electron')
            if (electron?.clipboard?.writeText) {
                electron.clipboard.writeText(text)
                return true
            }
        } catch {}
        try {
            if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(text).catch(() => {})
                return true
            }
        } catch {}
        try {
            const ta = document.createElement('textarea')
            ta.value = text
            ta.style.position = 'fixed'
            ta.style.opacity = '0'
            document.body.appendChild(ta)
            ta.select()
            const ok = document.execCommand('copy')
            document.body.removeChild(ta)
            return ok
        } catch {
            return false
        }
    }

    private flashCopied(profile: any): void {
        this.copiedProfileKey = this.getProfileCopyKey(profile)
        if (this.copiedTimer) clearTimeout(this.copiedTimer)
        this.copiedTimer = setTimeout(() => {
            this.copiedProfileKey = null
            this.cdr.detectChanges()
        }, 1200)
        this.cdr.detectChanges()
    }

    private getSidebarSelectedText(): string {
        const sel = window.getSelection()
        if (!sel || sel.isCollapsed) return ''
        const text = sel.toString().trim()
        if (!text) return ''
        const anchorEl = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement
        const focusEl = sel.focusNode instanceof Element ? sel.focusNode : sel.focusNode?.parentElement
        if (anchorEl?.closest('.tsh-panel') || focusEl?.closest('.tsh-panel')) {
            return text
        }
        return ''
    }

    private onGlobalKeyDownCapture(ev: KeyboardEvent): void {
        if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.key.toLowerCase() !== 'c') return
        const selected = this.getSidebarSelectedText()
        if (!selected) return
        ev.preventDefault()
        ev.stopPropagation()
        ev.stopImmediatePropagation()
        this.copyToClipboard(selected)
    }

    onAddressClick(ev: MouseEvent, profile: any): void {
        if (this.editingGroupId) return
        ev.stopPropagation()
        // If user just drag-selected text, keep the selection intact without overwriting it.
        const selected = this.getSidebarSelectedText()
        if (selected) return
        const host = (profile?.options?.host || '').trim()
        if (host && this.copyToClipboard(host)) {
            this.flashCopied(profile)
        }
    }

    onAddressContextMenu(ev: MouseEvent, profile: any): void {
        if (this.editingGroupId) return
        ev.preventDefault()
        ev.stopPropagation()
        const selected = this.getSidebarSelectedText()
        const toCopy = selected || (profile?.options?.host || '').trim()
        if (toCopy && this.copyToClipboard(toCopy)) {
            this.flashCopied(profile)
        }
    }

    hasCustomOrder(groupId: string): boolean {
        const hubCfg = getSessionHubConfig(this.config)
        const order = hubCfg.groupProfileOrder?.[groupId]
        return Array.isArray(order) && order.length > 0
    }

    private ensureProfileId(profile: any): string {
        if (!profile.id) {
            profile.id = generateId('ssh:hub')
        }
        return profile.id
    }

    async toggleStar(profile: any): Promise<void> {
        const id = this.ensureProfileId(profile)
        const hubCfg = getSessionHubConfig(this.config)
        const current = Array.isArray(hubCfg.starredProfiles) ? hubCfg.starredProfiles : []
        if (current.includes(id)) {
            hubCfg.starredProfiles = current.filter(item => item !== id)
        } else {
            hubCfg.starredProfiles = [...current, id]
        }
        await this.config.save()
        this.rebuildTree()
        this.cdr.detectChanges()
    }

    startGroupEdit(node: GroupTreeNode): void {
        if (this.searchText.trim() || !node.groupId) return
        this.editingGroupId = node.groupId
        this.confirmDeleteNodeKey = null
        this.confirmBatchDelete = false
        this.selectedProfileIds.clear()
        this.lastSelectedIndex = null
        node.collapsed = false
        this.expandedMap.add(node.key)
        this.resetDragState()
        this.cdr.detectChanges()
    }

    stopGroupEdit(): void {
        this.editingGroupId = null
        this.confirmBatchDelete = false
        this.selectedProfileIds.clear()
        this.lastSelectedIndex = null
        this.resetDragState()
        this.cdr.detectChanges()
    }

    isProfileSelected(profile: any): boolean {
        const id = profile?.id
        return Boolean(id && this.selectedProfileIds.has(id))
    }

    getSelectedCount(node: GroupTreeNode): number {
        let count = 0
        for (const p of node.profiles) {
            if (p?.id && this.selectedProfileIds.has(p.id)) count++
        }
        return count
    }

    isAllSelected(node: GroupTreeNode): boolean {
        return node.profiles.length > 0 && this.getSelectedCount(node) === node.profiles.length
    }

    onToggleSelect(ev: MouseEvent, node: GroupTreeNode, idx: number, profile: any): void {
        if (!this.isNodeEditing(node)) return
        const id = this.ensureProfileId(profile)
        const willSelect = !this.selectedProfileIds.has(id)

        if (
            ev.shiftKey
            && this.lastSelectedIndex !== null
            && this.lastSelectedIndex >= 0
            && this.lastSelectedIndex < node.profiles.length
        ) {
            const start = Math.min(this.lastSelectedIndex, idx)
            const end = Math.max(this.lastSelectedIndex, idx)
            for (let i = start; i <= end; i++) {
                const pid = this.ensureProfileId(node.profiles[i])
                if (willSelect) this.selectedProfileIds.add(pid)
                else this.selectedProfileIds.delete(pid)
            }
        } else {
            if (willSelect) this.selectedProfileIds.add(id)
            else this.selectedProfileIds.delete(id)
        }

        this.lastSelectedIndex = idx
        this.confirmBatchDelete = false
        this.cdr.detectChanges()
    }

    toggleSelectAll(node: GroupTreeNode): void {
        if (!this.isNodeEditing(node)) return
        if (this.isAllSelected(node)) {
            this.selectedProfileIds.clear()
        } else {
            for (const p of node.profiles) {
                this.selectedProfileIds.add(this.ensureProfileId(p))
            }
        }
        this.lastSelectedIndex = null
        this.confirmBatchDelete = false
        this.cdr.detectChanges()
    }

    requestBatchDelete(node: GroupTreeNode): void {
        if (!this.isNodeEditing(node) || this.getSelectedCount(node) === 0) return
        this.confirmDeleteNodeKey = null
        this.confirmBatchDelete = true
        this.cdr.detectChanges()
    }

    async confirmDeleteSelected(node: GroupTreeNode): Promise<void> {
        if (!this.isNodeEditing(node)) return
        const targets = node.profiles.filter(p => p?.id && this.selectedProfileIds.has(p.id))
        if (!targets.length) {
            this.confirmBatchDelete = false
            return
        }

        const extraGroupIds = new Set<string>()
        if (node.groupId && node.groupId !== '__ungrouped__') {
            extraGroupIds.add(node.groupId)
        }
        const emptiedLeafKeys = targets.length === node.profiles.length && node.children.length === 0
            ? new Set<string>([node.key])
            : undefined

        this.confirmBatchDelete = false
        await this.deleteProfilesBatch(targets, {
            pruneEmptyGroups: true,
            extraGroupIds,
            removedStarredGroupKeys: emptiedLeafKeys,
        })
    }

    requestDeleteFolder(node: GroupTreeNode): void {
        if (this.searchText.trim() || !node?.key || node.key === '__ungrouped__' || node.totalCount <= 0) return
        this.confirmBatchDelete = false
        this.confirmDeleteNodeKey = this.confirmDeleteNodeKey === node.key ? null : node.key
        this.cdr.detectChanges()
    }

    cancelDeleteFolder(): void {
        this.confirmDeleteNodeKey = null
        this.cdr.detectChanges()
    }

    private collectSubtreeData(node: GroupTreeNode): {
        profiles: any[]
        groupIds: Set<string>
        nodeKeys: Set<string>
    } {
        const profiles: any[] = []
        const groupIds = new Set<string>()
        const nodeKeys = new Set<string>()

        const walk = (n: GroupTreeNode) => {
            nodeKeys.add(n.key)
            if (n.groupId && n.groupId !== '__ungrouped__') {
                groupIds.add(n.groupId)
            }
            for (const p of n.profiles) {
                profiles.push(p)
                if (p?.group) groupIds.add(p.group)
            }
            for (const child of n.children) {
                walk(child)
            }
        }

        walk(node)
        return { profiles, groupIds, nodeKeys }
    }

    async confirmDeleteFolder(node: GroupTreeNode): Promise<void> {
        if (!node?.key || node.key === '__ungrouped__') return
        const { profiles, groupIds, nodeKeys } = this.collectSubtreeData(node)
        this.confirmDeleteNodeKey = null
        if (this.editingGroupId && groupIds.has(this.editingGroupId)) {
            this.stopGroupEdit()
        }
        await this.deleteProfilesBatch(profiles, {
            pruneEmptyGroups: true,
            extraGroupIds: groupIds,
            removedStarredGroupKeys: nodeKeys,
            removedSubtreePrefix: `${node.key}/`,
        })
    }

    async resetGroupOrder(groupId: string): Promise<void> {
        const hubCfg = getSessionHubConfig(this.config)
        if (hubCfg.groupProfileOrder && groupId in hubCfg.groupProfileOrder) {
            const nextOrder = { ...hubCfg.groupProfileOrder }
            delete nextOrder[groupId]
            hubCfg.groupProfileOrder = nextOrder
            await this.config.save()
            this.rebuildTree()
            this.cdr.detectChanges()
        }
    }

    onItemDragStart(ev: DragEvent, node: GroupTreeNode, idx: number, profile: any): void {
        if (!this.isNodeEditing(node) || !node.groupId) return
        const id = this.ensureProfileId(profile)
        this.dragGroupId = node.groupId
        this.dragIndex = idx
        this.dragProfileId = id
        ev.dataTransfer?.setData('text/plain', id)
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'
    }

    onItemDragOver(ev: DragEvent, node: GroupTreeNode, idx: number, targetProfile: any): void {
        if (!node.groupId || this.editingGroupId !== node.groupId || this.dragGroupId !== node.groupId || this.dragIndex === null) {
            return
        }
        if (this.isStarred(this.dragProfileId || undefined) !== this.isStarred(targetProfile?.id)) {
            return
        }
        ev.preventDefault()
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move'
        this.dragOverIndex = idx
    }

    onItemDragLeave(node: GroupTreeNode, idx: number): void {
        if (node.groupId && this.dragGroupId === node.groupId && this.dragOverIndex === idx) {
            this.dragOverIndex = null
        }
    }

    async onItemDrop(ev: DragEvent, node: GroupTreeNode, toIdx: number, targetProfile: any): Promise<void> {
        ev.preventDefault()
        const fromIdx = this.dragIndex
        const sameGroup = Boolean(node.groupId && this.editingGroupId === node.groupId && this.dragGroupId === node.groupId)
        const samePartition = this.isStarred(this.dragProfileId || undefined) === this.isStarred(targetProfile?.id)
        this.resetDragState()

        if (!sameGroup || !node.groupId || !samePartition || fromIdx === null || fromIdx === toIdx) {
            this.cdr.detectChanges()
            return
        }
        if (fromIdx < 0 || toIdx < 0 || fromIdx >= node.profiles.length || toIdx >= node.profiles.length) {
            this.cdr.detectChanges()
            return
        }

        const ordered = node.profiles.slice()
        const [moved] = ordered.splice(fromIdx, 1)
        ordered.splice(toIdx, 0, moved)

        const ids = ordered.map(p => this.ensureProfileId(p))
        const hubCfg = getSessionHubConfig(this.config)
        hubCfg.groupProfileOrder = {
            ...(hubCfg.groupProfileOrder || {}),
            [node.groupId]: ids,
        }
        this.lastSelectedIndex = null
        await this.config.save()
        this.rebuildTree()
        this.cdr.detectChanges()
    }

    onItemDragEnd(): void {
        this.resetDragState()
        this.cdr.detectChanges()
    }

    private resetDragState(): void {
        this.dragGroupId = null
        this.dragIndex = null
        this.dragProfileId = null
        this.dragOverIndex = null
    }

    @HostListener('window:keydown.escape')
    onWindowEscape(): void {
        if (this.confirmDeleteNodeKey) {
            this.confirmDeleteNodeKey = null
            this.cdr.detectChanges()
            return
        }
        if (this.confirmBatchDelete) {
            this.confirmBatchDelete = false
            this.cdr.detectChanges()
            return
        }
        if (this.editingGroupId) {
            this.stopGroupEdit()
        }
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

    toggleGroup(node: GroupTreeNode): void {
        node.collapsed = !node.collapsed
        if (!node.collapsed) {
            this.expandedMap.add(node.key)
        } else {
            this.expandedMap.delete(node.key)
            if (node.groupId && this.editingGroupId === node.groupId) {
                this.stopGroupEdit()
            }
        }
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
        if (this.pinned || this.resizing || this.dragGroupId !== null) return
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

    private async deleteProfilesBatch(
        profilesToDelete: any[],
        opts: {
            pruneEmptyGroups?: boolean
            extraGroupIds?: Set<string>
            removedStarredGroupKeys?: Set<string>
            removedSubtreePrefix?: string
        } = {},
    ): Promise<void> {
        const allProfiles = Array.isArray(this.config.store.profiles) ? this.config.store.profiles : []
        const refSet = new Set<any>(profilesToDelete)
        const idSet = new Set<string>(profilesToDelete.map(p => p?.id).filter(Boolean))
        const affectedGroupIds = new Set<string>(opts.extraGroupIds || [])

        const deletedProfiles: any[] = []
        const keptProfiles: any[] = []

        for (const p of allProfiles) {
            const shouldDelete = refSet.has(p) || Boolean(p?.id && idSet.has(p.id))
            if (shouldDelete) {
                deletedProfiles.push(p)
                if (p?.id) idSet.add(p.id)
                if (p?.group) affectedGroupIds.add(p.group)
            } else {
                keptProfiles.push(p)
            }
        }

        if (deletedProfiles.length === 0 && !opts.pruneEmptyGroups) return

        this.config.store.profiles = keptProfiles

        const hubCfg = getSessionHubConfig(this.config)

        if (idSet.size > 0) {
            const nextKa = { ...hubCfg.profileKeepAlive }
            const nextLog = { ...hubCfg.profileLog }
            for (const id of idSet) {
                delete nextKa[id]
                delete nextLog[id]
                this.selectedProfileIds.delete(id)
            }
            hubCfg.profileKeepAlive = nextKa
            hubCfg.profileLog = nextLog

            if (Array.isArray(hubCfg.starredProfiles)) {
                hubCfg.starredProfiles = hubCfg.starredProfiles.filter(id => !idSet.has(id))
            }

            if (hubCfg.groupProfileOrder) {
                let orderChanged = false
                const nextOrders: Record<string, string[]> = {}
                for (const [gid, ids] of Object.entries(hubCfg.groupProfileOrder)) {
                    if (Array.isArray(ids)) {
                        const filteredIds = ids.filter(id => !idSet.has(id))
                        if (filteredIds.length !== ids.length) orderChanged = true
                        if (filteredIds.length > 0) nextOrders[gid] = filteredIds
                    }
                }
                if (orderChanged) {
                    hubCfg.groupProfileOrder = nextOrders
                }
            }
        }

        if (opts.pruneEmptyGroups && affectedGroupIds.size > 0 && Array.isArray(this.config.store.groups)) {
            const usedGroupIds = new Set<string>(
                keptProfiles.map((p: any) => p?.group).filter(Boolean),
            )
            const removedGroupIds = new Set<string>()
            this.config.store.groups = this.config.store.groups.filter((g: any) => {
                if (g?.id && affectedGroupIds.has(g.id) && !usedGroupIds.has(g.id)) {
                    removedGroupIds.add(g.id)
                    return false
                }
                return true
            })
            if (removedGroupIds.size > 0 && hubCfg.groupProfileOrder) {
                const nextOrders = { ...hubCfg.groupProfileOrder }
                let changed = false
                for (const gid of removedGroupIds) {
                    if (gid in nextOrders) {
                        delete nextOrders[gid]
                        changed = true
                    }
                }
                if (changed) hubCfg.groupProfileOrder = nextOrders
            }
        }

        if ((opts.removedStarredGroupKeys?.size || opts.removedSubtreePrefix) && Array.isArray(hubCfg.starredGroups)) {
            hubCfg.starredGroups = hubCfg.starredGroups.filter(key => {
                if (opts.removedStarredGroupKeys?.has(key)) return false
                if (opts.removedSubtreePrefix && key.startsWith(opts.removedSubtreePrefix)) return false
                return true
            })
        }

        const remainingEndpoints = new Set<string>()
        for (const p of keptProfiles) {
            if (p?.type === 'ssh') {
                const ep = getEndpointStorageKey(p)
                if (ep) remainingEndpoints.add(ep)
            }
        }

        for (const p of deletedProfiles) {
            const ep = getEndpointStorageKey(p)
            const sharedEndpoint = Boolean(ep && remainingEndpoints.has(ep))
            try {
                await this.passwordStore.deletePassword(p, !sharedEndpoint)
            } catch {}
        }

        this.lastSelectedIndex = null
        await this.config.save()
        this.rebuildTree()
        this.cdr.detectChanges()
    }

    async deleteProfile(profile: any): Promise<void> {
        await this.deleteProfilesBatch([profile], { pruneEmptyGroups: false })
    }
}
