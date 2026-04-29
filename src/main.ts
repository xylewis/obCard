/**
 * Cardinal Writer - Obsidian 卡片式写作插件入口
 * 
 * 将线性长文本拆解为可复用、可关联、可重组的语义化卡片单元
 */

import { Plugin, MarkdownView, Editor, Notice } from 'obsidian';
import {
	CardWriterSettings,
	DEFAULT_SETTINGS,
	CardData,
} from './types';
import { CardManager } from './core/cardManager';
import { splitTextToCards } from './core/splitter';
import { RelationBuilder } from './core/relationBuilder';
import { Recomposer } from './core/recomposer';
import { extractCardsFromText, extractFrontmatter, serializeCardsToNote } from './parser/markdownParser';
import { EditorIntegration } from './integration/editorIntegration';
import { GraphIntegration } from './integration/graphIntegration';
import { CardIndexService } from './integration/cardIndexService';
import { CardViewRenderer } from './ui/CardView';
import { CardDecorations } from './ui/CardDecorations';
import { CardManagerModal } from './ui/CardManagerModal';
import { CardSidebarView, CARD_SIDEBAR_VIEW_TYPE } from './ui/CardSidebarView';
import { CardWriterSettingTab } from './settings';

export default class CardinalWriterPlugin extends Plugin {
	/** 设置 */
	settings: CardWriterSettings = DEFAULT_SETTINGS;

	/** 核心模块 */
	cardManager!: CardManager;
	relationBuilder!: RelationBuilder;
	recomposer!: Recomposer;

	/** 集成模块 */
	editorIntegration!: EditorIntegration;
	graphIntegration!: GraphIntegration;

	/** UI 模块 */
	cardViewRenderer!: CardViewRenderer;
	cardDecorations!: CardDecorations;

	/** 设置选项卡 */
	settingTab!: CardWriterSettingTab;

	/** 卡片索引服务（全库扫描） */
	cardIndex!: CardIndexService;

	/** 侧边栏视图 */
	sidebarView!: CardSidebarView | null;

	// ===== 生命周期 =====

	async onload(): Promise<void> {
		console.log('加载 Cardinal Writer 插件...');

		await this.loadSettings();

		// 初始化核心模块
		this.cardManager = new CardManager();
		this.relationBuilder = new RelationBuilder(this.settings);
		this.recomposer = new Recomposer();

		// 初始化集成模块
		this.editorIntegration = new EditorIntegration(this);
		this.graphIntegration = new GraphIntegration(this);

		// 初始化 UI 模块
		this.cardViewRenderer = new CardViewRenderer(this, this.cardManager, this.settings);
		this.cardDecorations = new CardDecorations(this, this.cardManager);

		// 注册所有功能
		this.registerViews();
		this.registerCommands();
		this.registerEvents();
		this.registerEditorDecorations();
		this.registerGraphIntegration();

		// 注册设置选项卡
		// 注册设置选项卡
		this.settingTab = new CardWriterSettingTab(this.app, this, this.settings, (newSettings) => {
			this.settings = newSettings;
			this.saveSettings();
			this.relationBuilder.updateSettings(newSettings);
			this.cardViewRenderer.updateSettings(newSettings);
		});
		this.addSettingTab(this.settingTab);

		// 初始化卡片索引服务（异步扫描全库）
		this.cardIndex = new CardIndexService(this);
		this.registerSidebarView();
		this.cardIndex.start().then(() => {
			// 索引加载完成后更新侧边栏
			this.sidebarView?.refresh();
		});

		console.log('Cardinal Writer 插件加载完成');
	}

	onunload(): void {
		console.log('卸载 Cardinal Writer 插件');
		this.cardIndex?.stop();
		this.sidebarView = null;
	}

	// ===== 设置管理 =====

	async loadSettings(): Promise<void> {
		const loadedData = await this.loadData();
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loadedData);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		// 更新设置选项卡显示
		if (this.settingTab) {
			this.settingTab.updateSettings(this.settings);
		}
	}

	// ===== 视图注册 =====

	private registerViews(): void {
		// 注册 Ribbon 图标 — 打开卡片管理器弹窗
		this.addRibbonIcon('layers', 'Cardinal Writer - 打开卡片管理器', () => {
			this.openCardManager();
		});
	}

	// ===== 命令注册 =====

	private registerCommands(): void {
		// 拆分文本为卡片
		this.addCommand({
			id: 'cardinal-split-text',
			name: '拆分文本为卡片',
			editorCallback: (editor: Editor) => {
				this.splitEditorContent(editor);
			},
		});

		// 插入空卡片
		this.addCommand({
			id: 'cardinal-insert-card',
			name: '在光标处插入新卡片',
			editorCallback: (editor: Editor) => {
				this.insertEmptyCard(editor);
			},
		});

		// 重组为文章
		this.addCommand({
			id: 'cardinal-recompose-article',
			name: '重组卡片为文章',
			callback: () => {
				this.recomposeCards('article');
			},
		});

		// 重组为大纲
		this.addCommand({
			id: 'cardinal-recompose-outline',
			name: '重组卡片为大纲',
			callback: () => {
				this.recomposeCards('outline');
			},
		});

		// 打开卡片管理器
		this.addCommand({
			id: 'cardinal-manage-cards',
			name: '打开卡片管理器',
			callback: () => {
				this.openCardManager();
			},
		});

		// 选中所有卡片
		this.addCommand({
			id: 'cardinal-select-all-cards',
			name: '选中所有卡片',
			editorCallback: () => {
				this.selectAllCards();
			},
		});

		// 清除选中
		this.addCommand({
			id: 'cardinal-clear-selection',
			name: '清除卡片选中',
			editorCallback: () => {
				this.cardViewRenderer.clearSelection();
			},
		});

		// 切换侧边栏
		this.addCommand({
			id: 'cardinal-toggle-sidebar',
			name: '切换卡片侧边栏',
			callback: () => {
				this.toggleSidebarView();
			},
		});
	}

	// ===== 侧边栏视图 =====

	/**
	 * 注册侧边栏视图类型
	 */
	private registerSidebarView(): void {
		this.registerView(
			CARD_SIDEBAR_VIEW_TYPE,
			(leaf) => {
				this.sidebarView = new CardSidebarView(leaf, this.cardIndex);
				return this.sidebarView;
			},
		);
	}

	/**
	 * 切换侧边栏显示
	 */
	private toggleSidebarView(): void {
		const existing = this.app.workspace.getLeavesOfType(CARD_SIDEBAR_VIEW_TYPE);
		if (existing.length > 0) {
			// 已打开则关闭
			for (const leaf of existing) {
				leaf.detach();
			}
			this.sidebarView = null;
			return;
		}

		// 打开侧边栏（右侧）
		const leaf = this.app.workspace.getRightLeaf(false);
		if (leaf) {
			leaf.setViewState({
				type: CARD_SIDEBAR_VIEW_TYPE,
				active: true,
			});
		}
	}

	// ===== 事件注册 =====

	private registerEvents(): void {
		// 拆分文本事件
		this.registerEvent(
			(this.app.workspace as any).on('cardinal:split-text', (editor: Editor) => {
				this.splitEditorContent(editor);
			}),
		);

		// 插入卡片事件
		this.registerEvent(
			(this.app.workspace as any).on('cardinal:insert-card', (editor: Editor) => {
				this.insertEmptyCard(editor);
			}),
		);

		// 删除卡片事件
		this.registerEvent(
			(this.app.workspace as any).on('cardinal:delete-card', (cardId: string) => {
				this.deleteCard(cardId);
			}),
		);

		// 编辑卡片事件
		this.registerEvent(
			(this.app.workspace as any).on('cardinal:edit-card', (cardId: string) => {
				this.editCard(cardId);
			}),
		);

		// 选中卡片事件
		this.registerEvent(
			(this.app.workspace as any).on('cardinal:select-card', (cardId: string) => {
				this.editorIntegration.selectCardInEditor(cardId);
			}),
		);

		// 导航到卡片事件
		this.registerEvent(
			(this.app.workspace as any).on('cardinal:navigate-to-card', (cardId: string) => {
				this.editorIntegration.selectCardInEditor(cardId);
			}),
		);

		// 重组文章事件
		this.registerEvent(
			(this.app.workspace as any).on('cardinal:recompose-article', () => {
				this.recomposeCards('article');
			}),
		);

		// 重组大纲事件
		this.registerEvent(
			(this.app.workspace as any).on('cardinal:recompose-outline', () => {
				this.recomposeCards('outline');
			}),
		);
	}

	// ===== 编辑器装饰 =====

	private registerEditorDecorations(): void {
		this.cardDecorations.registerDecorations();
	}

	// ===== Graph 集成 =====

	private registerGraphIntegration(): void {
		this.graphIntegration.registerGraphMenu();
	}

	// ===== 核心操作实现 =====

	/**
	 * 将编辑器中的卡片同步到 cardManager
	 */
	private syncCardsFromEditor(): CardData[] {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) return [];

		const content = view.editor.getValue();
		const parseResult = extractCardsFromText(content);
		this.cardManager.loadCards(parseResult.cards);
		return parseResult.cards;
	}

	/**
	 * 将 cardManager 中的卡片写回编辑器
	 */
	private syncCardsToEditor(keepFrontmatter: boolean = true): void {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) return;

		const content = view.editor.getValue();
		const { frontmatter } = keepFrontmatter ? extractFrontmatter(content) : { frontmatter: '' };
		const title = this.extractNoteTitle(content);
		const newContent = serializeCardsToNote(frontmatter, this.cardManager.getAllCards(), title);
		view.editor.setValue(newContent);
	}

	/**
	 * 打开卡片管理器弹窗
	 */
	private openCardManager(): void {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) {
			new Notice('请先打开一个笔记');
			return;
		}

		const content = view.editor.getValue();

		// 没有卡片时提示先拆分
		if (!content.includes('%%CARD_START')) {
			new Notice('当前笔记还没有卡片，请先执行「拆分文本为卡片」');
			return;
		}

		// 同步卡片数据
		const cards = this.syncCardsFromEditor();
		if (cards.length === 0) {
			new Notice('未能读取到卡片数据');
			return;
		}

		const noteTitle = this.extractNoteTitle(content);

		const modal = new CardManagerModal(
			this.app,
			this.cardManager,
			this.recomposer,
			(updatedCards) => {
				this.syncCardsToEditor(true);
			},
			noteTitle,
		);
		modal.open();
	}

	/**
	 * 拆分当前笔记内容为卡片
	 */
	private splitCurrentNote(): void {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) {
			new Notice('请先打开一个笔记');
			return;
		}
		this.splitEditorContent(view.editor);
	}

	/**
	 * 拆分编辑器内容
	 */
	private splitEditorContent(editor: Editor): void {
		const content = editor.getValue();

		// 检查是否已经拆分为卡片
		if (content.includes('%%CARD_START')) {
			new Notice('当前笔记已经拆分为卡片，如需管理请使用「打开卡片管理器」');
			return;
		}

		// 执行拆分
		const result = splitTextToCards(content, {}, this.settings);

		if (result.cards.length === 0) {
			new Notice('未能拆分出卡片，请检查文本内容');
			return;
		}

		// 加载到卡片管理器
		this.cardManager.loadCards(result.cards);

		// 构建关系
		if (this.settings.autoRelation) {
			this.relationBuilder.buildAllRelations(result.cards);
		}

		// 更新编辑器内容
		const { frontmatter } = extractFrontmatter(content);
		const title = this.extractNoteTitle(content);
		const newContent = serializeCardsToNote(frontmatter, result.cards, title);
		editor.setValue(newContent);

		new Notice(`成功拆分为 ${result.cards.length} 张卡片`);
	}

	/**
	 * 在光标处插入空卡片
	 */
	private insertEmptyCard(editor: Editor): void {
		const cursor = editor.getCursor();
		const card = this.cardManager.addCard('新建卡片内容');

		const markerText = `%%CARD_START|id=${card.id}%%\n${card.content}\n%%CARD_END%%`;
		editor.replaceRange(`\n\n${markerText}\n\n`, cursor);

		new Notice('已插入新卡片');
	}

	/**
	 * 删除卡片
	 */
	private deleteCard(cardId: string): void {
		this.cardManager.deleteCard(cardId);
		this.editorIntegration.removeCardFromEditor(cardId);
		new Notice('卡片已删除');
	}

	/**
	 * 编辑卡片
	 */
	private editCard(cardId: string): void {
		const card = this.cardManager.getCard(cardId);
		if (!card) return;

		this.editorIntegration.selectCardInEditor(cardId);

		// 在 Live Preview 模式下，选中后用户可直接编辑
		new Notice(`编辑卡片: ${card.title}`);
	}

	/**
	 * 重组卡片
	 */
	private async recomposeCards(mode: 'article' | 'outline'): Promise<void> {
		const allCards = this.cardManager.getAllCards();
		if (allCards.length === 0) {
			new Notice('当前笔记没有卡片可供重组');
			return;
		}

		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		const noteTitle = view?.file?.basename || '未命名笔记';

		const result = this.recomposer.recompose(allCards, {
			mode,
			cardIds: allCards.map(c => c.id),
			title: mode === 'article' ? `${noteTitle} - 重组文章` : `${noteTitle} - 重组大纲`,
		});

		// 创建新笔记
		const fileName = `${result.title}`.replace(/[<>:"/\\|?*]/g, '_');
		await this.app.vault.create(
			`${fileName}.md`,
			result.content,
		);

		new Notice(`✅ 已生成${mode === 'article' ? '文章' : '大纲'}：${fileName}.md`);
	}

	/**
	 * 选中所有卡片
	 */
	private selectAllCards(): void {
		const allCards = this.cardManager.getAllCards();
		this.cardViewRenderer.selectCards(allCards.map(c => c.id));
		new Notice(`已选中 ${allCards.length} 张卡片`);
	}

	/**
	 * 从笔记内容提取标题
	 */
	private extractNoteTitle(content: string): string {
		// 优先使用 H1 标题
		const h1Match = content.match(/^#\s+(.+)$/m);
		if (h1Match) return h1Match[1].trim();

		// 使用文件名
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (view?.file) {
			return view.file.basename;
		}

		return '未命名笔记';
	}
}
