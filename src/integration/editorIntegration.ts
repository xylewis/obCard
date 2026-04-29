/**
 * 编辑器集成 - 负责与 Obsidian Editor API 对接
 * 
 * 功能：
 * - 在 CodeMirror 编辑器中注册卡片装饰器
 * - 提供编辑器内卡片操作命令
 * - 监听编辑器变更同步卡片数据
 */

import { Editor, MarkdownView, Plugin } from 'obsidian';
import { CardData, CardMarker, CardId } from '../types';
import { serializeCardToMarker } from '../parser/markdownParser';

/** 编辑器操作接口 */
export interface EditorOperations {
	insertCardAtCursor(card: CardData): void;
	replaceCardInEditor(oldId: CardId, newCard: CardData): void;
	removeCardFromEditor(id: CardId): void;
	getCursorLine(): number;
	selectCardInEditor(id: CardId): void;
	getEditorContent(): string;
	setEditorContent(content: string): void;
}

/**
 * 编辑器集成类
 */
export class EditorIntegration implements EditorOperations {
	private plugin: Plugin;

	constructor(plugin: Plugin) {
		this.plugin = plugin;
	}

	/**
	 * 获取当前活动的 Markdown 编辑器
	 */
	private getActiveEditor(): Editor | null {
		const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
		return view?.editor || null;
	}

	/**
	 * 获取当前活动的 MarkdownView
	 */
	getActiveView(): MarkdownView | null {
		return this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
	}

	/**
	 * 在光标位置插入卡片标记
	 */
	insertCardAtCursor(card: CardData): void {
		const editor = this.getActiveEditor();
		if (!editor) return;

		const cursor = editor.getCursor();
		const markerText = serializeCardToMarker(card);

		editor.replaceRange(`\n\n${markerText}\n\n`, cursor);
	}

	/**
	 * 替换编辑器中的指定卡片
	 */
	replaceCardInEditor(oldId: CardId, newCard: CardData): void {
		const editor = this.getActiveEditor();
		if (!editor) return;

		const content = editor.getValue();
		const oldMarkerRegex = new RegExp(
			`%%CARD_START\\|id=${oldId}%%[\\s\\S]*?%%CARD_END%%`,
			'g',
		);
		const newMarker = serializeCardToMarker(newCard);

		if (oldMarkerRegex.test(content)) {
			const newContent = content.replace(oldMarkerRegex, newMarker);
			editor.setValue(newContent);
		}
	}

	/**
	 * 从编辑器中删除指定卡片
	 */
	removeCardFromEditor(id: CardId): void {
		const editor = this.getActiveEditor();
		if (!editor) return;

		const content = editor.getValue();
		const cardRegex = new RegExp(
			`\\s*<!--[^>]*-->\\s*\\n?%%CARD_START\\|id=${id}%%[\\s\\S]*?%%CARD_END%%\\s*\\n?`,
			'g',
		);

		const newContent = content.replace(cardRegex, '');
		editor.setValue(newContent);
	}

	/**
	 * 获取光标所在行号
	 */
	getCursorLine(): number {
		const editor = this.getActiveEditor();
		return editor ? editor.getCursor().line : -1;
	}

	/**
	 * 在编辑器中选中卡片内容
	 */
	selectCardInEditor(id: CardId): void {
		const editor = this.getActiveEditor();
		if (!editor) return;

		const content = editor.getValue();
		const regex = new RegExp(
			`%%CARD_START\\|id=${id}%%\\n([\\s\\S]*?)\\n%%CARD_END%%`,
		);
		const match = content.match(regex);

		if (match && match.index !== undefined) {
			const fullMatch = match[0];
			const startPos = editor.offsetToPos(match.index);
			const endPos = editor.offsetToPos(match.index + fullMatch.length);
			editor.setSelection(startPos, endPos);
		}
	}

	/**
	 * 获取编辑器全部内容
	 */
	getEditorContent(): string {
		const editor = this.getActiveEditor();
		return editor ? editor.getValue() : '';
	}

	/**
	 * 设置编辑器内容
	 */
	setEditorContent(content: string): void {
		const editor = this.getActiveEditor();
		if (editor) {
			editor.setValue(content);
		}
	}

	/**
	 * 注册编辑器命令
	 */
	registerCommands(): void {
		this.plugin.addCommand({
			id: 'split-text-to-cards',
			name: '拆分文本为卡片',
			editorCallback: (editor: Editor) => {
				// 由 main.ts 中的 splitter 处理具体逻辑
				// 此处触发事件，让 main 层处理
				this.plugin.app.workspace.trigger('cardinal:split-text', editor);
			},
		});

		this.plugin.addCommand({
			id: 'insert-card-at-cursor',
			name: '在光标处插入新卡片',
			editorCallback: (editor: Editor) => {
				this.plugin.app.workspace.trigger('cardinal:insert-card', editor);
			},
		});

		this.plugin.addCommand({
			id: 'recompose-cards-to-article',
			name: '重组卡片为文章',
			editorCallback: () => {
				this.plugin.app.workspace.trigger('cardinal:recompose-article');
			},
		});

		this.plugin.addCommand({
			id: 'recompose-cards-to-outline',
			name: '重组卡片为大钢',
			editorCallback: () => {
				this.plugin.app.workspace.trigger('cardinal:recompose-outline');
			},
		});
	}
}
