/**
 * 卡片可视化组件 - 在编辑器中渲染卡片 UI
 * 
 * 使用 Obsidian 的装饰器机制在编辑器中显示卡片边界和操作按钮
 */

import { Plugin, MarkdownView, Platform } from 'obsidian';
import { CardData, CardMarker, CardWriterSettings, DEFAULT_SETTINGS } from '../types';
import { CardManager } from '../core/cardManager';

/** 卡片 UI 元素类名 */
export const CARD_CLASSES = {
	CONTAINER: 'cardinal-card-container',
	HEADER: 'cardinal-card-header',
	TITLE: 'cardinal-card-title',
	ACTIONS: 'cardinal-card-actions',
	CONTENT: 'cardinal-card-content',
	DRAG_HANDLE: 'cardinal-drag-handle',
	SELECTED: 'cardinal-card-selected',
	COMPACT: 'cardinal-card-compact',
	EXPANDED: 'cardinal-card-expanded',
	MINIMAL: 'cardinal-card-minimal',
} as const;

/**
 * 卡片视图渲染器
 */
export class CardViewRenderer {
	private plugin: Plugin;
	private settings: CardWriterSettings;
	private cardManager: CardManager;
	private selectedCards: Set<string> = new Set();

	constructor(
		plugin: Plugin,
		cardManager: CardManager,
		settings: CardWriterSettings = DEFAULT_SETTINGS,
	) {
		this.plugin = plugin;
		this.cardManager = cardManager;
		this.settings = settings;
	}

	/**
	 * 更新设置
	 */
	updateSettings(settings: CardWriterSettings): void {
		this.settings = settings;
	}

	/**
	 * 获取卡片容器样式类名
	 */
	getCardStyleClass(): string {
		switch (this.settings.cardStyle) {
			case 'compact': return CARD_CLASSES.COMPACT;
			case 'minimal': return CARD_CLASSES.MINIMAL;
			case 'expanded':
			default: return CARD_CLASSES.EXPANDED;
		}
	}

	/**
	 * 为卡片创建 HTML 元素
	 */
	createCardElement(card: CardData, index: number): HTMLElement {
		const container = document.createElement('div');
		container.className = `${CARD_CLASSES.CONTAINER} ${this.getCardStyleClass()}`;
		container.dataset.cardId = card.id;
		container.setAttribute('data-card-index', index.toString());

		if (this.selectedCards.has(card.id)) {
			container.addClass(CARD_CLASSES.SELECTED);
		}

		// 卡片头部
		const header = container.createDiv({ cls: CARD_CLASSES.HEADER });

		// 拖拽手柄
		const dragHandle = header.createSpan({ cls: CARD_CLASSES.DRAG_HANDLE });
		dragHandle.setText('⠿');
		dragHandle.setAttribute('aria-label', '拖拽排序');

		// 卡片标题
		const title = header.createSpan({ cls: CARD_CLASSES.TITLE });
		title.setText(card.title);
		title.setAttribute('aria-label', `卡片 ${index + 1}: ${card.title}`);

		// 操作按钮组
		const actions = header.createDiv({ cls: CARD_CLASSES.ACTIONS });

		// 编辑按钮
		const editBtn = actions.createEl('button', {
			cls: 'clickable-icon',
			attr: { 'aria-label': '编辑卡片' },
		});
		editBtn.innerHTML = this.getIconSVG('edit');
		editBtn.addEventListener('click', (e) => {
			e.stopPropagation();
			this.plugin.app.workspace.trigger('cardinal:edit-card', card.id);
		});

		// 删除按钮
		const deleteBtn = actions.createEl('button', {
			cls: 'clickable-icon',
			attr: { 'aria-label': '删除卡片' },
		});
		deleteBtn.innerHTML = this.getIconSVG('delete');
		deleteBtn.addEventListener('click', (e) => {
			e.stopPropagation();
			this.plugin.app.workspace.trigger('cardinal:delete-card', card.id);
		});

		// 选中按钮
		const selectBtn = actions.createEl('button', {
			cls: 'clickable-icon',
			attr: { 'aria-label': '选中/取消选中' },
		});
		selectBtn.innerHTML = this.getIconSVG('select');
		selectBtn.addEventListener('click', (e) => {
			e.stopPropagation();
			this.toggleCardSelection(card.id);
		});

		// 点击卡片整体时选中
		container.addEventListener('click', () => {
			this.plugin.app.workspace.trigger('cardinal:select-card', card.id);
		});

		return container;
	}

	/**
	 * 切换卡片选中状态
	 */
	toggleCardSelection(cardId: string): void {
		if (this.selectedCards.has(cardId)) {
			this.selectedCards.delete(cardId);
		} else {
			this.selectedCards.add(cardId);
		}
		this.plugin.app.workspace.trigger('cardinal:selection-changed', [...this.selectedCards]);
	}

	/**
	 * 获取选中的卡片 ID
	 */
	getSelectedCardIds(): string[] {
		return [...this.selectedCards];
	}

	/**
	 * 清除所有选中
	 */
	clearSelection(): void {
		this.selectedCards.clear();
		this.plugin.app.workspace.trigger('cardinal:selection-changed', []);
	}

	/**
	 * 批量选中卡片
	 */
	selectCards(ids: string[]): void {
		for (const id of ids) {
			this.selectedCards.add(id);
		}
		this.plugin.app.workspace.trigger('cardinal:selection-changed', [...this.selectedCards]);
	}

	/**
	 * 获取 SVG 图标
	 */
	private getIconSVG(type: 'edit' | 'delete' | 'select'): string {
		switch (type) {
			case 'edit':
				return '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M15.232 2.364a2 2 0 0 1 2.828 0l3.536 3.536a2 2 0 0 1 0 2.828l-1.06 1.06-6.364-6.364 1.06-1.06zM2 22l4-4 10.536-10.536 4 4L10 22H2z"/></svg>';
			case 'delete':
				return '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
			case 'select':
				return '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z"/></svg>';
		}
	}

	/**
	 * 创建 Live Preview 装饰器（CM6）
	 * 注意：实际 CM6 装饰器注册在 main.ts 中通过 viewPlugin 实现
	 * 此处提供装饰器配置描述
	 */
	getCardDecorationSpecs(): string[] {
		return [
			'%%CARD_START',
			'%%CARD_END',
			'cardinal-card',
		];
	}
}
