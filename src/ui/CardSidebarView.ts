/**
 * 卡片侧边栏视图 - 全库卡片浏览 + 拖拽插入
 *
 * 注册为 Obsidian 的右/左侧边栏 ItemView，
 * 展示所有笔记中的卡片，支持拖拽到任意编辑器中插入。
 */

import {
	ItemView,
	WorkspaceLeaf,
	setIcon,
	TFile,
	MarkdownView,
	Notice,
} from 'obsidian';
import { CardData } from '../types';
import { CardIndexService, NoteCardEntry } from '../integration/cardIndexService';
import { serializeCardToMarker } from '../parser/markdownParser';
import { CardManager } from '../core/cardManager';

/** 侧边栏视图类型标识 */
export const CARD_SIDEBAR_VIEW_TYPE = 'cardinal-card-sidebar';

/**
 * 卡片侧边栏视图
 */
export class CardSidebarView extends ItemView {
	private cardIndex: CardIndexService;
	private searchTerm = '';
	private rootEl!: HTMLElement;

	constructor(leaf: WorkspaceLeaf, cardIndex: CardIndexService) {
		super(leaf);
		this.cardIndex = cardIndex;

		// 索引变更时自动刷新
		this.cardIndex.onChange(() => {
			if (!this.searchTerm) {
				this.render();
			}
		});
	}

	getViewType(): string {
		return CARD_SIDEBAR_VIEW_TYPE;
	}

	getDisplayText(): string {
		return `卡片库 (${this.cardIndex.totalCards})`;
	}

	getIcon(): string {
		return 'layers';
	}

	async onOpen(): Promise<void> {
		this.render();
	}

	// ========== 渲染 ==========

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();

		if (this.cardIndex.isScanning) {
			this.renderLoading(contentEl);
			return;
		}

		// 容器
		this.rootEl = contentEl.createDiv({ cls: 'cardinal-sidebar' });

		// 搜索栏
		this.renderSearchBar(this.rootEl);

		// 统计信息
		this.renderStats(this.rootEl);

		// 卡片列表（按笔记分组）
		this.renderCardList(this.rootEl);
	}

	/**
	 * 重新渲染（对外暴露，供索引变更时调用）
	 */
	refresh(): void {
		// 更新标题
		this.updateTitle();
		this.render();
	}

	private updateTitle(): void {
		// 通过 leaf API 更新（间接）
		const leaf = this.leaf;
		if (leaf) {
			(leaf as any).updateHeader?.(this.getDisplayText());
		}
	}

	// ========== 加载态 ==========

	private renderLoading(container: HTMLElement): void {
		const div = container.createDiv({ cls: 'cardinal-sidebar-loading' });
		div.setText('正在扫描全库卡片...');
	}

	// ========== 搜索栏 ==========

	private renderSearchBar(container: HTMLElement): void {
		const searchDiv = container.createDiv({ cls: 'cardinal-sidebar-search' });

		const iconSpan = searchDiv.createSpan({ cls: 'cardinal-sidebar-search-icon' });
		setIcon(iconSpan, 'search');

		const input = searchDiv.createEl('input', {
			cls: 'cardinal-sidebar-search-input',
			attr: {
				type: 'text',
				placeholder: '搜索卡片标题或内容...',
				value: this.searchTerm,
			},
		});

		input.addEventListener('input', () => {
			this.searchTerm = input.value.trim().toLowerCase();
			this.renderCardList(this.rootEl);
		});
	}

	// ========== 统计 ==========

	private renderStats(container: HTMLElement): void {
		const stats = container.createDiv({ cls: 'cardinal-sidebar-stats' });
		stats.createSpan({ text: `${this.cardIndex.totalNotes} 篇笔记 · ${this.cardIndex.totalCards} 张卡片` });
	}

	// ========== 卡片列表 ==========

	private renderCardList(container: HTMLElement): void {
		// 移除旧列表
		const oldList = container.querySelector('.cardinal-sidebar-list');
		if (oldList) oldList.remove();

		const entries = this.cardIndex.getAllEntries();
		if (entries.length === 0) {
			const empty = container.createDiv({ cls: 'cardinal-sidebar-empty' });
			empty.setText('未找到卡片，请先拆分笔记');
			return;
		}

		const listEl = container.createDiv({ cls: 'cardinal-sidebar-list' });

		for (const entry of entries) {
			// 过滤匹配搜索
			const filteredCards = this.searchTerm
				? entry.cards.filter(c =>
					c.title.toLowerCase().includes(this.searchTerm) ||
					c.content.toLowerCase().includes(this.searchTerm),
				)
				: entry.cards;

			if (this.searchTerm && filteredCards.length === 0) continue;

			this.renderNoteGroup(listEl, entry, filteredCards);
		}
	}

	// ========== 笔记分组 ==========

	private renderNoteGroup(
		container: HTMLElement,
		entry: NoteCardEntry,
		cards: CardData[],
	): void {
		const group = container.createDiv({ cls: 'cardinal-sidebar-group' });

		// 笔记标题头
		const header = group.createDiv({ cls: 'cardinal-sidebar-note-header' });

		const iconSpan = header.createSpan({ cls: 'cardinal-sidebar-note-icon' });
		setIcon(iconSpan, 'file-text');

		const nameSpan = header.createSpan({ cls: 'cardinal-sidebar-note-name' });
		nameSpan.setText(entry.file.basename);

		const countBadge = header.createSpan({ cls: 'cardinal-sidebar-card-count' });
		countBadge.setText(String(entry.cards.length));

		// 点击笔记标题跳转到该笔记
		header.addEventListener('click', () => {
			this.openNote(entry.file);
		});

		// 卡片列表
		const cardsContainer = group.createDiv({ cls: 'cardinal-sidebar-cards' });
		for (const card of cards) {
			this.renderCardItem(cardsContainer, card, entry.file);
		}
	}

	// ========== 单个卡片 ==========

	private renderCardItem(
		container: HTMLElement,
		card: CardData,
		sourceFile: TFile,
	): void {
		const item = container.createDiv({
			cls: 'cardinal-sidebar-card-item',
			attr: { draggable: 'true' },
		});

		// ---- 拖拽数据 ----
		item.draggable = true;
		item.addEventListener('dragstart', (e: DragEvent) => {
			if (!e.dataTransfer) return;

			// 拖拽携带卡片标记格式
			const markerText = serializeCardToMarker(card);
			e.dataTransfer.setData('text/plain', markerText);

			// 同时携带纯内容（供不支持标记的编辑器使用）
			e.dataTransfer.setData('text/card-content', card.content);

			// 自定义拖拽效果
			e.dataTransfer.effectAllowed = 'copy';
			const dragImg = container.createDiv({ cls: 'cardinal-drag-image' });
			dragImg.setText(card.title);
			document.body.append(dragImg);
			e.dataTransfer.setDragImage(dragImg, 0, 0);
			setTimeout(() => dragImg.remove(), 0);

			// 添加拖拽中的样式
			item.addClass('cardinal-sidebar-card-dragging');
		});

		item.addEventListener('dragend', () => {
			item.removeClass('cardinal-sidebar-card-dragging');
		});

		// ---- 拖拽手柄图标 ----
		const dragHandle = item.createDiv({ cls: 'cardinal-sidebar-drag-handle' });
		setIcon(dragHandle, 'grip-vertical');

		// ---- 序号 ----
		const indexEl = item.createDiv({ cls: 'cardinal-sidebar-card-index' });
		indexEl.setText(this.getCardIndexText(sourceFile, card));

		// ---- 内容区 ----
		const body = item.createDiv({ cls: 'cardinal-sidebar-card-body' });

		const titleRow = body.createDiv({ cls: 'cardinal-sidebar-card-title-row' });

		// 标题
		const titleEl = titleRow.createSpan({ cls: 'cardinal-sidebar-card-title' });
		titleEl.setText(card.title || '（未命名）');

		// 类型标签
		const typeEl = titleRow.createSpan({ cls: `cardinal-sidebar-type-badge cardinal-type-${card.type}` });
		typeEl.setText(this.getTypeLabel(card.type));

		// 内容预览
		const preview = body.createDiv({ cls: 'cardinal-sidebar-card-preview' });
		const cleanContent = card.content
			.replace(/^#{1,6}\s+/gm, '')
			.replace(/[\[\]]/g, '')
			.replace(/[#*`~>|]/g, '')
			.trim();
		preview.setText(cleanContent.substring(0, 80) + (cleanContent.length > 80 ? '...' : ''));

		// ---- 点击定位 ----
		item.addEventListener('click', (e) => {
			// 排除拖拽产生的点击
			if ((item as any)._dragged) {
				(item as any)._dragged = false;
				return;
			}
			this.navigateToCard(sourceFile, card);
		});

		// ---- 双击快速插入到当前笔记（快捷操作） ----
		item.addEventListener('dblclick', () => {
			this.insertCardToCurrentNote(card);
		});
	}

	// ========== 交互操作 ==========

	/**
	 * 打开笔记
	 */
	private openNote(file: TFile): void {
		this.app.workspace.getLeaf(false).openFile(file);
	}

	/**
	 * 定位到卡片（打开笔记并选中卡片区域）
	 */
	private navigateToCard(file: TFile, card: CardData): void {
		this.app.workspace.getLeaf(false).openFile(file).then(() => {
			// 等待渲染完成后选中
			setTimeout(() => {
				const view = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (!view) return;

				const content = view.editor.getValue();
				const regex = new RegExp(
					`%%CARD_START\\|id=${card.id}%%\\n([\\s\\S]*?)\\n%%CARD_END%%`,
				);
				const match = content.match(regex);
				if (match && match.index !== undefined) {
					const startPos = view.editor.offsetToPos(match.index);
					const endPos = view.editor.offsetToPos(match.index + match[0].length);
					view.editor.setSelection(startPos, endPos);
				}
			}, 200);
		});
	}

	/**
	 * 将卡片插入到当前打开的笔记中
	 */
	private insertCardToCurrentNote(card: CardData): void {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) {
			new Notice('请先打开一篇笔记');
			return;
		}

		const cursor = view.editor.getCursor();
		const markerText = serializeCardToMarker(card);
		view.editor.replaceRange(`\n\n${markerText}\n\n`, cursor);
		new Notice(`已插入卡片: ${card.title}`);
	}

	// ========== 工具 ==========

	/**
	 * 获取卡片在笔记中的序号文本
	 */
	private getCardIndexText(file: TFile, card: CardData): string {
		const entry = this.cardIndex.getCardsForFile(file);
		const idx = entry.findIndex(c => c.id === card.id);
		return idx >= 0 ? String(idx + 1) : '?';
	}

	private getTypeLabel(type: string): string {
		const map: Record<string, string> = {
			default: '段落',
			heading: '标题',
			list: '列表',
			code: '代码',
			quote: '引用',
		};
		return map[type] || type;
	}
}
