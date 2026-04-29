/**
 * Graph View 集成 - 负责与 Obsidian Graph View 联动
 * 
 * 功能：
 * - 每张卡片作为独立节点展示
 * - 卡片关系对应 Graph 连线
 * - 支持点击 Graph 节点直接定位卡片
 */

import { Plugin, ItemView, WorkspaceLeaf } from 'obsidian';
import { CardData } from '../types';

/**
 * Graph 集成类
 */
export class GraphIntegration {
	private plugin: Plugin;

	constructor(plugin: Plugin) {
		this.plugin = plugin;
	}

	/**
	 * 注册 Graph 菜单项（右键卡片跳转）
	 */
	registerGraphMenu(): void {
		this.plugin.registerEvent(
			(this.plugin.app.workspace as any).on('graph-menu', (menu: any, node: any) => {
				// 检测是否为卡片节点
				const cardId = this.getCardIdFromNode(node);
				if (cardId) {
					menu.addItem((item: any) => {
						item
							.setTitle('定位到卡片')
							.setIcon('card')
							.onClick(() => {
								this.plugin.app.workspace.trigger(
									'cardinal:navigate-to-card',
									cardId,
								);
							});
					});
				}
			}) as any,
		);
	}

	/**
	 * 从 Graph 节点提取卡片 ID
	 * 卡片节点的路径包含卡片 ID 标识
	 */
	private getCardIdFromNode(node: any): string | null {
		if (!node || !node.id) return null;

		// 卡片节点 ID 格式: note-path#card_id
		const match = node.id.match(/#(card_\w+)$/);
		return match ? match[1] : null;
	}

	/**
	 * 为卡片生成 Graph 节点路径
	 * 使用 anchor 语法在 Graph View 中创建独立子节点
	 */
	getCardNodePath(notePath: string, cardId: string): string {
		return `${notePath}#${cardId}`;
	}

	/**
	 * 为卡片生成 Obsidian 内部链接
	 * 用于在 Graph View 中展示关系
	 */
	generateCardLinks(cards: CardData[], currentNotePath: string): string[] {
		const links: string[] = [];

		for (const card of cards) {
			// 顺序关系作为 [[note#card_id]] 链接
			if (card.relations.prev) {
				links.push(`[[${currentNotePath}#${card.relations.prev}]]`);
			}
			if (card.relations.next) {
				links.push(`[[${currentNotePath}#${card.relations.next}]]`);
			}

			// 关联关系
			for (const linkId of card.relations.links) {
				links.push(`[[${currentNotePath}#${linkId}]]`);
			}
		}

		return [...new Set(links)]; // 去重
	}

	/**
	 * 导航到指定卡片（在编辑器中定位）
	 */
	navigateToCard(cardId: string): void {
		this.plugin.app.workspace.trigger('cardinal:select-card', cardId);
	}
}
