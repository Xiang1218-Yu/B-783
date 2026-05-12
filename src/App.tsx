import { useCallback, useMemo, useState } from 'react'
import DocumentRenderer from './components/DocumentRenderer'
import FileUploader from './components/FileUploader'
import HandwritingSettings, {
  type HandwritingConfig,
  defaultHandwritingConfig,
} from './components/HandwritingSettings'
import { type ParseProgress, type ParseStage, type ParsedDocument, parseDocument } from './modules/parser'

type FileMeta = {
	name: string
	size: string
	type: string
}

const App = () => {
	const [selectedFile, setSelectedFile] = useState<File | null>(null)
	const [document, setDocument] = useState<ParsedDocument | null>(null)
	const [progress, setProgress] = useState<ParseProgress | null>(null)
	const [error, setError] = useState<string | null>(null)
	// 手写体配置状态
	const [handwritingConfig, setHandwritingConfig] = useState<HandwritingConfig>(defaultHandwritingConfig)

	const fileMeta = useMemo<FileMeta | null>(() => {
		if (!selectedFile) {
			return null
		}

		return {
			name: selectedFile.name,
			size: formatFileSize(selectedFile.size),
			type: selectedFile.type || '未知',
		}
	}, [selectedFile])

	const handleFileSelected = useCallback(async (file: File) => {
		setSelectedFile(file)
		setDocument(null)
		setError(null)
		setProgress({ stage: 'loading', progress: 0, message: '准备中' })

		try {
			const parsed = await parseDocument(file, { onProgress: setProgress })
			setDocument(parsed)
		} catch (err) {
			setError(err instanceof Error ? err.message : '文件解析失败')
			setProgress({ stage: 'idle', progress: 0 })
		}
	}, [])

	return (
		<div className='app'>
			<header className='app-header'>
				<div>
					<div className='app-title'>电子文档转手写字体展示工具</div>
					<div className='app-subtitle'>React + Vite 前端实现</div>
				</div>
				<div className='app-status'>{document ? '已解析' : '空闲'}</div>
			</header>

			<main className='app-main'>
				<section className='panel panel-left'>
					<h2>导入</h2>
					<FileUploader onFileSelected={handleFileSelected} />

					{fileMeta && (
						<div className='file-meta'>
							<div>
								<span className='label'>名称</span>
								<span>{fileMeta.name}</span>
							</div>
							<div>
								<span className='label'>类型</span>
								<span>{fileMeta.type}</span>
							</div>
							<div>
								<span className='label'>大小</span>
								<span>{fileMeta.size}</span>
							</div>
						</div>
					)}

					{progress && (
						<div className='progress'>
							<div className='progress-track'>
								<div className='progress-fill' style={{ width: `${progress.progress}%` }} />
							</div>
							<div className='progress-meta'>
								<span className='progress-stage'>{getStageLabel(progress.stage)}</span>
								<span className='progress-message'>{progress.message ?? '处理中'}</span>
							</div>
						</div>
					)}

					{error && <div className='error'>{error}</div>}

					{/* 手写体设置面板 */}
					{document && (
						<HandwritingSettings
							config={handwritingConfig}
							onChange={setHandwritingConfig}
						/>
					)}
				</section>

				<section className='panel panel-right'>
					<DocumentRenderer document={document} handwritingConfig={handwritingConfig} />
				</section>
			</main>
		</div>
	)
}

const formatFileSize = (size: number) => {
	if (size < 1024) {
		return `${size} 字节`
	}

	const kb = size / 1024
	if (kb < 1024) {
		return `${kb.toFixed(1)} KB`
	}

	const mb = kb / 1024
	return `${mb.toFixed(1)} MB`
}

const getStageLabel = (stage: ParseStage) => {
	switch (stage) {
		case 'idle':
			return '空闲'
		case 'loading':
			return '加载中'
		case 'parsing':
			return '解析中'
		case 'done':
			return '完成'
		default:
			return '处理中'
	}
}

export default App
