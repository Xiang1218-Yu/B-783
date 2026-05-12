import { memo, useEffect, useRef, useState } from 'react'
import { Virtuoso } from 'react-virtuoso'
import * as pdfjsLib from 'pdfjs-dist'
import type { Block, DocumentKind, Page, ParsedDocument } from '../modules/parser'
import type { PDFDocumentProxy, PDFPageProxy, TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
import type { HandwritingConfig } from './HandwritingSettings'

type DocumentRendererProps = {
	document: ParsedDocument | null
	handwritingConfig: HandwritingConfig
}

// 虚拟滚动配置
const VIRTUAL_SCROLL_THRESHOLD = 5 // 超过5页时启用虚拟滚动
const OVERSCAN = 2 // 预渲染上下各2个页面

const DocumentRenderer = ({ document, handwritingConfig }: DocumentRendererProps) => {
	if (!document) {
		return <div className='viewer viewer-empty'>尚未加载文档。</div>
	}

	if (document.pages.length === 0) {
		return <div className='viewer viewer-empty'>暂无解析内容。</div>
	}

	const useVirtualScroll = document.pages.length > VIRTUAL_SCROLL_THRESHOLD

	// 根据纸张主题生成 CSS 类名和样式
	const paperThemeClass = `paper-theme-${handwritingConfig.paperTheme}`
	const inkColorClass = `ink-color-${handwritingConfig.inkColor}`
	const strokeWidthStyle = { '--stroke-width': handwritingConfig.strokeWidth } as React.CSSProperties

	if (document.kind === 'pdf') {
		if (!document.pdf) {
			return <div className='viewer viewer-empty'>PDF 元信息缺失。</div>
		}

		// PDF 使用虚拟滚动
		if (useVirtualScroll) {
			return (
				<div className={`viewer pdf-viewer virtual-scroll ${paperThemeClass} ${inkColorClass}`}
					style={strokeWidthStyle}>
					<Virtuoso
						totalCount={document.pages.length}
						overscan={OVERSCAN}
						itemContent={(index) => {
							const page = document.pages[index]
							return (
								<LazyPdfPage
									key={page.id}
									page={page}
									pageIndex={page.pageNumber ?? index + 1}
									pageNumber={page.pageNumber ?? index + 1}
									pdfDoc={document.pdf!.doc}
									scale={document.pdf!.scale}
									handwritingConfig={handwritingConfig}
								/>
							)
						}}
					/>
				</div>
			)
		}

		return (
			<div className={`viewer pdf-viewer ${paperThemeClass} ${inkColorClass}`}
				style={strokeWidthStyle}>
				{document.pages.map((page, index) => (
					<LazyPdfPage
						key={page.id}
						page={page}
						pageIndex={page.pageNumber ?? index + 1}
						pageNumber={page.pageNumber ?? index + 1}
						pdfDoc={document.pdf!.doc}
						scale={document.pdf!.scale}
						handwritingConfig={handwritingConfig}
					/>
				))}
			</div>
		)
	}

	// 非 PDF 文档使用虚拟滚动
	if (useVirtualScroll) {
		return (
			<div className={`viewer virtual-scroll ${paperThemeClass} ${inkColorClass}`}
				style={strokeWidthStyle}>
				<Virtuoso
					totalCount={document.pages.length}
					overscan={OVERSCAN}
					itemContent={(index) => {
						const page = document.pages[index]
						return (
							<MemoizedPageContent
								key={page.id}
								page={page}
								pageIndex={page.pageNumber ?? index + 1}
								kind={document.kind}
								handwritingConfig={handwritingConfig}
							/>
						)
					}}
				/>
			</div>
		)
	}

	return (
		<div className={`viewer ${paperThemeClass} ${inkColorClass}`}
			style={strokeWidthStyle}>
			{document.pages.map((page, index) => (
				<MemoizedPageContent 
					key={page.id} 
					page={page} 
					pageIndex={page.pageNumber ?? index + 1} 
					kind={document.kind}
					handwritingConfig={handwritingConfig}
				/>
			))}
		</div>
	)
}

// 普通页面内容组件（使用 memo 缓存）
type PageContentProps = {
	page: Page
	pageIndex: number
	kind: DocumentKind
	handwritingConfig: HandwritingConfig
}

const PageContent = ({ page, pageIndex, kind, handwritingConfig }: PageContentProps) => {
	const paperThemeClass = `paper-theme-${handwritingConfig.paperTheme}`
	const inkColorClass = `ink-color-${handwritingConfig.inkColor}`
	const strokeWidthStyle = { '--stroke-width': handwritingConfig.strokeWidth } as React.CSSProperties
	
	return (
		<div className={`viewer-page ${paperThemeClass} ${inkColorClass}`}
			style={strokeWidthStyle}>
			<div className='viewer-page-label'>第 {pageIndex} 页</div>
			<div className='viewer-page-content'>{page.blocks.map((block) => renderBlock(block, kind))}</div>
		</div>
	)
}

const MemoizedPageContent = memo(PageContent, (prev, next) => {
	return prev.page.id === next.page.id && 
		prev.kind === next.kind &&
		prev.handwritingConfig.paperTheme === next.handwritingConfig.paperTheme &&
		prev.handwritingConfig.inkColor === next.handwritingConfig.inkColor &&
		prev.handwritingConfig.strokeWidth === next.handwritingConfig.strokeWidth
})

// PDF 页面组件类型
type PdfPageProps = {
	page: Page
	pageIndex: number
	pageNumber: number
	pdfDoc: PDFDocumentProxy
	scale: number
	handwritingConfig: HandwritingConfig
}

// 懒加载 PDF 页面组件
const LazyPdfPage = memo(
	({ page, pageIndex, pageNumber, pdfDoc, scale, handwritingConfig }: PdfPageProps) => {
		const containerRef = useRef<HTMLDivElement>(null)
		const canvasRef = useRef<HTMLCanvasElement>(null)
		const textLayerRef = useRef<HTMLDivElement>(null)
		const [isVisible, setIsVisible] = useState(false)
		const [isRendered, setIsRendered] = useState(false)

		// 使用 IntersectionObserver 实现懒加载
		useEffect(() => {
			const container = containerRef.current
			if (!container) return

			const observer = new IntersectionObserver(
				([entry]) => {
					if (entry.isIntersecting) {
						setIsVisible(true)
						// 一旦可见就不再观察
						observer.disconnect()
					}
				},
				{
					rootMargin: '200px', // 提前 200px 开始加载
					threshold: 0.01,
				},
			)

			observer.observe(container)
			return () => observer.disconnect()
		}, [])

		// 渲染 PDF 页面
		useEffect(() => {
			if (!isVisible || isRendered) return

			let renderTask: { promise: Promise<void>; cancel: () => void } | null = null
			let textLayerTask: { cancel: () => void } | null = null
			let isMounted = true

			const renderPage = async () => {
				const pdfPage = await pdfDoc.getPage(pageNumber)
				const viewport = pdfPage.getViewport({ scale })
				const canvas = canvasRef.current
				const textLayerContainer = textLayerRef.current

				if (!canvas || !isMounted) {
					return
				}

				const context = canvas.getContext('2d')
				if (!context) {
					return
				}

				canvas.width = viewport.width
				canvas.height = viewport.height

				const pageProxy = pdfPage as unknown as {
					_renderPageChunk?: (operatorListChunk: PdfOperatorList, intentState: unknown) => void
				}
				const originalRenderPageChunk = pageProxy._renderPageChunk
				const filterChunk = createPdfOperatorListFilter()

				if (originalRenderPageChunk) {
					pageProxy._renderPageChunk = (operatorListChunk, intentState) => {
						const filteredChunk = filterChunk(operatorListChunk)
						return originalRenderPageChunk.call(pdfPage as unknown as object, filteredChunk, intentState)
					}
				}

				const renderParams = {
					canvasContext: context,
					viewport,
					background: '#ffffff',
				} as Parameters<typeof pdfPage.render>[0]

				try {
					renderTask = pdfPage.render(renderParams)
					await renderTask.promise
					setIsRendered(true)
				} finally {
					if (originalRenderPageChunk) {
						pageProxy._renderPageChunk = originalRenderPageChunk
					}
				}

				if (!textLayerContainer || !isMounted) {
					return
				}

				textLayerContainer.textContent = ''
				textLayerContainer.style.setProperty('--scale-factor', `${scale}`)

				const textContent = await pdfPage.getTextContent()
				const fontStyleMap = buildPdfFontStyleMap(pdfPage, textContent)
				const TextLayer = (pdfjsLib as unknown as { TextLayer?: typeof import('pdfjs-dist').TextLayer }).TextLayer

				if (!TextLayer) {
					return
				}

				const textLayer = new TextLayer({
					textContentSource: textContent,
					container: textLayerContainer,
					viewport,
				})

				textLayerTask = textLayer
				await textLayer.render()

				const textItems = textContent.items.filter(isPdfTextContentItem)
				const textDivs = textLayer.textDivs ?? []

				for (let i = 0; i < textDivs.length; i += 1) {
					const div = textDivs[i]
					const item = textItems[i]
					if (!item) {
						continue
					}
					const text = item.str ?? ''
					const baseStyle = fontStyleMap.get(item.fontName) ?? {
						bold: false,
						italic: false,
					}
					const fallbackStyle =
						!baseStyle.bold && !baseStyle.italic ? getPdfFallbackStyle(text) : { bold: false, italic: false }
					const bold = baseStyle.bold || fallbackStyle.bold
					const italic = baseStyle.italic || fallbackStyle.italic

					div.style.fontFamily = 'var(--handwriting-font)'
					div.style.fontWeight = bold ? '700' : '400'
					div.style.fontStyle = italic ? 'oblique 12deg' : 'normal'
					div.style.color = 'inherit'
					div.classList.toggle('pdf-text-bold', bold)
					div.classList.toggle('pdf-text-italic', italic)
				}

				normalizePdfTextSpacing(textDivs, textItems, textLayerContainer)
			}

			renderPage().catch(() => null)

			return () => {
				isMounted = false
				if (renderTask) {
					renderTask.cancel()
				}
				if (textLayerTask) {
					textLayerTask.cancel()
				}
			}
		}, [isVisible, isRendered, pdfDoc, pageNumber, scale, handwritingConfig])

		const width = page.width ?? 0
		const height = page.height ?? 0
		const paperThemeClass = `paper-theme-${handwritingConfig.paperTheme}`
		const inkColorClass = `ink-color-${handwritingConfig.inkColor}`
		const strokeWidthStyle = { '--stroke-width': handwritingConfig.strokeWidth } as React.CSSProperties

		return (
			<div className={`viewer-page pdf-page ${paperThemeClass} ${inkColorClass}`} 
				ref={containerRef}
				style={strokeWidthStyle}>
				<div className='viewer-page-label'>第 {pageIndex} 页</div>
				<div className='pdf-sheet' style={{ width, height }}>
					{isVisible ? (
						<>
							<canvas ref={canvasRef} className='pdf-canvas' />
							<div className='pdf-text-layer' ref={textLayerRef} />
						</>
					) : (
						<div className='pdf-placeholder' style={{ width, height }}>
							<span>加载中...</span>
						</div>
					)}
				</div>
			</div>
		)
	},
	(prev, next) => {
		return prev.pageNumber === next.pageNumber && 
			prev.scale === next.scale &&
			prev.handwritingConfig.paperTheme === next.handwritingConfig.paperTheme &&
			prev.handwritingConfig.inkColor === next.handwritingConfig.inkColor &&
			prev.handwritingConfig.strokeWidth === next.handwritingConfig.strokeWidth
	},
)

const isPdfTextContentItem = (item: TextContent['items'][number]): item is TextItem => {
	return typeof (item as TextItem).str === 'string'
}

const buildPdfFontStyleMap = (pdfPage: PDFPageProxy, textContent: TextContent) => {
	const map = new Map<string, { bold: boolean; italic: boolean }>()
	const commonObjs = (pdfPage as unknown as { commonObjs?: any }).commonObjs
	const fontNames = new Set<string>()

	for (const item of textContent.items) {
		if (isPdfTextContentItem(item)) {
			fontNames.add(item.fontName)
		}
	}

	for (const fontName of fontNames) {
		const commonFont = commonObjs?.get?.(fontName)
		const fontFamily = textContent.styles[fontName]?.fontFamily ?? fontName
		const nameSource = `${commonFont?.name ?? ''} ${fontFamily} ${fontName}`
		const normalized = nameSource.toLowerCase()
		const bold = /\b(bold|black|heavy|demi|semibold)\b/.test(normalized)
		const italic = /\b(italic|oblique)\b/.test(normalized)
		map.set(fontName, { bold, italic })
	}

	return map
}

const getPdfFallbackStyle = (text: string) => {
	return {
		bold: text.includes('粗体'),
		italic: text.includes('斜体'),
	}
}

const normalizePdfTextSpacing = (textDivs: HTMLElement[], textItems: TextItem[], container: HTMLElement) => {
	if (textDivs.length === 0 || textItems.length === 0) {
		return
	}

	const containerRect = container.getBoundingClientRect()
	const entries: Array<{
		div: HTMLElement
		left: number
		top: number
		width: number
		fontSize: number
	}> = []

	for (let i = 0; i < textDivs.length; i += 1) {
		const div = textDivs[i]
		const item = textItems[i]
		if (!item) {
			continue
		}
		const rect = div.getBoundingClientRect()
		const style = window.getComputedStyle(div)
		const fontSize = Number.parseFloat(style.fontSize) || rect.height
		const left = rect.left - containerRect.left
		const top = rect.top - containerRect.top
		entries.push({ div, left, top, width: rect.width, fontSize })
	}

	const lines: Array<{
		top: number
		fontSize: number
		entries: typeof entries
	}> = []

	for (const entry of entries) {
		const threshold = entry.fontSize * 0.5
		const line = lines.find((candidate) => Math.abs(candidate.top - entry.top) <= threshold)
		if (line) {
			line.entries.push(entry)
			line.top = Math.min(line.top, entry.top)
			line.fontSize = Math.max(line.fontSize, entry.fontSize)
			continue
		}
		lines.push({
			top: entry.top,
			fontSize: entry.fontSize,
			entries: [entry],
		})
	}

	for (const line of lines) {
		const sorted = [...line.entries].sort((a, b) => a.left - b.left)
		if (sorted.length === 0) {
			continue
		}

		let maxGap = 0
		for (let i = 0; i < sorted.length - 1; i += 1) {
			const current = sorted[i]
			const next = sorted[i + 1]
			const gap = next.left - (current.left + current.width)
			if (gap > maxGap) {
				maxGap = gap
			}
		}

		if (maxGap > line.fontSize * 1.8) {
			continue
		}

		const maxGapClamp = line.fontSize * 0.35
		let cursorX = sorted[0].left

		for (let i = 0; i < sorted.length; i += 1) {
			const current = sorted[i]
			const next = sorted[i + 1]
			current.div.style.left = `${cursorX.toFixed(2)}px`
			current.div.style.top = `${line.top.toFixed(2)}px`

			if (!next) {
				continue
			}

			const gap = next.left - (current.left + current.width)
			const gapTarget = Math.min(Math.max(gap, 0), maxGapClamp)
			cursorX += current.width + gapTarget
		}
	}
}

type PdfOperatorList = {
	fnArray: number[]
	argsArray: unknown[]
	length?: number
	lastChunk?: boolean
	separateAnnots?: unknown
}

const createPdfOperatorListFilter = () => {
	const OPS = getPdfOps()
	let skipText = false

	return (operatorList: PdfOperatorList) => {
		const filteredFns: number[] = []
		const filteredArgs: unknown[] = []

		for (let i = 0; i < operatorList.fnArray.length; i += 1) {
			const fn = operatorList.fnArray[i]

			if (fn === OPS.beginText) {
				skipText = true
				continue
			}

			if (fn === OPS.endText) {
				skipText = false
				continue
			}

			if (skipText) {
				continue
			}

			if (
				fn === OPS.showText ||
				fn === OPS.showSpacedText ||
				fn === OPS.nextLineShowText ||
				fn === OPS.nextLineShowSpacedText
			) {
				continue
			}

			filteredFns.push(fn)
			filteredArgs.push(operatorList.argsArray[i])
		}

		return {
			...operatorList,
			fnArray: filteredFns,
			argsArray: filteredArgs,
			length: filteredFns.length,
		}
	}
}

const getPdfOps = () => (pdfjsLib as unknown as { OPS: Record<string, number> }).OPS

const renderBlock = (block: Block, kind: DocumentKind) => {
	switch (block.type) {
		case 'html':
			return (
				<div
					className={`viewer-html ${kind === 'docx' ? 'docx' : 'markdown'}`}
					key={block.id}
					dangerouslySetInnerHTML={{ __html: block.html ?? '' }}
				/>
			)
		case 'heading': {
			const level = clampHeadingLevel(block.level ?? 1)
			const HeadingTag = `h${level}` as keyof JSX.IntrinsicElements
			return (
				<HeadingTag className='viewer-heading' key={block.id}>
					{renderText(block)}
				</HeadingTag>
			)
		}
		case 'code':
			return (
				<pre className='viewer-code' key={block.id}>
					<code>{block.text ?? ''}</code>
				</pre>
			)
		case 'paragraph':
		default:
			return (
				<p className='viewer-paragraph' key={block.id}>
					{renderText(block)}
				</p>
			)
	}
}

const renderText = (block: Block) => {
	if (block.textRuns && block.textRuns.length > 0) {
		return block.textRuns.map((run, index) => (
			<span
				className={`text-run${run.style?.size ? ` size-${run.style.size}` : ''}`}
				key={`${block.id}-run-${index}`}
				style={{
					fontWeight: run.style?.bold ? 700 : 400,
					fontStyle: run.style?.italic ? 'italic' : 'normal',
				}}>
				{run.text}
			</span>
		))
	}

	return block.text ?? ''
}

const clampHeadingLevel = (level: number) => {
	if (level < 1) {
		return 1
	}
	if (level > 6) {
		return 6
	}
	return level
}

export default DocumentRenderer
