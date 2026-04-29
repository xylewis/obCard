/**
 * 卡片装饰器 - 在 Live Preview 模式中渲染卡片样式
 *
 * 使用 Obsidian 官方推荐的 ViewPlugin + DecorationSet 方式
 * 通过 window.require 安全地获取 CM6 模块
 */

import { Plugin, MarkdownView } from 'obsidian';
import { CardManager } from '../core/cardManager';

/**
 * 安全获取 CM6 模块（通过 window.require，Obsidian 在运行时提供）
 */
function getCmModules(): { StateField: any; Decoration: any } | null {
	try {
		const win = window as any;
		if (typeof win.require !== 'function') return null;
		const view = win.require('@codemirror/view');
		const state = win.require('@codemirror/state');
		if (view?.Decoration && state?.StateField) {
			return { StateField: state.StateField, Decoration: view.Decoration };
		}
		return null;
	} catch {
		return null;
	}
}

/**
 * 卡片装饰器管理
 */
export class CardDecorations {
	private plugin: Plugin;
	private cardManager: CardManager;
	private decorationCache: Map<string, { startLine: number; endLine: number }> = new Map();
	private cmModules: { StateField: any; Decoration: any } | null = null;

	constructor(plugin: Plugin, cardManager: CardManager) {
		this.plugin = plugin;
		this.cardManager = cardManager;
		this.cmModules = getCmModules();
	}

	/**
	 * 注册 Live Preview 装饰
	 */
	registerDecorations(): void {
		const ext = this.buildCardDecorationExtension();
		if (ext) {
			this.plugin.registerEditorExtension([ext]);
		}
	}

	/**
	 * 构建卡片装饰 CM6 扩展
	 */
	private buildCardDecorationExtension(): any {
		if (!this.cmModules) return null;
		const { StateField, Decoration } = this.cmModules;

		const cardBlockDecoration = Decoration.line({
			class: 'cardinal-card-line',
			attributes: { 'data-card': 'true' },
		});

		const cardHeaderDecoration = Decoration.line({
			class: 'cardinal-card-header-line',
		});

		const cardFooterDecoration = Decoration.line({
			class: 'cardinal-card-footer-line',
		});

		const stateField = StateField.define({
			create(): any {
				return Decoration.none;
			},
			update(_decorations: any, state: any): any {
				const builder = new Decoration.set();
				const text = state.doc.toString();
				const lines = text.split('\n');
				let inCard = false;
				for (let i = 0; i < lines.length; i++) {
					if (lines[i].includes('%%CARD_START')) {
						inCard = true;
						builder.add(i, i, cardHeaderDecoration);
					} else if (lines[i].includes('%%CARD_END')) {
						inCard = false;
						builder.add(i, i, cardFooterDecoration);
					} else if (inCard) {
						builder.add(i, i, cardBlockDecoration);
					}
				}
				return builder.finish();
			},
		});

		return stateField;
	}

	/**
	 * 获取当前编辑器中所有卡片的标记行范围
	 */
	getCardMarkerRanges(): Map<string, { startLine: number; endLine: number }> {
		this.decorationCache.clear();
		const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) return this.decorationCache;

		const lines = view.editor.getValue().split('\n');
		for (let i = 0; i < lines.length; i++) {
			const startMatch = lines[i].match(/%%CARD_START\|id=([^\s%]+)%%/);
			if (startMatch) {
				const cardId = startMatch[1];
				let endLine = i;
				for (let j = i + 1; j < lines.length; j++) {
					if (lines[j].includes('%%CARD_END%%')) {
						endLine = j;
						break;
					}
				}
				this.decorationCache.set(cardId, { startLine: i, endLine });
			}
		}
		return this.decorationCache;
	}

	/**
	 * 为指定卡片高亮
	 */
	highlightCard(cardId: string): void {
		const ranges = this.getCardMarkerRanges();
		const range = ranges.get(cardId);
		if (!range) return;

		const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) return;

		const editorLines = view.editor.getValue().split('\n');
		const endCh = editorLines[range.endLine]?.length || 0;
		view.editor.setSelection(
			{ line: range.startLine, ch: 0 },
			{ line: range.endLine, ch: endCh },
		);
	}
}
