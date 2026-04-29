/**
 * 卡片关联关系自动构建
 * 
 * 自动关系类型：
 * - 上下文关系：同一笔记内的前后递进关系（由 CardManager 维护）
 * - 主题关系：相同标签/标题的关联
 * - 语义关系：内容相近的智能关联
 */

import { CardData, CardId, CardRelation, RelationType, CardWriterSettings, DEFAULT_SETTINGS } from '../types';

/** 关系分数 */
interface RelationScore {
	cardId: CardId;
	score: number;
	type: RelationType;
}

/**
 * 关系构建器
 */
export class RelationBuilder {
	private settings: CardWriterSettings;

	constructor(settings: CardWriterSettings = DEFAULT_SETTINGS) {
		this.settings = settings;
	}

	/**
	 * 更新设置
	 */
	updateSettings(settings: CardWriterSettings): void {
		this.settings = settings;
	}

	/**
	 * 为指定卡片构建关联关系
	 */
	buildRelations(
		targetCard: CardData,
		allCards: CardData[],
	): CardRelation {
		if (!this.settings.autoRelation) {
			return { links: [], type: 'default' };
		}

		const scores: RelationScore[] = [];

		for (const other of allCards) {
			if (other.id === targetCard.id) continue;

			const sequentialScore = this.calculateSequentialScore(targetCard, other);
			const topicScore = this.calculateTopicScore(targetCard, other);
			const semanticScore = this.calculateSemanticScore(targetCard, other);

			const totalScore =
				sequentialScore * this.settings.relationWeights.sequential +
				topicScore * this.settings.relationWeights.topic +
				semanticScore * this.settings.relationWeights.semantic;

			if (totalScore > 0.1) {
				const dominantType = this.getDominantType(
					sequentialScore,
					topicScore,
					semanticScore,
				);
				scores.push({ cardId: other.id, score: totalScore, type: dominantType });
			}
		}

		// 按分数排序，取前 N 个
		scores.sort((a, b) => b.score - a.score);
		const topLinks = scores.slice(0, 5);

		return {
			prev: targetCard.relations.prev,
			next: targetCard.relations.next,
			links: topLinks.map(s => s.cardId),
			type: topLinks.length > 0 ? topLinks[0].type : 'default',
		};
	}

	/**
	 * 计算顺序关系分数
	 */
	private calculateSequentialScore(cardA: CardData, cardB: CardData): number {
		// 如果存在直接的 prev/next 关系
		if (cardA.relations.next === cardB.id || cardA.relations.prev === cardB.id) {
			return 1.0;
		}
		if (cardB.relations.next === cardA.id || cardB.relations.prev === cardA.id) {
			return 1.0;
		}
		return 0;
	}

	/**
	 * 计算主题关系分数（基于标签和标题）
	 */
	private calculateTopicScore(cardA: CardData, cardB: CardData): number {
		let score = 0;

		// 提取标签
		const tagsA = this.extractTags(cardA.content);
		const tagsB = this.extractTags(cardB.content);

		// 共同标签
		const commonTags = tagsA.filter(t => tagsB.includes(t));
		score += commonTags.length * 0.3;

		// 标题相似度（关键词匹配）
		const titleWordsA = this.extractKeyWords(cardA.title);
		const titleWordsB = this.extractKeyWords(cardB.title);
		const commonTitleWords = titleWordsA.filter(w => titleWordsB.includes(w));
		score += commonTitleWords.length * 0.15;

		return Math.min(score, 1.0);
	}

	/**
	 * 计算语义关系分数（基于内容关键词重叠）
	 */
	private calculateSemanticScore(cardA: CardData, cardB: CardData): number {
		const wordsA = this.extractKeyWords(cardA.content);
		const wordsB = this.extractKeyWords(cardB.content);

		if (wordsA.length === 0 || wordsB.length === 0) return 0;

		const commonWords = wordsA.filter(w => wordsB.includes(w));
		// Jaccard 相似度
		const union = new Set([...wordsA, ...wordsB]);
		return commonWords.length / union.size * 0.8;
	}

	/**
	 * 提取内容中的标签
	 */
	private extractTags(content: string): string[] {
		const tagRegex = /#([\w\u4e00-\u9fff][\w\u4e00-\u9fff\/-]*)/g;
		const tags: string[] = [];
		let match;
		while ((match = tagRegex.exec(content)) !== null) {
			tags.push(match[1].toLowerCase());
		}
		return tags;
	}

	/**
	 * 提取文本关键词（去停用词）
	 */
	private extractKeyWords(text: string): string[] {
		const stopWords = new Set([
			'的', '了', '在', '是', '我', '有', '和', '就', '不', '人',
			'都', '一', '一个', '上', '也', '很', '到', '说', '要', '去',
			'你', '会', '着', '没有', '看', '好', '自己', '这', '他', '她',
			'它', '们', '那', '一些', '什么', '怎么', '如何', '因为', '所以',
			'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been',
			'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will',
			'would', 'could', 'should', 'may', 'might', 'shall', 'can',
			'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she',
			'it', 'we', 'they', 'my', 'your', 'his', 'her', 'its',
			'our', 'their', 'me', 'him', 'us', 'them',
		]);

		// 移除非文字符号
		const cleaned = text
			.replace(/[^\w\u4e00-\u9fff\s]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();

		const words = cleaned.split(/\s+/).filter(w => {
			if (w.length < 2) return false;
			if (/^\d+$/.test(w)) return false;
			if (stopWords.has(w.toLowerCase())) return false;
			return true;
		});

		return [...new Set(words)];
	}

	/**
	 * 获取主导关系类型
	 */
	private getDominantType(
		sequential: number,
		topic: number,
		semantic: number,
	): RelationType {
		if (sequential >= topic && sequential >= semantic) return 'sequential';
		if (topic >= sequential && topic >= semantic) return 'topic';
		return 'semantic';
	}

	/**
	 * 批量构建所有卡片的关系
	 */
	buildAllRelations(cards: CardData[]): void {
		for (const card of cards) {
			card.relations = this.buildRelations(card, cards);
		}
	}

	/**
	 * 为多个卡片添加手动关联
	 */
	addManualRelation(sourceId: CardId, targetId: CardId, cards: CardData[]): boolean {
		const source = cards.find(c => c.id === sourceId);
		const target = cards.find(c => c.id === targetId);
		if (!source || !target) return false;

		if (!source.relations.links.includes(targetId)) {
			source.relations.links.push(targetId);
			source.relations.type = 'custom';
		}
		if (!target.relations.links.includes(sourceId)) {
			target.relations.links.push(sourceId);
			target.relations.type = 'custom';
		}
		return true;
	}

	/**
	 * 移除手动关联
	 */
	removeManualRelation(sourceId: CardId, targetId: CardId, cards: CardData[]): boolean {
		const source = cards.find(c => c.id === sourceId);
		const target = cards.find(c => c.id === targetId);
		if (!source || !target) return false;

		source.relations.links = source.relations.links.filter(id => id !== targetId);
		target.relations.links = target.relations.links.filter(id => id !== sourceId);
		return true;
	}
}
