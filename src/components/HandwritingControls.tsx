// 手写体控制面板组件
// 提供笔迹粗细滑块和纸张背景主题选择功能

type HandwritingControlsProps = {
	// 当前笔迹粗细值
	strokeWidth: number
	// 笔迹粗细变更回调
	onStrokeWidthChange: (value: number) => void
	// 当前纸张主题
	paperTheme: string
	// 纸张主题变更回调
	onPaperThemeChange: (theme: string) => void
}

// 纸张主题配置
const paperThemes = [
	{ id: 'white', name: '白纸', description: '纯净白色纸张' },
	{ id: 'yellow', name: '米黄', description: '护眼米黄色' },
	{ id: 'parchment', name: '羊皮纸', description: '复古羊皮质感' },
	{ id: 'kraft', name: '牛皮纸', description: '怀旧牛皮纸色' },
	{ id: 'lined', name: '横线纸', description: '学校作业本' },
]

const HandwritingControls = ({
	strokeWidth,
	onStrokeWidthChange,
	paperTheme,
	onPaperThemeChange,
}: HandwritingControlsProps) => {
	return (
		<div className='handwriting-controls'>
			<div className='controls-section'>
				<h3 className='controls-title'>笔迹设置</h3>
				<div className='control-item'>
					<label className='control-label'>
						<span>笔迹粗细</span>
						<span className='control-value'>{strokeWidth.toFixed(1)}</span>
					</label>
					<input
						type='range'
						min='1'
						max='5'
						step='0.1'
						value={strokeWidth}
						onChange={(e) => onStrokeWidthChange(Number.parseFloat(e.target.value))}
						className='stroke-slider'
					/>
					<div className='slider-marks'>
						<span>细</span>
						<span>粗</span>
					</div>
				</div>
			</div>

			<div className='controls-section'>
				<h3 className='controls-title'>纸张主题</h3>
				<div className='theme-options'>
					{paperThemes.map((theme) => (
						<button
							key={theme.id}
							type='button'
							className={`theme-option paper-theme-${theme.id}${paperTheme === theme.id ? ' active' : ''}`}
							onClick={() => onPaperThemeChange(theme.id)}
							title={theme.description}>
							<span className='theme-preview' />
							<span className='theme-name'>{theme.name}</span>
						</button>
					))}
				</div>
			</div>
		</div>
	)
}

export default HandwritingControls
