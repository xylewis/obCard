/**
 * Cardinal Writer - 核心类型定义
 */

/** 卡片唯一标识 */
export type CardId = string;

/** 关系类型 */
export type RelationType = 'sequential' | 'topic' | 'semantic' | 'custom' | 'default';

/** 卡片关联关系 */
export interface CardRelation {
	prev?: CardId;
	next?: CardId;
	links: CardId[];
	type: RelationType;
}

/** 卡片类型 */
export type CardType = 'default' | 'heading' | 'list' | 'code' | 'quote';

/** 卡片数据模型 */
export interface CardData {
	id: CardId;
	title: string;
	content: string;
	relations: CardRelation;
	type: CardType;
	createdAt: number;
	updatedAt: number;
}

/** 笔记中的卡片元数据（存储于 frontmatter） */
export interface NoteCardMeta {
	'cardinal-writer': boolean;
	cards: Array<{
		id: CardId;
		title: string;
		type: CardType;
		relations: CardRelation;
	}>;
}

/** 卡片在编辑器中的占位标记 */
export interface CardMarker {
	id: CardId;
	startLine: number;
	endLine: number;
	title: string;
	type: CardType;
}

/** 拆分结果 */
export interface SplitResult {
	cards: CardData[];
	markers: CardMarker[];
	fullText: string;
}

/** 重组模式 */
export type RecomposeMode = 'outline' | 'article' | 'custom';

/** 重组配置 */
export interface RecomposeConfig {
	mode: RecomposeMode;
	cardIds: CardId[];
	title?: string;
	includeRelations?: boolean;
}

/** 重组输出 */
export interface RecomposeResult {
	title: string;
	content: string;
	cards: CardData[];
}

/** 插件设置 */
export interface CardWriterSettings {
	/** 拆分敏感度 (0-1)，越高越倾向拆分 */
	splitSensitivity: number;
	/** 卡片 UI 样式 */
	cardStyle: 'compact' | 'expanded' | 'minimal';
	/** 自动关系构建 */
	autoRelation: boolean;
	/** 实时拆分 */
	liveSplit: boolean;
	/** 关系类型权重 */
	relationWeights: {
		sequential: number;
		topic: number;
		semantic: number;
	};
	/** 卡片标题模板 */
	titleTemplate: string;
}

/** 默认设置 */
export const DEFAULT_SETTINGS: CardWriterSettings = {
	splitSensitivity: 0.5,
	cardStyle: 'expanded',
	autoRelation: true,
	liveSplit: false,
	relationWeights: {
		sequential: 0.4,
		topic: 0.3,
		semantic: 0.3,
	},
	titleTemplate: '卡片 {index}',
};

/** 卡片 ID 前缀 */
export const CARD_ID_PREFIX = 'card_';

/** 卡片标记常量 */
export const CARD_MARKER = {
	START: '%%CARD_START',
	END: '%%CARD_END',
} as const;

/** 插件事件 */
export const PLUGIN_EVENTS = {
	CARD_CREATED: 'cardinal:card-created',
	CARD_UPDATED: 'cardinal:card-updated',
	CARD_DELETED: 'cardinal:card-deleted',
	CARDS_REORDERED: 'cardinal:cards-reordered',
	CARD_SELECTED: 'cardinal:card-selected',
	RELATIONS_UPDATED: 'cardinal:relations-updated',
} as const;
