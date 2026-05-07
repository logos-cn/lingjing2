/**
 * Export service — generate DOCX from novel chapters.
 * Uses the `docx` library (no reinvention).
 */
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  PageBreak,
} from 'docx'
import { listChaptersByNovel } from '../models/chapter-model.js'
import { findNovelById } from '../models/novel-model.js'
import { AppError } from '../utils/errors.js'

/**
 * Strip HTML tags and decode entities for clean DOCX text.
 */
function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim()
}

/**
 * Split stripped text into paragraphs (split on double newlines).
 */
function textToParagraphs(text: string): Paragraph[] {
  if (!text) return [new Paragraph({ spacing: { after: 120 } })]
  return text
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map(
      (p) =>
        new Paragraph({
          children: [
            new TextRun({
              text: p.replace(/\n/g, ' '),
              size: 24, // 12pt
              font: 'SimSun',
            }),
          ],
          spacing: { after: 120, line: 360 },
          indent: { firstLine: 480 }, // 2-char indent for Chinese
        }),
    )
}

export const exportService = {
  async exportDocx(userId: string, novelId: string): Promise<Buffer> {
    const novel = await findNovelById(novelId)
    if (!novel) throw new AppError('小说不存在', 404)
    if (novel.user_id !== userId) throw new AppError('无权访问', 403)

    const chapters = await listChaptersByNovel(novelId)
    if (!chapters.length) throw new AppError('该小说暂无章节，无法导出', 400)

    const children: (Paragraph | import('docx').Table)[] = []

    // Title page
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: novel.title || '未命名小说',
            bold: true,
            size: 36, // 18pt
            font: 'SimHei',
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
      }),
    )

    if (novel.description) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: novel.description,
              size: 22,
              font: 'SimSun',
              italics: true,
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 400 },
        }),
      )
    }

    // Each chapter
    for (const ch of chapters) {
      // Page break before each chapter (except first)
      children.push(
        new Paragraph({
          children: [new PageBreak()],
        }),
      )

      // Chapter heading
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: ch.title || `第${String(ch.order_index)}章`,
              bold: true,
              size: 28, // 14pt
              font: 'SimHei',
            }),
          ],
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 200 },
        }),
      )

      // Chapter content
      const stripped = stripHtml(ch.content || '')
      children.push(...textToParagraphs(stripped))

      // Word count
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `（字数：${ch.word_count ?? 0}）`,
              size: 18,
              font: 'SimSun',
              color: '999999',
            }),
          ],
          spacing: { before: 120 },
        }),
      )
    }

    const doc = new Document({
      creator: '灵境 2.0',
      title: novel.title || '未命名小说',
      description: novel.description || '',
      sections: [
        {
          properties: {
            page: {
              margin: {
                top: 1440, // 1 inch
                bottom: 1440,
                left: 1800, // 1.25 inch
                right: 1800,
              },
            },
          },
          children,
        },
      ],
    })

    return Buffer.from(await Packer.toBuffer(doc))
  },
}
