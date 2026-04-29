/**
 * 插件设置页 - Obsidian 设置选项卡
 */

import { App, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { CardWriterSettings, DEFAULT_SETTINGS } from './types';

/** 设置变更回调 */
export type SettingsChangeCallback = (settings: CardWriterSettings) => void;

/**
 * 设置选项卡
 */
export class CardWriterSettingTab extends PluginSettingTab {
	private settings: CardWriterSettings;
	private onSettingsChange: SettingsChangeCallback;

	constructor(
		app: App,
		plugin: Plugin,
		settings: CardWriterSettings,
		onSettingsChange: SettingsChangeCallback,
	) {
		super(app, plugin);
		this.settings = { ...settings };
		this.onSettingsChange = onSettingsChange;
	}

	/**
	 * 更新设置引用
	 */
	updateSettings(settings: CardWriterSettings): void {
		this.settings = { ...settings };
	}

	/**
	 * 显示设置页
	 */
	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl('h2', { text: 'Cardinal Writer 设置' });
		containerEl.createEl('p', {
			text: '配置卡片拆分、展示和关联行为。',
			cls: 'setting-item-description',
		});

		// ---- 拆分设置 ----
		containerEl.createEl('h3', { text: '拆分设置' });

		new Setting(containerEl)
			.setName('拆分敏感度')
			.setDesc('控制文本拆分为卡片的粒度。值越高，拆分越细。')
			.addSlider((slider) =>
				slider
					.setLimits(0, 1, 0.1)
					.setValue(this.settings.splitSensitivity)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.settings.splitSensitivity = value;
						this.onSettingsChange(this.settings);
					}),
			);

		new Setting(containerEl)
			.setName('实时拆分')
			.setDesc('在输入文本时自动实时拆分为卡片（实验性功能）')
			.addToggle((toggle) =>
				toggle
					.setValue(this.settings.liveSplit)
					.onChange(async (value) => {
						this.settings.liveSplit = value;
						this.onSettingsChange(this.settings);
					}),
			);

		// ---- 关系设置 ----
		containerEl.createEl('h3', { text: '关系设置' });

		new Setting(containerEl)
			.setName('自动关系构建')
			.setDesc('自动分析卡片间的关联关系（主题、语义）')
			.addToggle((toggle) =>
				toggle
					.setValue(this.settings.autoRelation)
					.onChange(async (value) => {
						this.settings.autoRelation = value;
						this.onSettingsChange(this.settings);
					}),
			);

		// ---- 显示设置 ----
		containerEl.createEl('h3', { text: '显示设置' });

		new Setting(containerEl)
			.setName('卡片显示样式')
			.setDesc('选择卡片在编辑器中的显示样式')
			.addDropdown((dropdown) =>
				dropdown
					.addOption('compact', '紧凑')
					.addOption('expanded', '展开')
					.addOption('minimal', '极简')
					.setValue(this.settings.cardStyle)
					.onChange(async (value: 'compact' | 'expanded' | 'minimal') => {
						this.settings.cardStyle = value;
						this.onSettingsChange(this.settings);
					}),
			);

		// ---- 关系权重 ----
		containerEl.createEl('h3', { text: '关系权重' });

		new Setting(containerEl)
			.setName('上下文关系权重')
			.setDesc('前后顺序关系的重要程度')
			.addSlider((slider) =>
				slider
					.setLimits(0, 1, 0.1)
					.setValue(this.settings.relationWeights.sequential)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.settings.relationWeights.sequential = value;
						this.onSettingsChange(this.settings);
					}),
			);

		new Setting(containerEl)
			.setName('主题关系权重')
			.setDesc('相同标签/标题关系的重要程度')
			.addSlider((slider) =>
				slider
					.setLimits(0, 1, 0.1)
					.setValue(this.settings.relationWeights.topic)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.settings.relationWeights.topic = value;
						this.onSettingsChange(this.settings);
					}),
			);

		new Setting(containerEl)
			.setName('语义关系权重')
			.setDesc('内容语义相似度的重要程度')
			.addSlider((slider) =>
				slider
					.setLimits(0, 1, 0.1)
					.setValue(this.settings.relationWeights.semantic)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.settings.relationWeights.semantic = value;
						this.onSettingsChange(this.settings);
					}),
			);

		// ---- 操作 ----
		containerEl.createEl('h3', { text: '操作' });

		new Setting(containerEl)
			.setName('重置为默认设置')
			.setDesc('将所有设置恢复为默认值')
			.addButton((button) =>
				button
					.setButtonText('重置')
					.setWarning()
					.onClick(async () => {
						this.settings = { ...DEFAULT_SETTINGS };
						this.onSettingsChange(this.settings);
						this.display(); // 刷新 UI
					}),
			);
	}
}
