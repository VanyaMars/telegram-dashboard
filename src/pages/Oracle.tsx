import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { record, useOracle, type Project, type ProjectLink } from '../OracleContext';
import { Card, Dialog, ProgressBar } from '../components/UI';
import { dateAdd, shortDay } from '../lib/date';
import type { Task } from '../types';
import './oracle.css';

const sections = ['Буфер', 'Бэклог продукта', 'Бэклог задач', 'Журнал'];
const duration = (m: number) =>
  [m >= 60 ? Math.floor(m / 60) + ' ч' : '', m % 60 ? (m % 60) + ' мин' : ''].join(' ').trim() || '0 мин';
function useOverview(p: Project) {
  const { byId } = useOracle();
  const items = p.links.flatMap((link) => {
    const task = byId.get(link.id);
    return task && !task.task_options?.archived ? [{ link, task }] : [];
  });
  const sprint = items.filter((i) => i.link.sprint);
  const minutes = sprint.reduce((n, i) => n + i.link.minutes, 0);
  const done = sprint.filter((i) => i.task.completed).length;
  return { items, minutes, done, total: sprint.length };
}
function Overview({ project: p }: { project: Project }) {
  const { minutes, done, total } = useOverview(p);
  return (
    <div className="or-overview">
      <span>
        {shortDay(p.start)} — {shortDay(p.end)} · {p.archived ? 'В архиве' : 'Спринт'}
      </span>
      <strong>{p.result || 'Добавь результат спринта'}</strong>
      <ProgressBar value={total ? (100 * done) / total : 0} />
      <div className="or-line">
        <span>
          Готово {done} из {total}
        </span>
        <span className={minutes > p.minutes ? 'or-over' : ''}>
          {duration(minutes)} из {duration(p.minutes)}
        </span>
      </div>
    </div>
  );
}
export function ProjectSummary() {
  const o = useOracle(),
    { open } = useApp();
  const active = o.projects.filter((p) => !p.archived);
  return (
    <Card>
      <div className="or-line">
        <h2>Оракул</h2>
        <button
          className="btn text"
          onClick={() => {
            o.select('');
            open('goals');
          }}
        >
          Все проекты →
        </button>
      </div>
      {active.slice(0, 4).map((p) => (
        <button
          key={p.id}
          className="mini-task"
          onClick={() => {
            o.select(p.id);
            o.sectionTo(2);
            open('goals');
          }}
        >
          {p.name} · до {shortDay(p.end)}
        </button>
      ))}
      {!active.length && (
        <p className="or-muted">{o.error || 'Планируй проекты и распределяй задачи по дням.'}</p>
      )}
    </Card>
  );
}
export function Oracle() {
  const o = useOracle(),
    { today } = useApp();
  const [archive, setArchive] = useState(false),
    [draft, setDraft] = useState<Project | null>(null);
  const p = o.projects.find((v) => v.id === o.selected);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !draft.name.trim()) return;
    const ok = await o.save((ps) => {
      const existing = ps.find((x) => x.id === draft.id);
      const item = existing || { ...draft };
      Object.assign(item, {
        name: draft.name.trim(),
        result: draft.result.trim(),
        start: draft.start,
        end: draft.end,
        minutes: draft.minutes,
      });
      record(item, existing ? 'Обновлён план спринта' : 'Проект создан');
      if (!existing) ps.unshift(item);
    });
    if (ok) {
      if (!p) o.sectionTo(0);
      o.select(draft.id);
      setDraft(null);
    }
  }
  const list = o.projects.filter((x) => x.archived === archive);
  return (
    <div className="page-stack oracle">
      {o.error && (
        <Card>
          <div role="alert">{o.error}</div>
          <button className="btn outline" onClick={o.reload}>
            Обновить
          </button>
        </Card>
      )}
      {!o.loaded ? (
        !o.error && <p>Загружаем проекты…</p>
      ) : p ? (
        <ProjectView
          key={p.id}
          p={p}
          edit={() => setDraft(p)}
          exit={() => {
            setArchive(p.archived);
            o.select('');
          }}
        />
      ) : (
        <>
          <div className="or-line">
            <div>
              <span className="eyebrow">ПРОЕКТЫ</span>
              <h1>Оракул</h1>
            </div>
            <button
              className="btn accent"
              onClick={() =>
                setDraft({
                  name: '',
                  id: crypto.randomUUID(),
                  start: today,
                  end: dateAdd(today, 13),
                  minutes: 480,
                  result: '',
                  archived: false,
                  log: [],
                  directions: [],
                  links: [],
                })
              }
            >
              + Создать проект
            </button>
          </div>
          <div className="or-tabs">
            {['Активные', 'Архив'].map((s, i) => (
              <button key={s} aria-pressed={archive === !!i} onClick={() => setArchive(!!i)}>
                {s} · {o.projects.filter((x) => x.archived === !!i).length}
              </button>
            ))}
          </div>
          <div className="or-grid">
            {list.map((v) => (
              <button
                className="or-tile"
                key={v.id}
                onClick={() => {
                  o.select(v.id);
                  o.sectionTo(v.links.some((l) => !l.inbox) ? 2 : 0);
                }}
              >
                <div className="or-line">
                  <h2>{v.name}</h2>
                  <span>↗</span>
                </div>
                <Overview project={v} />
              </button>
            ))}
          </div>
          {!list.length && (
            <Card>
              <h2>{archive ? 'Архив пуст' : 'Первый проект'}</h2>
              <p className="or-muted">
                {archive
                  ? 'Здесь можно восстановить проекты.'
                  : 'Укажи название и результат. Добавь задачи из буфера или со страницы «Сегодня».'}
              </p>
            </Card>
          )}
        </>
      )}
      <Dialog open={!!draft} title={p ? 'Настройки проекта' : 'Новый проект'} onClose={() => setDraft(null)}>
        {draft && (
          <form className="editor-form" onSubmit={submit}>
            <label>
              Название проекта
              <input
                required
                autoFocus
                maxLength={100}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Результат спринта
              <textarea
                maxLength={500}
                value={draft.result}
                onChange={(e) => setDraft({ ...draft, result: e.target.value })}
              />
            </label>
            <div className="form-grid">
              <label>
                Начало
                <input
                  required
                  type="date"
                  value={draft.start}
                  onChange={(e) => setDraft({ ...draft, start: e.target.value })}
                />
              </label>
              <label>
                Конец
                <input
                  required
                  type="date"
                  min={draft.start}
                  value={draft.end}
                  onChange={(e) => setDraft({ ...draft, end: e.target.value })}
                />
              </label>
            </div>
            <label>
              Бюджет времени, ч
              <input
                type="number"
                step="0.25"
                min="0.25"
                max="744"
                required
                value={draft.minutes / 60 || ''}
                onChange={(e) => setDraft({ ...draft, minutes: Number(e.target.value) * 60 })}
              />
            </label>
            <button className="btn accent" disabled={o.busy || !draft.name.trim()}>
              {p ? 'Сохранить' : 'Создать'}
            </button>
          </form>
        )}
      </Dialog>
    </div>
  );
}
function ProjectView({ p, edit, exit }: { p: Project; edit: () => void; exit: () => void }) {
  const o = useOracle(),
    app = useApp(),
    { items, minutes, done, total } = useOverview(p);
  const [entry, setEntry] = useState(''),
    [priority, setPriority] = useState(1),
    [pick, setPick] = useState(false),
    [query, setQuery] = useState(''),
    [only, setOnly] = useState(false);
  const tab = o.section;
  const update = (fn: (project: Project) => void) => o.save((ps) => fn(ps.find((v) => v.id === p.id)!));
  const remove = async () => {
    if (
      confirm('Удалить проект «' + p.name + '», его направления и журнал? Задачи и их даты сохранятся.') &&
      (await o.save((ps) =>
        ps.splice(
          ps.findIndex((v) => v.id === p.id),
          1,
        ),
      ))
    )
      exit();
  };
  const candidates = [...app.buffer, ...app.tasks].filter(
    (t) => !o.owner(t.id) && !t.completed && t.title.toLowerCase().includes(query.toLowerCase()),
  );
  const rows = items
    .filter((i) => i.link.inbox === (tab === 0) && (tab === 0 || !only || i.link.sprint))
    .sort(
      (a, b) =>
        Number(b.link.sprint) - Number(a.link.sprint) || Number(a.task.completed) - Number(b.task.completed),
    );
  return (
    <>
      <div className="or-line">
        <button className="btn text" onClick={exit}>
          ← Все проекты
        </button>
        <div className="or-actions">
          {!p.archived && <button onClick={edit}>Настроить</button>}
          <button
            disabled={o.busy}
            onClick={() =>
              update((v) => {
                v.archived = !v.archived;
                record(v, v.archived ? 'В архиве' : 'Проект восстановлен');
              })
            }
          >
            {p.archived ? 'Восстановить' : 'В архив'}
          </button>
          <button className="or-over" disabled={o.busy} onClick={remove}>
            Удалить
          </button>
        </div>
      </div>
      <Card className="or-head">
        <h1>{p.name}</h1>
        <Overview project={p} />
        {minutes > p.minutes && <p className="or-over">Сверх бюджета · {duration(minutes - p.minutes)}</p>}
      </Card>
      <div className="or-tabs">
        {sections.map((s, i) => (
          <button
            key={s}
            aria-pressed={i === tab}
            onClick={() => {
              o.sectionTo(i);
              setEntry('');
            }}
          >
            {s}
          </button>
        ))}
      </div>
      <fieldset disabled={p.archived || o.busy} className="or-body">
        {tab === 0 || tab === 2 ? (
          <>
            <div className="or-actions">
              <button
                className="btn accent"
                onClick={() => app.setEditor({ type: 'task', day: null, project: p.id, inbox: tab === 0 })}
              >
                + Новая задача
              </button>
              <button className="btn outline" onClick={() => setPick(true)}>
                Добавить существующую
              </button>
              {tab === 2 && total > 0 && (
                <button
                  onClick={() => {
                    if (confirm('Завершить спринт и сохранить итог в журнале? Задачи и даты останутся.'))
                      void update((v) => {
                        record(
                          v,
                          'Спринт ' +
                            v.start +
                            ' — ' +
                            v.end +
                            ' · ' +
                            v.result +
                            ' · Готово ' +
                            done +
                            '/' +
                            total +
                            ' · План ' +
                            duration(minutes) +
                            ' · ' +
                            items
                              .filter((i) => i.link.sprint)
                              .map((i) => (i.task.completed ? '✓ ' : '○ ') + i.task.title)
                              .join(', '),
                        );
                        v.links.forEach((l) => (l.sprint = false));
                        v.start = dateAdd(v.end, 1);
                        v.end = dateAdd(v.start, 13);
                        v.result = '';
                        setOnly(false);
                      });
                  }}
                >
                  Завершить спринт
                </button>
              )}
              {tab === 2 && (
                <button aria-pressed={only} onClick={() => setOnly(!only)}>
                  {only ? 'Все задачи' : 'Только спринт'}
                </button>
              )}
            </div>
            <p className="or-muted">
              {tab === 0
                ? 'Здесь задачи до разбора. Перенеси их в бэклог, чтобы выбрать направление и оценить время.'
                : 'Открывай задачу по названию. Дата определяет день в плане, а отметка «В спринте» — состав спринта.'}
            </p>
            {!rows.length && (
              <Card>{only && tab === 2 ? 'В спринте пока нет задач.' : 'Здесь пока нет задач.'}</Card>
            )}
            {rows.map(({ link, task }) => (
              <PlanRow key={link.id} {...{ link, task, p, update }} />
            ))}
            <Dialog open={pick} title="Из буфера и выбранного дня" onClose={() => setPick(false)}>
              <div className="editor-form">
                <input
                  type="search"
                  placeholder="Поиск по названию"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {candidates.map((t) => (
                  <button
                    className="btn outline"
                    disabled={o.busy}
                    key={t.id}
                    onClick={async () => {
                      if (await o.assign(t, p.id, tab === 0)) setPick(false);
                    }}
                  >
                    {t.title} · {t.day ? shortDay(t.day) : 'Без даты'}
                  </button>
                ))}
                {!candidates.length && <p>Нет свободных задач. Изменить проект можно в самой задаче.</p>}
              </div>
            </Dialog>
          </>
        ) : (
          <>
            <form
              className="or-actions"
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  entry.trim() &&
                  (await update((v) => {
                    if (tab === 1)
                      v.directions.push({ name: entry.trim(), id: crypto.randomUUID(), priority });
                    record(v, (tab === 1 ? 'Добавлено направление · ' : '') + entry.trim());
                  }))
                )
                  setEntry('');
              }}
            >
              <input
                required
                maxLength={tab === 1 ? 150 : 1200}
                placeholder={tab === 1 ? 'Новое направление' : 'Результат, гипотеза или решение'}
                value={entry}
                onChange={(e) => setEntry(e.target.value)}
              />
              {tab === 1 && (
                <select
                  aria-label="Приоритет"
                  value={priority}
                  onChange={(e) => setPriority(+e.target.value)}
                >
                  {[0, 1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      P{n}
                    </option>
                  ))}
                </select>
              )}
              <button className="btn accent">Добавить</button>
            </form>
            {tab === 1 ? (
              <>
                <p className="or-muted">P0 — в первую очередь · P1 — следом · P2 — улучшения · P3 — позже</p>
                {[...p.directions]
                  .sort((a, b) => a.priority - b.priority)
                  .map((d) => (
                    <Card key={d.id}>
                      <div className="or-line">
                        <strong>
                          {d.name} · {items.filter((i) => i.link.direction === d.id).length}
                        </strong>
                        <div className="or-actions">
                          <select
                            aria-label={'Приоритет ' + d.name}
                            value={d.priority}
                            onChange={(e) => {
                              const n = +e.target.value;
                              void update((v) => {
                                v.directions.find((x) => x.id === d.id)!.priority = n;
                                record(v, d.name + ' → P' + n);
                              });
                            }}
                          >
                            {[0, 1, 2, 3].map((n) => (
                              <option key={n} value={n}>
                                P{n}
                              </option>
                            ))}
                          </select>
                          <button
                            onClick={() => {
                              if (confirm('Убрать направление? Задачи останутся в проекте.'))
                                void update((v) => {
                                  v.directions = v.directions.filter((x) => x.id !== d.id);
                                  v.links.forEach((l) => {
                                    if (l.direction === d.id) l.direction = '';
                                  });
                                  record(v, 'Убрано направление · ' + d.name);
                                });
                            }}
                          >
                            Убрать
                          </button>
                        </div>
                      </div>
                    </Card>
                  ))}
              </>
            ) : (
              <Card>
                {p.log.map((l, i) => (
                  <div className="or-event" key={i}>
                    <time>
                      {new Date(l.at).toLocaleString('ru-RU', {
                        timeZone: app.tz,
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </time>
                    {l.text}
                  </div>
                ))}
              </Card>
            )}
          </>
        )}
      </fieldset>
    </>
  );
}
type Change = (fn: (project: Project) => void) => Promise<boolean>;
function PlanRow({ p, link, task, update }: { p: Project; link: ProjectLink; task: Task; update: Change }) {
  const o = useOracle(),
    app = useApp();
  function patch(data: Partial<ProjectLink>, action: string) {
    return update((v) => {
      Object.assign(
        v.links.find((l) => l.id === link.id)!,
        data,
      );
      record(v, action + ' · ' + task.title);
    });
  }
  return (
    <Card>
      <div className="or-line">
        <button className="or-task" onClick={() => app.openTaskPage(task)}>
          {task.completed ? '✓ ' : ''}
          {task.title}
        </button>
        <button className="btn text" onClick={() => o.assign(task, '')}>
          Отвязать
        </button>
      </div>
      <div className="or-actions">
        {link.inbox ? (
          <button onClick={() => patch({ inbox: false }, 'В бэклог')}>В бэклог задач →</button>
        ) : (
          <>
            <select
              aria-label="Направление"
              value={link.direction}
              onChange={(e) => patch({ direction: e.target.value }, 'Изменено направление')}
            >
              <option value="">Без направления</option>
              {p.directions.map((d) => (
                <option key={d.id} value={d.id}>
                  P{d.priority} · {d.name}
                </option>
              ))}
            </select>
            <label>
              <input
                key={link.minutes}
                aria-label="Оценка в минутах"
                type="number"
                min="0"
                max="99999"
                defaultValue={link.minutes || ''}
                placeholder="0"
                onBlur={(e) => {
                  const n = +e.target.value;
                  if (e.target.validity.valid && n !== link.minutes)
                    void patch({ minutes: n }, 'Оценка ' + n + ' мин');
                }}
              />{' '}
              мин
            </label>
            <button
              aria-pressed={link.sprint}
              onClick={() => patch({ sprint: !link.sprint }, link.sprint ? 'Из спринта' : 'В спринт')}
            >
              {link.sprint ? '✓ В спринте' : '+ В спринт'}
            </button>
            <button onClick={() => patch({ inbox: true, sprint: false, direction: '' }, 'В буфер проекта')}>
              В буфер проекта
            </button>
          </>
        )}
      </div>
      <div className="or-actions">
        {!task.completed && (
          <>
            <button onClick={() => o.schedule(task, app.today)}>Сегодня</button>
            <button onClick={() => o.schedule(task, dateAdd(app.today, 1))}>Завтра</button>
            <input
              type="date"
              aria-label="Плановая дата"
              value={task.day || ''}
              onChange={(e) => o.schedule(task, e.target.value || null)}
            />
            {task.day && <button onClick={() => o.schedule(task, null)}>Снять дату</button>}
          </>
        )}
        {task.day && (
          <button
            onClick={() => {
              app.setDay(task.day!);
              app.open('today');
            }}
          >
            Открыть день →
          </button>
        )}
      </div>
      {link.sprint && task.day && (task.day < p.start || task.day > p.end) && (
        <p className="or-over">Дата вне спринта</p>
      )}
    </Card>
  );
}
