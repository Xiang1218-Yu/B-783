import type { ChangeEvent } from 'react'

// 纸张主题类型
export type PaperTheme = 'cream' | 'white' | 'parchment'

// 笔迹设置
export type PenSettings = {
	strokeWidth: number // 笔迹粗细 1~6
	paperTheme: PaperTheme
}

type PaperSettingsProps = {
	value: PenSettings
	onChange: (settings: PenSettings) => void
}

// 纸张主题选项配置
const PAPER_THEMES: Array<{
	id: PaperTheme
	label: string
	description: string
	preview: string
}> = [
	{
		id: 'cream',
		label: '米黄纸',
		description: '温暖米黄，仿旧纸张质感',
		preview: '#faf4e8',
	},
	{
		id: 'white',
		label: '白纸',
		description: '纯净白色，清晰易读',
		preview: '#ffffff',
	},
	{
		id: 'parchment',
		label: '羊皮纸',
		description: '古旧羊皮纸，复古手感',
		preview: '#f0e2c4',
	},
]

const PaperSettings = ({ value, onChange }: PaperSettingsProps) => {
	// 笔迹粗细滑动条
	const handleStrokeChange = (e: ChangeEvent<HTMLInputElement>) => {
		onChange({ ...value, strokeWidth: Number(e.target.value) })
	}

	// 纸张主题选择
	const handleThemeChange = (theme: PaperTheme) => {
		onChange({ ...value, paperTheme: theme })
	}

	return (
		<div className='paper-settings'>
			{/* 笔迹粗细控制 */}
			<div className='settings-section'>
				<h3 className='settings-title'>笔迹粗细</h3>
				<div className='stroke-control'>
					<input
						type='range'
						className='stroke-slider'
						min={1}
						max={6}
						step={0.5}
						value={value.strokeWidth}
						onChange={handleStrokeChange}
					/>
					<div className='stroke-labels'>
						<span>细</span>
						<span className='stroke-value'>{value.strokeWidth}</span>
						<span>粗</span>
					</div>
					{/* 笔迹预览 */}
					<div className='stroke-preview'>
						<span
							className='stroke-preview-text'
							style={{ fontWeight: Math.round(value.strokeWidth * 150) }}>
							手写预览
						</span>
					</div>
				</div>
			</div>

			{/* 纸张主题选择 */}
			<div className='settings-section'>
				<h3 className='settings-title'>纸张主题</h3>
				<div className='theme-options'>
					{PAPER_THEMES.map((theme) => (
						<button
							key={theme.id}
							className={`theme-option ${value.paperTheme === theme.id ? 'is-active' : ''}`}
							onClick={() => handleThemeChange(theme.id)}
							type='button'>
							<div
								className='theme-preview'
								style={{ background: theme.preview }}
							/>
							<div className='theme-info'>
								<div className='theme-label'>{theme.label}</div>
								<div className='theme-desc'>{theme.description}</div>
							</div>
						</button>
					))}
				</div>
			</div>
		</div>
	)
}

export default PaperSettings
