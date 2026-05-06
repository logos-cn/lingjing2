/**
 * E2E: Admin Dashboard — page rendering and navigation.
 * Requires backend running on port 3000.
 */
import { expect, test } from '@playwright/test'

test.describe('Admin Dashboard', () => {
  test('admin user can access dashboard', async ({ page }) => {
    // Login as admin
    await page.goto('/login')
    await page.getByLabel('用户名').fill('admin')
    await page.getByLabel('密码').fill('Admin123456')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page).toHaveURL('/novels', { timeout: 10000 })

    // Navigate to admin dashboard
    await page.goto('/admin')
    await expect(page).toHaveURL('/admin', { timeout: 5000 })

    // Core metrics should be visible
    await expect(page.getByText('用户数')).toBeVisible({ timeout: 5000 })
    await expect(page.getByText('小说数')).toBeVisible()
    await expect(page.getByText('章节数')).toBeVisible()
    await expect(page.getByText('累计 Token')).toBeVisible()
  })

  test('admin sub-pages are accessible', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('用户名').fill('admin')
    await page.getByLabel('密码').fill('Admin123456')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page).toHaveURL('/novels', { timeout: 10000 })

    // Test each admin sub-page
    const subPages = [
      { url: '/admin/users', title: /用户|User/ },
      { url: '/admin/apikeys', title: /Key|API/ },
      { url: '/admin/usage', title: /用量|Usage/ },
      { url: '/admin/audit', title: /审计|Audit/ },
      { url: '/admin/config', title: /配置|Config|系统/ },
    ]

    for (const { url, title } of subPages) {
      await page.goto(url)
      await expect(page).toHaveURL(url, { timeout: 5000 })
      // Each page should have some visible heading or content
      await expect(page.locator('h1, h2, .section-title, strong').filter({ hasText: title }).first())
        .toBeVisible({ timeout: 5000 })
    }
  })

  test('usage report controls are interactive', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('用户名').fill('admin')
    await page.getByLabel('密码').fill('Admin123456')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page).toHaveURL('/novels', { timeout: 10000 })

    await page.goto('/admin/usage')
    await expect(page).toHaveURL('/admin/usage', { timeout: 5000 })

    // Date inputs should be visible
    await expect(page.getByText('开始日期')).toBeVisible({ timeout: 5000 })
    await expect(page.getByText('结束日期')).toBeVisible()
    await expect(page.getByText('时间粒度')).toBeVisible()

    // Query and export buttons
    await expect(page.getByRole('button', { name: '查询报表' })).toBeVisible()
    await expect(page.getByRole('button', { name: '导出 CSV' })).toBeVisible()

    // Change granularity
    await page.getByRole('combobox').selectOption('week')
    // Click query
    await page.getByRole('button', { name: '查询报表' }).click()
    // Should show report data or empty state
    await expect(
      page.getByText('Token 用量趋势').or(page.getByText('报表')),
    ).toBeVisible({ timeout: 8000 })
  })
})
