import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApp } from '../api/dist/app.js';

// Auth traces can contain cookies and form values.
test.use({ trace: 'off' });

test('two isolated browsers share a profile and revoke one session', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const cwd = fileURLToPath(new URL('../../', import.meta.url));
  const project = 'nexa-auth-' + randomUUID();
  const env = {
    ...process.env, POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
    POSTGRES_PORT: '0', REDIS_PORT: '0',
  };
  const compose = (...args) => execFileSync('docker',
    ['compose', '-f', 'compose.yaml', '-p', project, ...args], { cwd, env, encoding: 'utf8' }).trim();

  try {
    compose('up', '-d', '--wait', '--wait-timeout', '90');
    const address = compose('port', 'postgres', '5432');
    const url = `postgresql://nexa:${env.POSTGRES_PASSWORD}@${address}/nexa`;
    execFileSync(process.execPath, ['packages/db/run.mjs', 'migrate'], {
      cwd, env: { ...env, DATABASE_URL: url },
    });
    const app = await createApp(url, 'redis://' + compose('port', 'redis', '6379'), baseURL);
    try {
      await app.listen(3001, '127.0.0.1');
      const first = await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } });
      const second = await browser.newPage({ baseURL });
      const password = randomBytes(20).toString('hex');
      async function fill(page) {
        await page.getByLabel('Электронная почта').fill('tester@example.test');
        await page.getByLabel('Пароль').fill(password);
      }
      await first.goto('/');
      await first.getByText('Вход и профиль').click();
      await first.getByText('Зарегистрироваться').click();
      await fill(first);
      await first.getByLabel('Имя пользователя').fill('Tester');
      await first.getByText('Создать аккаунт').click();
      await first.getByLabel('Отображаемое имя').fill('Нина');
      await first.getByText('Сохранить').click();
      await expect(first.getByRole('status')).toHaveText('Имя сохранено');
      await second.goto('/account');
      await fill(second);
      await second.getByText('Войти', { exact: true }).click();
      await expect(second.getByLabel('Отображаемое имя')).toHaveValue('Нина');
      await first.getByText('Обновить список').click();
      await first.getByText('Завершить сеанс').click();
      await expect(first.getByText('Другой сеанс')).toHaveCount(0);
      await second.reload();
      await expect(second.getByLabel('Пароль')).toBeEnabled();
      await first.reload();
      await expect(first.getByLabel('Отображаемое имя')).toHaveValue('Нина');
      await first.getByText('Выйти').click();
      await expect(first.getByLabel('Пароль')).toBeEnabled();
      await first.close();
      await second.close();
    } finally {
      await app.close();
    }
  } finally {
    compose('down', '--volumes');
  }
});
