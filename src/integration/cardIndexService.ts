/**
 * 卡片索引服务 - 扫描全库卡片，维护实时索引
 *
 * - 插件加载时异步扫描所有 Markdown 文件
 * - 监听文件变更（创建/修改/删除）增量更新
 * - 按笔记路径分组缓存，供侧边栏使用
 */

import { Plugin, TFile, MetadataCache } from 'obsidian';
import { CardData, CardMarker } from '../types';
import { extractCardsFromText, extractFrontmatter } from '../parser/markdownParser';

/** 笔记下的卡片集合 */
export interface NoteCardEntry {
	file: TFile;
	cards: CardData[];
	markers: CardMarker[];
}

/** 索引变更回调 */
export type IndexChangeCallback = () => void;

/**
 * 卡片索引服务
 */
export class CardIndexService {
	private plugin: Plugin;
	private index: Map<string, NoteCardEntry> = new Map();
	private onChangeCallbacks: IndexChangeCallback[] = [];
	private scanning = false;
	private scanPromise: Promise<void> | null = null;

	constructor(plugin: Plugin) {
		this.plugin = plugin;
	}

	// ===== 生命周期 =====

	/**
	 * 启动服务：初始扫描 + 注册文件监听
	 */
	async start(): Promise<void> {
		await this.fullScan();
		this.registerFileEvents();
	}

	/**
	 * 停止服务
	 */
	stop(): void {
		this.index.clear();
		this.onChangeCallbacks = [];
	}

	/**
	 * 订阅索引变更
	 */
	onChange(cb: IndexChangeCallback): void {
		this.onChangeCallbacks.push(cb);
	}

	// ===== 查询接口 =====

	/**
	 * 获取所有带卡片的笔记条目（按笔记名排序）
	 */
	getAllEntries(): NoteCardEntry[] {
		return Array.from(this.index.values())
			.sort((a, b) => a.file.basename.localeCompare(b.file.basename));
	}

	/**
	 * 获取指定笔记的卡片
	 */
	getCardsForFile(file: TFile): CardData[] {
		return this.index.get(file.path)?.cards || [];
	}

	/**
	 * 获取卡片总数
	 */
	get totalCards(): number {
		let count = 0;
		for (const entry of this.index.values()) {
			count += entry.cards.length;
		}
		return count;
	}

	/**
	 * 获取笔记总数（有卡片的）
	 */
	get totalNotes(): number {
		return this.index.size;
	}

	/**
	 * 是否正在扫描
	 */
	get isScanning(): boolean {
		return this.scanning;
	}

	// ===== 扫描 =====

	/**
	 * 全量扫描 vault
	 */
	async fullScan(): Promise<void> {
		if (this.scanPromise) return this.scanPromise;

		this.scanning = true;
		this.scanPromise = this.doFullScan().finally(() => {
			this.scanning = false;
			this.scanPromise = null;
		});

		return this.scanPromise;
	}

	private async doFullScan(): Promise<void> {
		const files = this.plugin.app.vault.getMarkdownFiles();
		const newIndex = new Map<string, NoteCardEntry>();

		// 分批处理避免 UI 卡顿
		const batchSize = 20;
		for (let i = 0; i < files.length; i += batchSize) {
			const batch = files.slice(i, i + batchSize);
			await Promise.all(batch.map(async (file) => {
				try {
					const entry = await this.scanFile(file);
					if (entry && entry.cards.length > 0) {
						newIndex.set(file.path, entry);
					}
				} catch {
					// 跳过无法读取的文件
				}
			}));
		}

		this.index = newIndex;
		this.notifyChange();
	}

	/**
	 * 扫描单个文件
	 */
	private async scanFile(file: TFile): Promise<NoteCardEntry | null> {
		if (!file.extension || file.extension !== 'md') return null;

		const content = await this.plugin.app.vault.read(file);

		// 快速预检：不含卡片标记则跳过
		if (!content.includes('%%CARD_START')) return null;

		const parsed = extractCardsFromText(content);
		if (parsed.cards.length === 0) return null;

		return {
			file,
			cards: parsed.cards,
			markers: parsed.markers,
		};
	}

	// ===== 增量更新 =====

	/**
	 * 重新扫描指定文件
	 */
	private async refreshFile(file: TFile): Promise<void> {
		try {
			const entry = await this.scanFile(file);
			if (entry) {
				this.index.set(file.path, entry);
			} else {
				this.index.delete(file.path);
			}
			this.notifyChange();
		} catch {
			// 读取失败，忽略
		}
	}

	// ===== 文件监听 =====

	private registerFileEvents(): void {
		// 新建文件
		this.plugin.registerEvent(
			this.plugin.app.vault.on('create', (file) => {
				if (file instanceof TFile && file.extension === 'md') {
					this.refreshFile(file);
				}
			}),
		);

		// 修改文件
		this.plugin.registerEvent(
			this.plugin.app.vault.on('modify', (file) => {
				if (file instanceof TFile && file.extension === 'md') {
					this.refreshFile(file);
				}
			}),
		);

		// 删除文件
		this.plugin.registerEvent(
			this.plugin.app.vault.on('delete', (file) => {
				if (file instanceof TFile) {
					this.index.delete(file.path);
					this.notifyChange();
				}
			}),
		);

		// 重命名文件
		this.plugin.registerEvent(
			this.plugin.app.vault.on('rename', (file, oldPath) => {
				if (file instanceof TFile) {
					const entry = this.index.get(oldPath);
					if (entry) {
						this.index.delete(oldPath);
						this.index.set(file.path, { ...entry, file });
					}
					this.notifyChange();
				}
			}),
		);
	}

	// ===== 通知 =====

	private notifyChange(): void {
		for (const cb of this.onChangeCallbacks) {
			try { cb(); } catch { /* 忽略单个回调异常 */ }
		}
	}
}
