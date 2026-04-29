/**
 * 语义化文本拆分引擎
 * 
 * 核心算法：基于 Markdown 结构 + 文本语义特征的规则引擎
 * - 非固定长度切分，基于语义/结构智能拆分
 * - 识别 Markdown 标题、段落、列表、代码块等原生结构
 * - 按单一完整观点/信息单元拆分
 */

import {
	CardData,
	CardType,
	SplitResult,
	CardWriterSettings,
	DEFAULT_SETTINGS,
} from '../types';
import { parseToBlocks, generateCardId, extractTitle, detectCardType, extractFrontmatter, serializeCardToMarker } from '../parser/markdownParser';

/** 拆分配置 */
export interface SplitConfig {
	sensitivity: number; // 0-1, 越高越激进
	preserveCodeBlocks: boolean;
	preserveQuotes: boolean;
	maxCardLength: number;
}

const DEFAULT_SPLIT_CONFIG: SplitConfig = {
	sensitivity: 0.5,
	preserveCodeBlocks: true,
	preserveQuotes: true,
	maxCardLength: 2000,
};

/**
 * 将文本按语义拆分为卡片
 */
export function splitTextToCards(
	text: string,
	config: Partial<SplitConfig> = {},
	settings: CardWriterSettings = DEFAULT_SETTINGS,
): SplitResult {
	const mergedConfig: SplitConfig = { ...DEFAULT_SPLIT_CONFIG, ...config, sensitivity: settings.splitSensitivity };

	const { frontmatter, body } = extractFrontmatter(text);
	const blocks = parseToBlocks(body);
	const cards: CardData[] = [];
	const markers: CardMarker[] = [];
	const blockLines = body.split('\n');

	// 累加器：用于合并相邻的小段落
	let accumulatedContent: string[] = [];
	let accumulatedStartLine = 0;

	function flushAccumulator(): void {
		if (accumulatedContent.length === 0) return;
		const content = accumulatedContent.join('\n');
		const card = createCard(content, detectCardType(content));
		card.createdAt = Date.now();
		card.updatedAt = Date.now();
		cards.push(card);
		accumulatedContent = [];
	}

	for (const block of blocks) {
		// 保护不可拆分的最小单元
		if (mergedConfig.preserveCodeBlocks && block.type === 'code') {
			flushAccumulator();
			const card = createCard(block.content, 'code');
			card.createdAt = Date.now();
			card.updatedAt = Date.now();
			cards.push(card);
			continue;
		}

		if (mergedConfig.preserveQuotes && block.type === 'quote') {
			flushAccumulator();
			const card = createCard(block.content, 'quote');
			card.createdAt = Date.now();
			card.updatedAt = Date.now();
			cards.push(card);
			continue;
		}

		// 标题总是触发新卡片
		if (block.type === 'heading') {
			flushAccumulator();
			if (accumulatedContent.length === 0) {
				accumulatedContent = [block.content];
				accumulatedStartLine = block.startLine;
			} else {
				const card = createCard(block.content, 'heading');
				card.createdAt = Date.now();
				card.updatedAt = Date.now();
				cards.push(card);
			}
			continue;
		}

		// 列表块
		if (block.type === 'list') {
			flushAccumulator();
			const card = createCard(block.content, 'list');
			card.createdAt = Date.now();
			card.updatedAt = Date.now();
			cards.push(card);
			continue;
		}

		// 表格
		if (block.type === 'table') {
			flushAccumulator();
			const card = createCard(block.content, 'default');
			card.createdAt = Date.now();
			card.updatedAt = Date.now();
			cards.push(card);
			continue;
		}

		// 段落：根据敏感度决定是否合并
		if (block.type === 'paragraph') {
			const mergedContent = [...accumulatedContent, block.content].join('\n\n');
			const shouldSplit = shouldSplitParagraph(
				accumulatedContent,
				block.content,
				mergedConfig.sensitivity,
				mergedConfig.maxCardLength,
			);

			if (shouldSplit && accumulatedContent.length > 0) {
				flushAccumulator();
				accumulatedContent = [block.content];
				accumulatedStartLine = block.startLine;
			} else {
				if (accumulatedContent.length === 0) {
					accumulatedStartLine = block.startLine;
				}
				accumulatedContent.push(block.content);
			}
			continue;
		}

		// thematicBreak: 分隔符触发新卡片
		if (block.type === 'thematicBreak') {
			flushAccumulator();
			continue;
		}

		// 默认：flush 并创建新卡片
		flushAccumulator();
		const card = createCard(block.content, 'default');
		card.createdAt = Date.now();
		card.updatedAt = Date.now();
		cards.push(card);
	}

	flushAccumulator();

	// 建立顺序关系
	for (let i = 0; i < cards.length; i++) {
		if (i > 0) cards[i].relations.prev = cards[i - 1].id;
		if (i < cards.length - 1) cards[i].relations.next = cards[i + 1].id;
	}

	// 生成 markers
	const fullTextParts: string[] = [];
	if (frontmatter) {
		fullTextParts.push(`---\n${frontmatter}\n---`);
	}

	let lineOffset = frontmatter ? frontmatter.split('\n').length + 3 : 0; // approx

	for (const card of cards) {
		const markerText = serializeCardToMarker(card);
		fullTextParts.push(markerText);

		const cardLines = markerText.split('\n').length;
		markers.push({
			id: card.id,
			startLine: lineOffset,
			endLine: lineOffset + cardLines - 1,
			title: card.title,
			type: card.type,
		});
		lineOffset += cardLines + 1;
	}

	return {
		cards,
		markers,
		fullText: fullTextParts.join('\n\n'),
	};
}

/**
 * 判断是否应该拆分段落
 */
function shouldSplitParagraph(
	accumulated: string[],
	newParagraph: string,
	sensitivity: number,
	maxLength: number,
): boolean {
	// 如果累积内容为空，不拆分
	if (accumulated.length === 0) return false;

	const mergedLength = [...accumulated, newParagraph].join('\n\n').length;

	// 超过最大长度强制拆分
	if (mergedLength > maxLength) return true;

	// 基于敏感度的启发式判断
	// 敏感度越高，越容易拆分
	const threshold = 1 - sensitivity;

	// 如果新段落较短（少于3句），倾向于合并
	const sentenceCount = (newParagraph.match(/[。！？.!?]/g) || []).length;
	if (sentenceCount <= 1 && sensitivity < 0.7) return false;

	// 如果累积段落数超过阈值，拆分
	const maxAccumulated = Math.max(2, Math.floor(4 * threshold));
	if (accumulated.length >= maxAccumulated) return true;

	// 如果新段落以转折词开头，拆分
	const transitionWords = ['但是', '然而', '不过', '另一方面', '此外', '更重要的是', '然而', '但是', '因此', '所以'];
	if (transitionWords.some(w => newParagraph.startsWith(w))) return true;

	return false;
}

/**
 * 创建卡片对象
 */
function createCard(content: string, type: CardType): CardData {
	const title = extractTitle(content);
	return {
		id: generateCardId(),
		title,
		content,
		type,
		relations: { links: [], type: 'default' },
		createdAt: Date.now(),
		updatedAt: Date.now(),
	};
}

// 重新导出 CardMarker 用于返回类型
import { CardMarker } from '../types';
