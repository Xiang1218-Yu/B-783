// 手写体设置类型定义
export type PaperTheme = 'white' | 'beige' | 'parchment' | 'grid' | 'lined'
export type InkColor = 'black' | 'blue' | 'brown' | 'gray' | 'green'

// 手写体配置接口
export interface HandwritingConfig {
  strokeWidth: number      // 笔迹粗细 (1-5)
  paperTheme: PaperTheme   // 纸张主题
  inkColor: InkColor       // 墨水颜色
}

// 默认配置
export const defaultHandwritingConfig: HandwritingConfig = {
  strokeWidth: 2,
  paperTheme: 'white',
  inkColor: 'black',
}

// 组件属性类型
interface HandwritingSettingsProps {
  config: HandwritingConfig
  onChange: (config: HandwritingConfig) => void
}

// 纸张主题选项配置
const paperThemeOptions: { value: PaperTheme; label: string; preview: string }[] = [
  { value: 'white', label: '白纸', preview: '#ffffff' },
  { value: 'beige', label: '米黄纸', preview: '#f5f0e1' },
  { value: 'parchment', label: '羊皮纸', preview: '#e8dcc8' },
  { value: 'grid', label: '方格纸', preview: '#ffffff' },
  { value: 'lined', label: '横线纸', preview: '#ffffff' },
]

// 墨水颜色选项配置
const inkColorOptions: { value: InkColor; label: string; color: string }[] = [
  { value: 'black', label: '黑色墨水', color: '#1f1f1f' },
  { value: 'blue', label: '蓝色墨水', color: '#1e40af' },
  { value: 'brown', label: '棕色墨水', color: '#78350f' },
  { value: 'gray', label: '灰色墨水', color: '#4b5563' },
  { value: 'green', label: '绿色墨水', color: '#166534' },
]

/**
 * 手写体设置控制面板组件
 * 提供笔迹粗细调节、纸张主题选择、墨水颜色选择功能
 */
const HandwritingSettings = ({ config, onChange }: HandwritingSettingsProps) => {
  // 更新单个配置项
  const updateConfig = <K extends keyof HandwritingConfig>(
    key: K,
    value: HandwritingConfig[K]
  ) => {
    onChange({ ...config, [key]: value })
  }

  return (
    <div className='handwriting-settings'>
      <h3 className='settings-title'>手写体设置</h3>

      {/* 笔迹粗细控制 */}
      <div className='setting-group'>
        <label className='setting-label'>
          笔迹粗细: <span className='setting-value'>{config.strokeWidth}px</span>
        </label>
        <input
          type='range'
          min='1'
          max='5'
          step='0.5'
          value={config.strokeWidth}
          onChange={(e) => updateConfig('strokeWidth', Number.parseFloat(e.target.value))}
          className='stroke-slider'
        />
        <div className='stroke-preview'>
          {[1, 2, 3, 4, 5].map((width) => (
            <div
              key={width}
              className={`stroke-dot ${config.strokeWidth >= width ? 'active' : ''}`}
              style={{ width: `${width * 2}px`, height: `${width * 2}px` }}
            />
          ))}
        </div>
      </div>

      {/* 纸张主题选择 */}
      <div className='setting-group'>
        <label className='setting-label'>纸张主题</label>
        <div className='theme-grid'>
          {paperThemeOptions.map((option) => (
            <button
              key={option.value}
              onClick={() => updateConfig('paperTheme', option.value)}
              className={`theme-btn ${config.paperTheme === option.value ? 'active' : ''}`}
              title={option.label}
            >
              <div
                className={`theme-preview paper-${option.value}`}
                style={{ backgroundColor: option.preview }}
              />
              <span className='theme-name'>{option.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 墨水颜色选择 */}
      <div className='setting-group'>
        <label className='setting-label'>墨水颜色</label>
        <div className='ink-grid'>
          {inkColorOptions.map((option) => (
            <button
              key={option.value}
              onClick={() => updateConfig('inkColor', option.value)}
              className={`ink-btn ${config.inkColor === option.value ? 'active' : ''}`}
              title={option.label}
            >
              <div
                className='ink-preview'
                style={{ backgroundColor: option.color }}
              />
              <span className='ink-name'>{option.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export default HandwritingSettings
