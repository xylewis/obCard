/**
 * 卡片管理弹窗 - 可视化卡片列表 + 全操作界面
 *
 * 解决卡片 UI 控件无法在编辑器内联渲染的问题，
 * 通过 Modal 弹窗提供完整的卡片管理能力。
 */

import { App, Modal, Setting, Notice, Platform, setIcon } from 'obsidian';
import { CardData } from '../types';
import { CardManager } from '../core/cardManager';
import { Recomposer } from '../core/recomposer';

export class CardManagerModal extends Modal {
	private cardManager: CardManager;
	private recomposer: Recomposer;
	private onSave: (cards: CardData[]) => void;
	private currentNoteTitle: string;

	constructor(
		app: App,
		cardManager: CardManager,
		recomposer: Recomposer,
		onSave: (cards: CardData[]) => void,
		noteTitle: string,
	) {
		super(app);
		this.cardManager = cardManager;
		this.recomposer = recomposer;
		this.onSave = onSave;
		this.currentNoteTitle = noteTitle;

		this.titleEl.setText('📇 卡片管理');
		this.modalEl.addClass('cardinal-manager-modal');
	}

	onOpen(): void {
		this.render();
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();

		const cards = this.cardManager.getAllCards();

		if (cards.length === 0) {
			contentEl.createEl('p', {
				text: '当前笔记中没有卡片。请先执行"拆分文本为卡片"。',
				cls: 'cardinal-empty-state',
			});
			return;
		}

		// ---- 顶部统计 + 批量操作 ----
		this.renderHeader(contentEl, cards);

		// ---- 卡片列表 ----
		const listEl = contentEl.createDiv({ cls: 'cardinal-card-list' });

		cards.forEach((card, index) => {
			this.renderCardItem(listEl, card, index, cards.length);
		});

		// ---- 底部操作栏 ----
		this.renderFooter(contentEl, cards);
	}

	// ========== 顶部 ==========

	private renderHeader(container: HTMLElement, cards: CardData[]): void {
		const header = container.createDiv({ cls: 'cardinal-modal-header' });

		const stats = header.createDiv({ cls: 'cardinal-stats' });
		stats.createSpan({ text: `共 ${cards.length} 张卡片` });

		// 添加新卡片
		const addBtn = header.createEl('button', {
			cls: 'cardinal-btn cardinal-btn-primary',
		});
		setIcon(addBtn, 'plus');
		addBtn.append(' 新建');
		addBtn.addEventListener('click', () => {
			const card = this.cardManager.addCard('新建卡片内容');
			this.onSave(this.cardManager.getAllCards());
			new Notice(`已创建新卡片: ${card.title}`);
			this.render();
		});

		// 刷新
		const refreshBtn = header.createEl('button', { cls: 'cardinal-btn' });
		setIcon(refreshBtn, 'refresh-ccw');
		refreshBtn.append(' 刷新');
		refreshBtn.addEventListener('click', () => this.render());
	}

	// ========== 卡片列表项 ==========

	private renderCardItem(
		container: HTMLElement,
		card: CardData,
		index: number,
		total: number,
	): void {
		const item = container.createDiv({ cls: 'cardinal-card-item' });

		// ---- 序号 ----
		const indexEl = item.createDiv({ cls: 'cardinal-card-index' });
		indexEl.setText(String(index + 1));

		// ---- 内容区 ----
		const body = item.createDiv({ cls: 'cardinal-card-item-body' });

		// 标题行
		const titleRow = body.createDiv({ cls: 'cardinal-card-item-title-row' });

		const titleInput = titleRow.createEl('input', {
			cls: 'cardinal-card-title-input',
			attr: {
				type: 'text',
				value: card.title,
				placeholder: '卡片标题',
			},
		});

		// 类型标签
		const typeBadge = titleRow.createSpan({ cls: `cardinal-type-badge cardinal-type-${card.type}` });
		typeBadge.setText(this.getTypeLabel(card.type));

		// 内容预览
		const preview = body.createDiv({ cls: 'cardinal-card-preview' });
		const cleanContent = card.content
			.replace(/^#{1,6}\s+/gm, '')
			.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
			.replace(/[#*`~>|]/g, '')
			.trim();
		preview.setText(cleanContent.substring(0, 120) + (cleanContent.length > 120 ? '...' : ''));

		// ---- 操作按钮 ----
		const actions = item.createDiv({ cls: 'cardinal-card-actions-row' });

		// 上移
		const moveUpBtn = actions.createEl('button', {
			cls: 'cardinal-btn cardinal-btn-icon',
			attr: { 'aria-label': '上移' },
		});
		setIcon(moveUpBtn, 'chevron-up');
		moveUpBtn.disabled = index === 0;
		moveUpBtn.addEventListener('click', () => {
			if (index > 0) {
				this.cardManager.moveCard(card.id, index - 1);
				this.onSave(this.cardManager.getAllCards());
				this.render();
			}
		});

		// 下移
		const moveDownBtn = actions.createEl('button', {
			cls: 'cardinal-btn cardinal-btn-icon',
			attr: { 'aria-label': '下移' },
		});
		setIcon(moveDownBtn, 'chevron-down');
		moveDownBtn.disabled = index === total - 1;
		moveDownBtn.addEventListener('click', () => {
			if (index < total - 1) {
				this.cardManager.moveCard(card.id, index + 1);
				this.onSave(this.cardManager.getAllCards());
				this.render();
			}
		});

		// 分隔
		actions.createSpan({ cls: 'cardinal-action-divider' });

		// 删除
		const deleteBtn = actions.createEl('button', {
			cls: 'cardinal-btn cardinal-btn-icon cardinal-btn-danger',
			attr: { 'aria-label': '删除卡片' },
		});
		setIcon(deleteBtn, 'trash-2');
		deleteBtn.addEventListener('click', () => {
			this.cardManager.deleteCard(card.id);
			this.onSave(this.cardManager.getAllCards());
			new Notice(`已删除: ${card.title}`);
			this.render();
		});

		// ---- 标题编辑自动保存 ----
		titleInput.addEventListener('change', () => {
			const newTitle = titleInput.value.trim();
			if (newTitle && newTitle !== card.title) {
				this.cardManager.updateCard(card.id, { title: newTitle });
				this.onSave(this.cardManager.getAllCards());
			}
		});
	}

	// ========== 底部 ==========

	private renderFooter(container: HTMLElement, cards: CardData[]): void {
		const footer = container.createDiv({ cls: 'cardinal-modal-footer' });

		// 重组成文章
		const articleBtn = footer.createEl('button', {
			cls: 'cardinal-btn cardinal-btn-primary',
		});
		setIcon(articleBtn, 'file-text');
		articleBtn.append(' 重组成文章');
		articleBtn.addEventListener('click', async () => {
			const result = this.recomposer.recompose(cards, {
				mode: 'article',
				cardIds: cards.map(c => c.id),
				title: `${this.currentNoteTitle} - 重组文章`,
			});

			const fileName = `${result.title}`.replace(/[<>:"/\\|?*]/g, '_');
			try {
				await this.app.vault.create(`${fileName}.md`, result.content);
				new Notice(`✅ 文章已生成: ${fileName}.md`);
			} catch (e) {
				new Notice(`❌ 创建文件失败: ${e.message}`);
			}
		});

		// 重组成大纲
		const outlineBtn = footer.createEl('button', {
			cls: 'cardinal-btn',
		});
		setIcon(outlineBtn, 'list');
		outlineBtn.append(' 重组成大纲');
		outlineBtn.addEventListener('click', async () => {
			const result = this.recomposer.recompose(cards, {
				mode: 'outline',
				cardIds: cards.map(c => c.id),
				title: `${this.currentNoteTitle} - 重组大纲`,
			});

			const fileName = `${result.title}`.replace(/[<>:"/\\|?*]/g, '_');
			try {
				await this.app.vault.create(`${fileName}.md`, result.content);
				new Notice(`✅ 大纲已生成: ${fileName}.md`);
			} catch (e) {
				new Notice(`❌ 创建文件失败: ${e.message}`);
			}
		});

		// 关闭
		footer.createEl('button', {
			cls: 'cardinal-btn',
			text: '关闭',
		}).addEventListener('click', () => this.close());
	}

	// ========== 工具 ==========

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
