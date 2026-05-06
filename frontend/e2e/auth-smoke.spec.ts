import { expect, test } from '@playwright/test'

test('login and register entry pages render core actions', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: '回到书桌' })).toBeVisible()
  await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
  await expect(page.getByRole('link', { name: '注册新账号' })).toBeVisible()

  await page.getByRole('link', { name: '注册新账号' }).click()
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.getByRole('heading', { name: '创建作者席位' })).toBeVisible()
  await expect(page.getByRole('button', { name: '注册账号' })).toBeVisible()
  await expect(page.getByLabel('邀请码')).toBeVisible()
})
