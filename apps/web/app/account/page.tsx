'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { MessageCircle, Monitor } from 'lucide-react';

type Profile = { email: string; displayName: string; username: string };
type Device = { id: string; device: string; current: boolean; expiresAt: string };

async function request(path: string, method = 'GET', body?: object): Promise<Response> {
  const headers = new Headers();
  if (method !== 'GET') {
    const challenge = await request('auth/csrf');
    headers.set('X-CSRF-Token', (await challenge.json()).csrfToken);
    if (body) headers.set('Content-Type', 'application/json');
  }
  const response = await fetch('/api/v1/' + path, {
    method, headers, body: JSON.stringify(body), cache: 'no-store',
  });
  if (!response.ok) throw response.status;
  return response;
}

export default function Account() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState('');
  const [offline, setOffline] = useState(false);

  function clear() {
    setProfile(null);
    setDevices([]);
    setRegister(false);
  }

  async function refresh() {
    const me = await request('me');
    const sessions = await request('sessions');
    setProfile(await me.json());
    setDevices((await sessions.json()).items);
  }

  async function run(action: () => Promise<void>, initial = false) {
    setBusy(true);
    setNotice('');
    setOffline(false);
    try {
      await action();
    } catch (status) {
      if (status === 401) {
        clear();
        if (!initial) setNotice('Сеанс завершён. Войдите снова.');
      } else {
        const messages: Record<number, string> = {
          400: 'Проверьте введённые данные.',
          403: 'Запрос отклонён. Обновите страницу.',
          404: 'Сеанс уже недоступен. Обновите список.',
          409: 'Почта или имя пользователя уже заняты.',
          429: 'Слишком много попыток. Повторите через минуту.',
        };
        const message = messages[Number(status)];
        setNotice(message || 'Сервис недоступен. Проверьте соединение.');
        setOffline(!message);
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void run(refresh, true);
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    void run(async () => {
      if (profile) {
        const result = await request('me', 'PATCH', data);
        setProfile({ ...profile, ...await result.json() });
        setNotice('Имя сохранено');
        return;
      }
      try {
        await request(register ? 'auth/register' : 'auth/login', 'POST', data);
      } catch (status) {
        if (status !== 401) throw status;
        setNotice('Неверная почта или пароль.');
        return;
      }
      await refresh();
    });
  }

  return <div className="account">
    <div className="card" aria-busy={busy}>
      <a href="/" className="flex items-center gap-2"><MessageCircle /> Nexa · Демо чатов</a>
      <h1>{profile ? 'Мой профиль' : register ? 'Регистрация' : 'Вход'}</h1>
      <div role="status">{busy ? 'Загрузка…' : notice}</div>
      {offline && <button onClick={() => run(refresh)}>Повторить</button>}
      <fieldset disabled={busy}>
        {profile ? <>
          <p>@{profile.username} · {profile.email}</p>
          <form onSubmit={submit}>
            <label>Отображаемое имя<input key={profile.displayName} name="displayName"
              defaultValue={profile.displayName} required maxLength={80} /></label>
            <button className="primary">Сохранить</button>
          </form>
          <h2>Устройства</h2>
          <button onClick={() => run(refresh)}>Обновить список</button>
          {devices.map(device => <div className="device" key={device.id}>
            <Monitor size={18} />
            <b>{device.current ? 'Это устройство' : 'Другой сеанс'}</b>
            <small>{device.device}</small>
            <small>До {new Date(device.expiresAt).toLocaleString('ru-RU')}</small>
            {!device.current && <button onClick={() => run(async () => {
              await request('sessions/' + device.id, 'DELETE');
              await refresh();
            })}>Завершить сеанс</button>}
          </div>)}
          <button onClick={() => run(async () => {
            await request('auth/logout', 'POST');
            clear();
          })}>Выйти</button>
        </> : <>
          <form key={String(register)} onSubmit={submit} method="post">
            <label>Электронная почта<input type="email" name="email" autoComplete="email" required /></label>
            {register && <label>Имя пользователя<input name="username" required pattern="[a-zA-Z0-9_]{3,32}"
              title="3–32 латинские буквы, цифры или подчёркивания" autoComplete="username" /></label>}
            <label>Пароль<input type="password" name="password" minLength={12} maxLength={128}
              autoComplete={register ? 'new-password' : 'current-password'} required /></label>
            <button className="primary">{register ? 'Создать аккаунт' : 'Войти'}</button>
          </form>
          <button onClick={() => { setRegister(!register); setNotice(''); }}>
            {register ? 'Уже есть аккаунт' : 'Зарегистрироваться'}
          </button>
        </>}
      </fieldset>
    </div>
  </div>;
}
