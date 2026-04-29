/**
 * 卡片管理器 - 负责卡片的增删改查、排序、批量操作
 */

import { CardData, CardId, CardRelation, NoteCardMeta } from '../types';
import { generateCardId, extractTitle, detectCardType } from '../parser/markdownParser';
import { generateUniqueCardId } from '../parser/cardSerializer';

/** 卡片变更回调 */
export type CardChangeAction = 'create' | 'update' | 'delete' | 'reorder';
export type CardChangeCallback = (action: CardChangeAction, cards: CardData[]) => void;

/**
 * 卡片管理器类
 */
export class CardManager {
	private cards: Map<CardId, CardData> = new Map();
	private orderedIds: CardId[] = [];
	private onChangeCallbacks: CardChangeCallback[] = [];

	constructor(cards: CardData[] = []) {
		this.loadCards(cards);
	}

	/**
	 * 加载卡片列表
	 */
	loadCards(cards: CardData[]): void {
		this.cards.clear();
		this.orderedIds = [];
		for (const card of cards) {
			this.cards.set(card.id, { ...card });
			this.orderedIds.push(card.id);
		}
	}

	/**
	 * 获取所有卡片（按顺序）
	 */
	getAllCards(): CardData[] {
		return this.orderedIds.map(id => this.cards.get(id)!).filter(Boolean);
	}

	/**
	 * 获取卡片数量
	 */
	get count(): number {
		return this.cards.size;
	}

	/**
	 * 根据 ID 获取卡片
	 */
	getCard(id: CardId): CardData | undefined {
		return this.cards.get(id);
	}

	/**
	 * 添加新卡片
	 */
	addCard(
		content: string,
		options: {
			afterId?: CardId;
			title?: string;
			type?: CardData['type'];
		} = {},
	): CardData {
		const existingIds = new Set(this.cards.keys());
		const id = generateUniqueCardId(existingIds);
		const title = options.title || extractTitle(content);
		const type = options.type || detectCardType(content);

		const card: CardData = {
			id,
			title,
			content,
			type,
			relations: { links: [], type: 'default' },
			createdAt: Date.now(),
			updatedAt: Date.now(),
		};

		this.cards.set(id, card);

		if (options.afterId && this.orderedIds.includes(options.afterId)) {
			const index = this.orderedIds.indexOf(options.afterId);
			this.orderedIds.splice(index + 1, 0, id);
			this.updateSequentialRelations();
		} else {
			this.orderedIds.push(id);
			// 更新前后关系
			if (this.orderedIds.length > 1) {
				const prevId = this.orderedIds[this.orderedIds.length - 2];
				const prevCard = this.cards.get(prevId);
				if (prevCard) {
					prevCard.relations.next = id;
					card.relations.prev = prevId;
				}
			}
		}

		this.notifyChange('create', [card]);
		return card;
	}

	/**
	 * 更新卡片内容
	 */
	updateCard(id: CardId, updates: Partial<Pick<CardData, 'title' | 'content' | 'type' | 'relations'>>): CardData | null {
		const card = this.cards.get(id);
		if (!card) return null;

		if (updates.title !== undefined) card.title = updates.title;
		if (updates.content !== undefined) {
			card.content = updates.content;
			if (!updates.title) card.title = extractTitle(card.content);
			if (!updates.type) card.type = detectCardType(card.content);
		}
		if (updates.type !== undefined) card.type = updates.type;
		if (updates.relations !== undefined) card.relations = updates.relations;

		card.updatedAt = Date.now();
		this.notifyChange('update', [card]);
		return card;
	}

	/**
	 * 删除卡片
	 */
	deleteCard(id: CardId): boolean {
		if (!this.cards.has(id)) return false;

		// 更新关联关系
		const card = this.cards.get(id)!;
		if (card.relations.prev) {
			const prevCard = this.cards.get(card.relations.prev);
			if (prevCard) {
				prevCard.relations.next = card.relations.next;
			}
		}
		if (card.relations.next) {
			const nextCard = this.cards.get(card.relations.next);
			if (nextCard) {
				nextCard.relations.prev = card.relations.prev;
			}
		}

		// 移除其他卡片中的链接引用
		for (const [, otherCard] of this.cards) {
			if (otherCard.id !== id) {
				otherCard.relations.links = otherCard.relations.links.filter(l => l !== id);
			}
		}

		this.cards.delete(id);
		const orderIndex = this.orderedIds.indexOf(id);
		if (orderIndex > -1) this.orderedIds.splice(orderIndex, 1);

		this.notifyChange('delete', []);
		return true;
	}

	/**
	 * 重新排序卡片
	 */
	reorderCards(newOrder: CardId[]): void {
		// 验证所有 ID 都存在
		const valid = newOrder.every(id => this.cards.has(id));
		if (!valid || newOrder.length !== this.orderedIds.length) return;

		this.orderedIds = [...newOrder];
		this.updateSequentialRelations();
		this.notifyChange('reorder', this.getAllCards());
	}

	/**
	 * 移动卡片到新位置
	 */
	moveCard(cardId: CardId, targetIndex: number): void {
		const currentIndex = this.orderedIds.indexOf(cardId);
		if (currentIndex === -1) return;

		this.orderedIds.splice(currentIndex, 1);
		const insertIndex = Math.min(targetIndex, this.orderedIds.length);
		this.orderedIds.splice(insertIndex, 0, cardId);
		this.updateSequentialRelations();
		this.notifyChange('reorder', this.getAllCards());
	}

	/**
	 * 批量删除卡片
	 */
	deleteCards(ids: CardId[]): void {
		for (const id of ids) {
			this.deleteCard(id);
		}
	}

	/**
	 * 获取当前卡片的 NoteCardMeta
	 */
	getCardMeta(): NoteCardMeta {
		return {
			'cardinal-writer': true,
			cards: this.getAllCards().map(c => ({
				id: c.id,
				title: c.title,
				type: c.type,
				relations: c.relations,
			})),
		};
	}

	/**
	 * 订阅卡片变更
	 */
	onChange(callback: CardChangeCallback): () => void {
		this.onChangeCallbacks.push(callback);
		return () => {
			this.onChangeCallbacks = this.onChangeCallbacks.filter(cb => cb !== callback);
		};
	}

	/**
	 * 更新所有卡片的顺序关系
	 */
	private updateSequentialRelations(): void {
		for (let i = 0; i < this.orderedIds.length; i++) {
			const card = this.cards.get(this.orderedIds[i]);
			if (!card) continue;

			card.relations.prev = i > 0 ? this.orderedIds[i - 1] : undefined;
			card.relations.next = i < this.orderedIds.length - 1 ? this.orderedIds[i + 1] : undefined;
		}
	}

	/**
	 * 通知变更
	 */
	private notifyChange(action: CardChangeAction, cards: CardData[]): void {
		for (const callback of this.onChangeCallbacks) {
			callback(action, cards);
		}
	}
}
