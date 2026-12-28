import { test, expect } from '@playwright/test';

for (const width of [360, 768, 1440]) {
  test('navigation and theme at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const theme = page.getByLabel('Тема');
    const body = page.locator('body');
    await expect(body).toHaveCSS('background-color', 'rgb(18, 28, 48)');
    await theme.selectOption('light');
    await page.reload();
    await expect(theme).toHaveValue('light');
    await expect(body).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await theme.selectOption('dark');
    await expect(body).toHaveCSS('background-color', 'rgb(18, 28, 48)');
    const mobile = width <= 768;
    const sidebar = page.locator('aside');
    await expect(sidebar).toHaveCSS('width', mobile ? width + 'px' : '320px');
    await expect(page.locator('article')).toBeVisible({ visible: !mobile });
    await page.getByLabel('Поиск по чатам').fill('Борис');
    await page.getByRole('button', { name: /Борис/ }).click();
    await expect(sidebar).toBeVisible({ visible: !mobile });
    await expect(page.getByText('Как насчёт велопрогулки?')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole('button', { name: 'Профиль' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    if (mobile) await page.getByLabel('Назад').click();
    await expect(page.getByLabel('Поиск по чатам')).toHaveValue('Борис');
  });
}
