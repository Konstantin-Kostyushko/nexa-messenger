'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCheck, Info, MessageCircle, Search, Send, SquarePen, X } from 'lucide-react';

const chats = [
  ['Алиса Миронова', 'АМ', '14:32', 'Отлично, до встречи!', 'Встретимся завтра в парке?', 'Да, давай у фонтана в 12:00.'],
  ['Борис Орлов', 'БО', '13:10', 'Сейчас отправлю маршрут', 'Как насчёт велопрогулки?', 'Я за! Где встречаемся?'],
  ['София Волкова', 'СВ', '11:45', 'Спасибо за рекомендацию!', 'Что почитать в отпуске?', 'Попробуй рассказы Чехова.'],
  ['Марк Соколов', 'МС', '10:21', 'Беру билеты', 'В кино сегодня?', 'Да, на вечерний сеанс.'],
];

export default function Home() {
  const [index, select] = useState(0);
  const [open, show] = useState(false);
  const [query, search] = useState('');
  const [theme, change] = useState('system');
  const profile = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const info = useRef<HTMLButtonElement>(null);
  const [name, initials, time, last, first, reply] = chats[index];

  useEffect(() => change(document.documentElement.dataset.theme || 'system'), []);

  function setTheme(value: string) {
    change(value);
    document.documentElement.dataset.theme = value;
    try {
      localStorage.setItem('nexa-theme', value);
    } catch { /* The current tab still follows the selected theme. */ }
  }

  return <main className={open ? 'opened' : ''}>
    <aside>
      <header><MessageCircle fill="currentColor" className="brand" /><strong>Nexa</strong>
        <select aria-label="Тема" value={theme} onChange={e => setTheme(e.target.value)}>
          <option value="system">Системная</option>
          <option value="light">Светлая</option>
          <option value="dark">Тёмная</option>
        </select>
      </header>
      <div className="flex items-center justify-between px-5 pt-5">
        <h1 className="text-xl font-bold">Сообщения</h1>
        <button disabled aria-label="Новый чат" title="Недоступно в демо"><SquarePen /></button>
      </div>
      <label><Search /><input type="search" placeholder="Поиск по чатам" value={query}
        onChange={e => search(e.target.value)} aria-label="Поиск по чатам" /></label>
      <div ref={list} className="contacts overflow-y-auto">
        {chats.map(([title, letters, at, preview], i) =>
          title.toLowerCase().includes(query.trim().toLowerCase()) &&
          <button key={title} aria-current={index === i} onClick={() => {
            select(i);
            show(true);
            requestAnimationFrame(() => info.current?.focus());
          }}>
            <span className={'avatar a' + i}>{letters}</span>
            <span className="min-w-0 flex-1">
              <time>{at}</time><b>{title}</b><small className="block truncate">{preview}</small>
            </span>
          </button>)}
      </div>
      <p className="empty text-center">Чаты не найдены</p>
      <footer><a className="brand font-semibold" href="/account">Вход и профиль</a> · Демо</footer>
    </aside>
    <section>
      <header>
        <button className="back" aria-label="Назад" onClick={() => {
          show(false);
          requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>('[aria-current=true]')?.focus({preventScroll:true}));
        }}><ArrowLeft /></button>
        <span className={'avatar a' + index}>{initials}</span>
        <div><b>{name}</b><small className="online">В сети</small></div>
        <button ref={info} aria-label="Профиль" onClick={() => profile.current?.showModal()}><Info /></button>
      </header>
      <article key={name} aria-label="Переписка">
        <div className="day">Сегодня</div>
        <p>{first}<time>{time.slice(0, 3)}00</time></p>
        <p className="mine">{reply}<time>{time.slice(0, 3)}05 <CheckCheck size={16} /></time></p>
        <p>{last}<time>{time}</time></p>
      </article>
      <footer>Отправка недоступна в деморежиме<Send /></footer>
    </section>
    <dialog ref={profile} aria-label="Профиль">
      <header><b>Профиль</b><button aria-label="Закрыть" onClick={() => profile.current?.close()}><X /></button></header>
      <span className={'avatar a' + index}>{initials}</span>
      <h2 className="text-xl font-bold">{name}</h2><small>Демонстрационный контакт</small>
    </dialog>
  </main>;
}
