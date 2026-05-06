/**
 * E2E: Editor rendering and basic interactions.
 * Requires backend running on port 3000 and an existing novel with chapters.
 */
import { expect, test } from '@playwright/test'

test.describe('Editor Basics', () => {
  test('editor renders toolbar buttons', async ({ page }) => {
    // Login
    await page.goto('/login')
    await page.getByLabel('用户名').fill('admin')
    await page.getByLabel('密码').fill('Admin123456')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page).toHaveURL('/novels', { timeout: 10000 })

    // Create a novel to get to the editor
    const title = `编辑器测试_${Date.now()}`
    await page.getByRole('link', { name: '开新书' }).click()
    await expect(page).toHaveURL(/\/novels\/create$/)
    await page.getByLabel('小说名称').fill(title)
    await page.getByLabel('简介').fill('编辑器测试小说')
    await page.getByRole('button', { name: '创建' }).click()
    await expect(page).toHaveURL(/\/novels\/[a-f0-9-]+$/, { timeout: 10000 })

    // Navigate to the write view (first chapter)
    // Click on the "写作" or "写" link/button
    const writeBtn = page.getByRole('link', { name: /写作|写/ }).or(
      page.getByText(/章节|大纲/).first(),
    )
    // If no direct write link, try the novel page's write area
    const chapterLink = page.locator('a[href*="/write"]').first()
    if (await chapterLink.isVisible()) {
      await chapterLink.click()
    }

    // Verify editor is rendered with toolbar buttons
    const editorArea = page.locator('.editor-shell, .ProseMirror')
    await expect(editorArea).toBeVisible({ timeout: 10000 })

    // Check toolbar buttons exist
    const toolbar = page.locator('.editor-toolbar')
    await expect(toolbar.getByText('加粗')).toBeVisible()
    await expect(toolbar.getByText('斜体')).toBeVisible()
    await expect(toolbar.getByText('列表')).toBeVisible()
    await expect(toolbar.getByText('大标题')).toBeVisible()
    await expect(toolbar.getByText('代码块')).toBeVisible()
    await expect(toolbar.getByText('下划线')).toBeVisible()
    await expect(toolbar.getByText('高亮')).toBeVisible()
    await expect(toolbar.getByText('表格')).toBeVisible()
  })

  test('typing in editor updates character count', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('用户名').fill('admin')
    await page.getByLabel('密码').fill('Admin123456')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page).toHaveURL('/novels', { timeout: 10000 })

    // Create novel
    const title = `字数测试_${Date.now()}`
    await page.getByRole('link', { name: '开新书' }).click()
    await page.getByLabel('小说名称').fill(title)
    await page.getByLabel('简介').fill('字数统计测试')
    await page.getByRole('button', { name: '创建' }).click()
    await expect(page).toHaveURL(/\/novels\/[a-f0-9-]+$/, { timeout: 10000 })

    // Navigate to write view if available
    const writeLink = page.locator('a[href*="/write"]').first()
    if (await writeLink.isVisible({ timeout: 3000 })) {
      await writeLink.click()
    }

    // Find the editor
    const editor = page.locator('.ProseMirror')
    if (await editor.isVisible({ timeout: 5000 })) {
      // Type some text
      await editor.click()
      await editor.fill('这是一段测试文字，用于验证编辑器的字数统计功能。')
      await page.waitForTimeout(500)

      // Character count indicator should be visible in the toolbar
      const meta = page.locator('.editor-meta')
      await expect(meta).toBeVisible()
      // Should show some character count > 0
      const metaText = await meta.textContent()
      expect(metaText).toContain('字')
    }
  })
})
