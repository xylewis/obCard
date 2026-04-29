/**
 * 智能卡片重组引擎
 * 
 * 重组模式：
 * - 大纲重组：基于卡片关系生成结构化大纲
 * - 文章重组：按逻辑顺序拼接卡片，生成完整线性文章
 * - 自定义重组：手动选择卡片，自由排序组合
 */

import { CardData, RecomposeConfig, RecomposeResult, RecomposeMode } from '../types';

/** 标题层级 */
interface HeadingNode {
	level: number;
	title: string;
	content: string;
	children: HeadingNode[];
}

/**
 * 重组引擎
 */
export class Recomposer {
	/**
	 * 执行重组
	 */
	recompose(cards: CardData[], config: RecomposeConfig): RecomposeResult {
		const sortedCards = this.getSortedCards(cards, config);

		switch (config.mode) {
			case 'outline':
				return this.recomposeToOutline(sortedCards, config);
			case 'article':
				return this.recomposeToArticle(sortedCards, config);
			case 'custom':
				return this.recomposeCustom(cards, config);
			default:
				return this.recomposeToArticle(sortedCards, config);
		}
	}

	/**
	 * 对卡片进行拓扑排序
	 */
	private getSortedCards(cards: CardData[], config: RecomposeConfig): CardData[] {
		if (config.mode === 'custom' && config.cardIds.length > 0) {
			// 按自定义顺序排序
			const cardMap = new Map(cards.map(c => [c.id, c]));
			return config.cardIds
				.map(id => cardMap.get(id))
				.filter((c): c is CardData => c !== undefined);
		}

		// 按 prev/next 关系拓扑排序
		const visited = new Set<string>();
		const sorted: CardData[] = [];
		const cardMap = new Map(cards.map(c => [c.id, c]));

		// 找到没有前驱的卡片（起点）
		const hasPrev = new Set(
			cards.filter(c => c.relations.prev).map(c => c.relations.prev!),
		);
		const startCards = cards.filter(c => !hasPrev.has(c.id));

		function traverse(cardId: string): void {
			if (visited.has(cardId)) return;
			visited.add(cardId);

			const card = cardMap.get(cardId);
			if (!card) return;

			sorted.push(card);

			if (card.relations.next) {
				traverse(card.relations.next);
			}

			// 也遍历关联卡片
			for (const linkId of card.relations.links) {
				if (!visited.has(linkId)) {
					const linkCard = cardMap.get(linkId);
					if (linkCard) sorted.push(linkCard);
					visited.add(linkId);
				}
			}
		}

		for (const startCard of startCards) {
			traverse(startCard.id);
		}

		// 添加未遍历到的卡片
		for (const card of cards) {
			if (!visited.has(card.id)) {
				sorted.push(card);
				visited.add(card.id);
			}
		}

		return sorted;
	}

	/**
	 * 重组为大纲
	 */
	private recomposeToOutline(cards: CardData[], config: RecomposeConfig): RecomposeResult {
		const lines: string[] = [];
		const title = config.title || '重组大纲';

		lines.push(`# ${title}`);
		lines.push('');

		for (let i = 0; i < cards.length; i++) {
			const card = cards[i];
			const headingLevel = this.detectHeadingLevel(card.content);
			const titleText = card.title;

			// 如果卡片本身有标题，使用其标题级别；否则使用 - 作为列表项
			if (headingLevel > 0) {
				lines.push(`${'#'.repeat(Math.min(headingLevel + 1, 6))} ${titleText}`);
			} else {
				lines.push(`- **${titleText}**`);
			}

			// 添加内容摘要（前 100 个字符）
			const summary = this.getSummary(card.content, 100);
			if (summary) {
				lines.push(`  ${summary}`);
			}

			// 显示关联信息
			if (card.relations.links.length > 0) {
				const linkedTitles = card.relations.links
					.map(linkId => cards.find(c => c.id === linkId))
					.filter((c): c is CardData => c !== undefined)
					.map(c => `[[${c.title}]]`);
				if (linkedTitles.length > 0) {
					lines.push(`  关联: ${linkedTitles.join(', ')}`);
				}
			}

			lines.push('');
		}

		return {
			title,
			content: lines.join('\n'),
			cards,
		};
	}

	/**
	 * 重组为完整文章
	 */
	private recomposeToArticle(cards: CardData[], config: RecomposeConfig): RecomposeResult {
		const lines: string[] = [];
		const title = config.title || '重组文章';

		lines.push(`# ${title}`);
		lines.push('');

		for (const card of cards) {
			// 添加卡片内容
			const content = card.content.trim();
			if (content) {
				// 如果卡片本身就是标题，使用卡片内容
				if (card.type === 'heading') {
					lines.push(content);
				} else {
					lines.push(content);
				}
				lines.push('');
			}
		}

		return {
			title,
			content: lines.join('\n'),
			cards,
		};
	}

	/**
	 * 自定义重组
	 */
	private recomposeCustom(cards: CardData[], config: RecomposeConfig): RecomposeResult {
		// 自定义模式下，cardIds 决定了顺序和选择
		return this.recomposeToArticle(cards, {
			...config,
			mode: 'article',
		});
	}

	/**
	 * 检测卡片内容中的标题级别
	 */
	private detectHeadingLevel(content: string): number {
		const match = content.match(/^(#{1,6})\s/);
		return match ? match[1].length : 0;
	}

	/**
	 * 获取内容摘要
	 */
	private getSummary(content: string, maxLength: number): string {
		// 去除标题和标记
		const clean = content
			.replace(/^#{1,6}\s+.*$/gm, '')
			.replace(/%%CARD_START[^%]*%%/g, '')
			.replace(/%%CARD_END%%/g, '')
			.replace(/[\[\]]/g, '')
			.trim();

		if (clean.length <= maxLength) return clean;
		return clean.substring(0, maxLength) + '...';
	}
}
