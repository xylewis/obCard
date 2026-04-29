/**
 * Markdown 解析器 - 负责解析 Obsidian Markdown 内容
 * 识别标题、段落、列表、代码块等原生结构
 */

import {
	CardData,
	CardId,
	CardMarker,
	CardType,
	CARD_ID_PREFIX,
	CARD_MARKER,
	CardRelation,
} from '../types';

/** 解析结果 */
export interface ParseResult {
	cards: CardData[];
	markers: CardMarker[];
	nonCardContent: string[];
}

/** Markdown 块类型 */
type BlockType = 'heading' | 'paragraph' | 'list' | 'code' | 'quote' | 'thematicBreak' | 'table' | 'html' | 'unknown';

interface TextBlock {
	type: BlockType;
	content: string;
	startLine: number;
	endLine: number;
	level?: number; // heading level
}

/**
 * 全局卡片 ID 生成器
 */
let idCounter = 0;

export function resetIdCounter(): void {
	idCounter = 0;
}

export function generateCardId(): CardId {
	const timestamp = Date.now().toString(36);
	const random = Math.random().toString(36).substring(2, 6);
	idCounter++;
	return `${CARD_ID_PREFIX}${timestamp}${random}${idCounter.toString(36)}`;
}

/**
 * 提取 frontmatter
 */
export function extractFrontmatter(text: string): { frontmatter: string; body: string } {
	const match = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n/);
	if (match) {
		return {
			frontmatter: match[1],
			body: text.substring(match[0].length),
		};
	}
	return { frontmatter: '', body: text };
}

/**
 * 判断一行是否为代码块开始/结束
 */
function isCodeBlockFence(line: string): boolean {
	return /^```|^~~~/.test(line.trim());
}

/**
 * 判断一行是否为 HTML 注释
 */
function isHtmlComment(line: string): boolean {
	return /^\s*<!--/.test(line.trim()) || /-->\s*$/.test(line.trim());
}

/**
 * 判断一行是否为卡片标记
 */
function isCardMarker(line: string): boolean {
	return line.includes(CARD_MARKER.START) || line.includes(CARD_MARKER.END);
}

/**
 * 将文本按行分割并归类为结构化块
 */
export function parseToBlocks(text: string): TextBlock[] {
	const lines = text.split('\n');
	const blocks: TextBlock[] = [];
	let currentBlock: TextBlock | null = null;
	let inCodeBlock = false;
	let codeFence = '';

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const lineNum = i;

		// 检测代码块
		if (!inCodeBlock && isCodeBlockFence(line)) {
			if (currentBlock) {
				blocks.push(currentBlock);
				currentBlock = null;
			}
			inCodeBlock = true;
			codeFence = line.trim().startsWith('~~~') ? '~~~' : '```';
			currentBlock = { type: 'code', content: line, startLine: lineNum, endLine: lineNum };
			continue;
		}

		if (inCodeBlock) {
			currentBlock!.content += '\n' + line;
			currentBlock!.endLine = lineNum;
			if (line.trim() === codeFence) {
				inCodeBlock = false;
				blocks.push(currentBlock!);
				currentBlock = null;
			}
			continue;
		}

		// 跳过卡片标记行和 HTML 注释行
		if (isCardMarker(line) || isHtmlComment(line)) {
			if (currentBlock) {
				blocks.push(currentBlock);
				currentBlock = null;
			}
			continue;
		}

		// 跳过空行
		if (line.trim() === '') {
			if (currentBlock) {
				blocks.push(currentBlock);
				currentBlock = null;
			}
			continue;
		}

		const blockType = detectBlockType(line);

		// 如果当前块类型与新行类型不同，结束当前块
		if (currentBlock && currentBlock.type !== blockType) {
			blocks.push(currentBlock);
			currentBlock = null;
		}

		// 对于标题，如果发现新的标题则结束当前块
		if (blockType === 'heading' && currentBlock?.type === 'heading') {
			blocks.push(currentBlock);
			currentBlock = null;
		}

		if (!currentBlock) {
			currentBlock = {
				type: blockType,
				content: line,
				startLine: lineNum,
				endLine: lineNum,
				level: blockType === 'heading' ? getHeadingLevel(line) : undefined,
			};
		} else {
			currentBlock.content += '\n' + line;
			currentBlock.endLine = lineNum;
		}
	}

	if (currentBlock) {
		blocks.push(currentBlock);
	}

	return blocks;
}

/**
 * 检测行类型
 */
function detectBlockType(line: string): BlockType {
	const trimmed = line.trim();

	if (/^#{1,6}\s/.test(trimmed)) return 'heading';
	if (/^[-*+]\s/.test(trimmed) || /^\d+[.)]\s/.test(trimmed)) return 'list';
	if (/^>/.test(trimmed)) return 'quote';
	if (/^---$/.test(trimmed) || /^\*\*\*$/.test(trimmed) || /^___$/.test(trimmed)) return 'thematicBreak';
	if (/^\|.+\|$/.test(trimmed)) return 'table';
	if (/^</.test(trimmed)) return 'html';
	return 'paragraph';
}

/**
 * 获取标题级别
 */
function getHeadingLevel(line: string): number {
	const match = line.trim().match(/^(#{1,6})\s/);
	return match ? match[1].length : 0;
}

/**
 * 从 Markdown 文本中提取已存在的卡片数据
 */
export function extractCardsFromText(text: string): ParseResult {
	const lines = text.split('\n');
	const cards: CardData[] = [];
	const markers: CardMarker[] = [];
	const nonCardContent: string[] = [];

	let i = 0;
	while (i < lines.length) {
		const line = lines[i];

		// 检测卡片开始标记
		if (line.includes(CARD_MARKER.START)) {
			const idMatch = line.match(/id=([^\s%]+)/);
			const cardId = idMatch ? idMatch[1] : generateCardId();

			const cardLines: string[] = [];
			i++;
			while (i < lines.length && !lines[i].includes(CARD_MARKER.END)) {
				cardLines.push(lines[i]);
				i++;
			}

			const content = cardLines.join('\n');
			const title = extractTitle(content);
			const type = detectCardType(content);

			const cardData: CardData = {
				id: cardId,
				title,
				content,
				relations: { links: [], type: 'default' },
				type,
				createdAt: Date.now(),
				updatedAt: Date.now(),
			};

			cards.push(cardData);
			markers.push({
				id: cardId,
				startLine: i - cardLines.length - 1,
				endLine: i,
				title,
				type,
			});

			i++; // 跳过 %%CARD_END%%
			continue;
		}

		nonCardContent.push(line);
		i++;
	}

	return { cards, markers, nonCardContent };
}

/**
 * 从内容中提取标题
 */
export function extractTitle(content: string): string {
	// 优先使用第一个标题
	const headingMatch = content.match(/^#{1,6}\s+(.+)$/m);
	if (headingMatch) return headingMatch[1].trim();

	// 使用第一行文本
	const firstLine = content.split('\n')[0].trim();
	if (firstLine.length > 0) return firstLine.substring(0, 50);

	return '未命名卡片';
}

/**
 * 检测卡片类型
 */
export function detectCardType(content: string): CardType {
	const trimmed = content.trim();
	if (/^```/.test(trimmed) || /^~~~/.test(trimmed)) return 'code';
	if (/^>/.test(trimmed)) return 'quote';
	if (/^#{1,6}\s/.test(trimmed)) return 'heading';
	if (/^[-*+]\s/.test(trimmed) || /^\d+[.)]\s/.test(trimmed)) return 'list';
	return 'default';
}

/**
 * 将卡片数据序列化为 Markdown 标记格式
 */
export function serializeCardToMarker(card: CardData): string {
	const header = `%%CARD_START|id=${card.id}%%`;
	const footer = `%%CARD_END%%`;
	return `${header}\n${card.content}\n${footer}`;
}

/**
 * 将卡片列表序列化为完整笔记
 */
export function serializeCardsToNote(
	frontmatter: string,
	cards: CardData[],
	title: string,
): string {
	const parts: string[] = [];

	// frontmatter
	const cardMetas = cards.map(c => ({
		id: c.id,
		title: c.title,
		type: c.type,
		relations: c.relations,
	}));

	const fmLines = ['---'];
	fmLines.push('cardinal-writer: true');
	fmLines.push('cards:');
	for (const meta of cardMetas) {
		fmLines.push(`  - id: ${meta.id}`);
		fmLines.push(`    title: ${meta.title}`);
		fmLines.push(`    type: ${meta.type}`);
		fmLines.push('    relations:');
		if (meta.relations.prev) fmLines.push(`      prev: ${meta.relations.prev}`);
		if (meta.relations.next) fmLines.push(`      next: ${meta.relations.next}`);
		if (meta.relations.links.length > 0) {
			fmLines.push(`      links: [${meta.relations.links.join(', ')}]`);
		}
		fmLines.push(`      type: ${meta.relations.type}`);
	}
	fmLines.push('---');

	parts.push(fmLines.join('\n'));
	parts.push('');
	parts.push(`# ${title}`);

	// 卡片内容
	for (const card of cards) {
		parts.push('');
		parts.push(`<!-- ${card.title} -->`);
		parts.push(serializeCardToMarker(card));
	}

	return parts.join('\n');
}
