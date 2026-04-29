/**
 * 卡片序列化器 - 负责卡片数据的序列化与反序列化
 */

import { CardData, CardRelation, NoteCardMeta, CARD_MARKER } from '../types';
import { generateCardId } from './markdownParser';

/**
 * 将卡片数据序列化为 YAML frontmatter 元数据块
 */
export function serializeCardMeta(cards: CardData[]): NoteCardMeta {
	return {
		'cardinal-writer': true,
		cards: cards.map(c => ({
			id: c.id,
			title: c.title,
			type: c.type,
			relations: c.relations,
		})),
	};
}

/**
 * 将 NoteCardMeta 序列化为 frontmatter 文本
 */
export function serializeMetaToFrontmatter(meta: NoteCardMeta): string {
	const lines: string[] = ['---'];
	lines.push('cardinal-writer: true');
	lines.push('cards:');

	for (const card of meta.cards) {
		lines.push(`  - id: ${card.id}`);
		lines.push(`    title: "${escapeYamlValue(card.title)}"`);
		lines.push(`    type: ${card.type}`);
		lines.push('    relations:');
		if (card.relations.prev) lines.push(`      prev: ${card.relations.prev}`);
		if (card.relations.next) lines.push(`      next: ${card.relations.next}`);
		if (card.relations.links.length > 0) {
			lines.push(`      links: [${card.relations.links.join(', ')}]`);
		}
		lines.push(`      type: ${card.relations.type}`);
	}

	lines.push('---');
	return lines.join('\n');
}

function escapeYamlValue(value: string): string {
	return value.replace(/"/g, '\\"');
}

/**
 * 从 frontmatter 文本解析 NoteCardMeta
 */
export function parseFrontmatterToMeta(frontmatter: string): NoteCardMeta | null {
	try {
		// 简单 YAML 解析
		const meta: NoteCardMeta = {
			'cardinal-writer': false,
			cards: [],
		};

		const lines = frontmatter.split('\n');
		let inCards = false;
		let currentCard: Partial<NoteCardMeta['cards'][0]> | null = null;
		let inRelations = false;

		for (const line of lines) {
			const trimmed = line.trim();

			if (trimmed === 'cardinal-writer: true') {
				meta['cardinal-writer'] = true;
				continue;
			}

			if (trimmed === 'cards:') {
				inCards = true;
				continue;
			}

			if (inCards) {
				if (trimmed.startsWith('- id:')) {
					if (currentCard && currentCard.id) {
						meta.cards.push(currentCard as NoteCardMeta['cards'][0]);
					}
					currentCard = {
						id: trimmed.replace('- id:', '').trim(),
						title: '',
						type: 'default',
						relations: { links: [], type: 'default' },
					};
					inRelations = false;
					continue;
				}

				if (currentCard && trimmed.startsWith('title:')) {
					currentCard.title = trimmed.replace('title:', '').trim().replace(/^"(.*)"$/, '$1');
					continue;
				}

				if (currentCard && trimmed.startsWith('type:')) {
					currentCard.type = trimmed.replace('type:', '').trim() as CardData['type'];
					continue;
				}

				if (currentCard && trimmed === 'relations:') {
					inRelations = true;
					continue;
				}

				if (currentCard && inRelations) {
					if (trimmed.startsWith('prev:')) {
						currentCard.relations!.prev = trimmed.replace('prev:', '').trim();
					} else if (trimmed.startsWith('next:')) {
						currentCard.relations!.next = trimmed.replace('next:', '').trim();
					} else if (trimmed.startsWith('links:')) {
						const linksStr = trimmed.replace('links:', '').trim();
						const linkMatch = linksStr.match(/\[([^\]]*)\]/);
						if (linkMatch) {
							currentCard.relations!.links = linkMatch[1]
								.split(',')
								.map(s => s.trim())
								.filter(Boolean);
						}
					} else if (trimmed.startsWith('type:')) {
						currentCard.relations!.type = trimmed.replace('type:', '').trim() as CardRelation['type'];
					}
				}
			}
		}

		if (currentCard && currentCard.id) {
			meta.cards.push(currentCard as NoteCardMeta['cards'][0]);
		}

		return meta['cardinal-writer'] ? meta : null;
	} catch {
		return null;
	}
}

/**
 * 合并 frontmatter：保留原始内容，更新卡片元数据
 */
export function mergeFrontmatter(
	originalFrontmatter: string | null,
	meta: NoteCardMeta,
): string {
	if (originalFrontmatter) {
		// 替换 frontmatter 中的 cards 部分
		const lines = originalFrontmatter.split('\n');
		const newLines: string[] = [];
		let inCards = false;

		for (const line of lines) {
			if (line.trim() === 'cards:') {
				inCards = true;
				// 将在后面插入新的 cards 数据
				continue;
			}
			if (inCards) {
				// 检查是否退出 cards 块（缩进减少或无缩进）
				if (line.trim() === '' || !line.startsWith(' ') || line.startsWith('---')) {
					inCards = false;
					// 插入新的卡片数据
					newLines.push('cards:');
					for (const card of meta.cards) {
						newLines.push(`  - id: ${card.id}`);
						newLines.push(`    title: "${escapeYamlValue(card.title)}"`);
						newLines.push(`    type: ${card.type}`);
						newLines.push('    relations:');
						if (card.relations.prev) newLines.push(`      prev: ${card.relations.prev}`);
						if (card.relations.next) newLines.push(`      next: ${card.relations.next}`);
						if (card.relations.links.length > 0) {
							newLines.push(`      links: [${card.relations.links.join(', ')}]`);
						}
						newLines.push(`      type: ${card.relations.type}`);
					}
					// 添加 'cardinal-writer: true' 如果还没有
					if (!originalFrontmatter.includes('cardinal-writer: true')) {
						newLines.push('cardinal-writer: true');
					}
				}
				if (!inCards) {
					newLines.push(line);
				}
				continue;
			}
			newLines.push(line);
		}

		return newLines.join('\n');
	} else {
		// 创建新的 frontmatter
		return serializeMetaToFrontmatter(meta);
	}
}

/**
 * 生成唯一的卡片 ID（带前缀防冲突）
 */
export function generateUniqueCardId(existingIds: Set<string>): string {
	let id = generateCardId();
	while (existingIds.has(id)) {
		id = generateCardId();
	}
	return id;
}
