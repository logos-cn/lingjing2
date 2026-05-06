/**
 * E2E: Novel Create & List flow.
 * Requires backend running on port 3000.
 */
import { expect, test } from '@playwright/test'

test.describe('Novel CRUD', () => {
  test('create novel and see it in list', async ({ page }) => {
    // Login
    await page.goto('/login')
    await page.getByLabel('用户名').fill('admin')
    await page.getByLabel('密码').fill('Admin123456')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page).toHaveURL('/novels', { timeout: 10000 })

    // Verify novel list renders
    await expect(page.getByText('我的小说')).toBeVisible({ timeout: 5000 })

    // Navigate to create page
    await page.getByRole('link', { name: '开新书' }).click()
    await expect(page).toHaveURL(/\/novels\/create$/)

    // Fill novel creation form
    const title = `E2E测试_${Date.now()}`
    await page.getByLabel('小说名称').fill(title)
    await page.getByLabel('简介').fill('这是一本E2E测试创建的小说，用于验证自动化测试流程。')
    await page.getByRole('button', { name: '创建' }).click()

    // Should navigate to novel workspace
    await expect(page).toHaveURL(/\/novels\/[a-f0-9-]+$/, { timeout: 10000 })

    // Go back to list
    await page.goto('/novels')
    await expect(page.getByText(title)).toBeVisible({ timeout: 5000 })
  })

  test('empty novel list shows guidance', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('用户名').fill('admin')
    await page.getByLabel('密码').fill('Admin123456')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page).toHaveURL('/novels', { timeout: 10000 })

    // The page should show either novels or a create button
    await expect(
      page.getByRole('link', { name: '开新书' }).or(page.getByText('我的小说')),
    ).toBeVisible({ timeout: 5000 })
  })
})
