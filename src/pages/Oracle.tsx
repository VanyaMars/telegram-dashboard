import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { record, useOracle, type Project, type ProjectLink } from '../OracleContext';
import { Card, Dialog, ProgressBar } from '../components/UI';
import { dateAdd, shortDay } from '../lib/date';
import type { Task } from '../types';
import './oracle.css';
import type { Sprint } from '../OracleContext';
const sections = ['Спринты', 'Бэклог продукта', 'Бэклог задач', 'Журнал', 'Журнал гипотез', 'Аналитика'];
const activeCycle = (p: Project) => p.cycles.find((c) => c.status === 'active');
const finished = (p: Project) => p.previous + p.cycles.filter((c) => c.status === 'closed').length;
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
  const cycle = activeCycle(p);
  const { today } = useApp();
  const days = Math.max(
    1,
    1 + Math.floor((Date.parse(today) - Date.parse(p.created.slice(0, 10))) / 86400000),
  );
  return (
    <div className="or-overview">
      <span>
        Дней в проекте · {days}　 Завершено спринтов · {finished(p)}
      </span>
      {cycle && (
        <>
          <strong>{cycle.result || 'Активный спринт'}</strong>
          <span>
            {shortDay(cycle.start)} — {shortDay(cycle.end)}
          </span>
          <ProgressBar value={total ? (done * 100) / total : 0} />
          <div className="or-line">
            <span>
              Готово {done} из {total}
            </span>
            <span className={minutes > cycle.minutes ? 'or-over' : ''}>
              {duration(minutes)} из {duration(cycle.minutes)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
export function ProjectSummary() {
  const o = useOracle(),
    { open } = useApp();
  const active = o.projects.filter((p) => !p.archived);
  return (
    <Card className="oracle-summary">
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
          className="oracle-shortcut"
          onClick={() => {
            o.select(p.id);
            o.sectionTo(2);
            open('goals');
          }}
        >
          <strong>{p.name}</strong>
          <span>{activeCycle(p) ? shortDay(activeCycle(p)!.end) : '→'}</span>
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
  const [running, setRunning] = useState(false);
  const [archive, setArchive] = useState(false),
    [draft, setDraft] = useState<Project | null>(null);
  const p = o.projects.find((v) => v.id === o.selected);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !draft.name.trim()) return;
    const ok = await o.save((ps) => {
      const existing = ps.find((x) => x.id === draft.id);

      const item = existing || { ...draft };
      item.name = draft.name.trim();
      if (!existing) ps.unshift(item);
      record(item, existing ? 'Проект переименован' : 'Проект создан');
    });
    if (ok) {
      if (!p) o.sectionTo(0);
      o.select(draft.id);
      setDraft(null);
    }
  }
  const list = o.projects.filter((x) => (running ? !x.archived && activeCycle(x) : x.archived === archive));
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
                  created: today,
                  cycles: [],
                  ideas: [],
                  previous: 0,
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
              <button
                key={s}
                aria-pressed={!running && archive === !!i}
                onClick={() => {
                  setRunning(false);
                  setArchive(!!i);
                }}
              >
                {s} · {o.projects.filter((x) => x.archived === !!i).length}
              </button>
            ))}
            <button aria-pressed={running} onClick={() => setRunning(true)}>
              Активные спринты
            </button>
          </div>
          <div className="or-grid">
            {list.map((v) => (
              <button
                className="or-tile"
                key={v.id}
                onClick={() => {
                  o.select(v.id);
                  o.sectionTo(running ? 0 : 2);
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
              <h2>{running ? 'Нет активных спринтов' : archive ? 'Архив пуст' : 'Первый проект'}</h2>
              <p className="or-muted">
                {running
                  ? 'Активируй спринт внутри проекта.'
                  : archive
                    ? 'Здесь можно восстановить проекты.'
                    : 'Укажи название проекта.'}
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
    [query, setQuery] = useState('');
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
  const rows = items;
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
        {tab === 0 ? (
          <Cycles p={p} update={update} />
        ) : tab === 4 ? (
          <Ideas p={p} update={update} />
        ) : tab === 5 ? (
          <Card>
            <h2>Аналитика проекта</h2>
            {[
              ['Всего задач', items.length],
              ['Выполнено', items.filter((i) => i.task.completed).length],
              ['Без даты', items.filter((i) => !i.task.completed && !i.task.day).length],
              ['В активном спринте', total],
              ['Выполнено в спринте', done],
              ['Запланировано в спринте', duration(minutes)],
              ['Завершено спринтов', finished(p)],
              ['Проверено гипотез', p.ideas.filter((h) => h.decision).length],
            ].map(([label, n]) => (
              <div key={label} className="oracle-shortcut">
                <span>{label}</span>
                <strong>{n}</strong>
              </div>
            ))}
          </Card>
        ) : tab === 2 ? (
          <>
            <div className="or-actions">
              <button
                className="btn accent"
                onClick={() => app.setEditor({ type: 'task', day: null, project: p.id, inbox: false })}
              >
                + Новая задача
              </button>
              <button className="btn outline" onClick={() => setPick(true)}>
                Добавить существующую
              </button>
            </div>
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
                      if (await o.assign(t, p.id, false)) setPick(false);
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

                    <div className="or-actions">
                      <button
                        onClick={() => {
                          const text = prompt('Изменить запись', l.text);
                          if (text?.trim())
                            void update((v) => {
                              v.log[i].text = text.trim();
                            });
                        }}
                      >
                        Изменить
                      </button>
                      <button
                        onClick={() => {
                          if (confirm('Удалить запись?')) void update((v) => v.log.splice(i, 1));
                        }}
                      >
                        Удалить запись
                      </button>
                    </div>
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
    </Card>
  );
}
type PanelProps = { p: Project; update: Change };
function Cycles({ p, update }: PanelProps) {
  const { today } = useApp(),
    { items } = useOverview(p);
  const [draft, set] = useState<Sprint | null>(null);
  return (
    <>
      <button
        className="btn accent"
        onClick={() =>
          set({
            id: crypto.randomUUID(),
            start: today,
            end: dateAdd(today, 13),
            minutes: 480,
            result: '',
            ids: [],
            status: 'draft',
          })
        }
      >
        Создать спринт
      </button>
      <Dialog open={!!draft} title="План спринта" onClose={() => set(null)}>
        {draft && (
          <form
            className="editor-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await update((v) => {
                  const existing = v.cycles.find((c) => c.id === draft.id);
                  if (existing) Object.assign(existing, draft);
                  else v.cycles.unshift(draft);
                  record(v, 'План спринта · ' + draft.result);
                })
              )
                set(null);
            }}
          >
            <label>
              Результат спринта
              <input
                required
                maxLength={300}
                value={draft.result}
                onChange={(e) => set({ ...draft, result: e.target.value })}
              />
            </label>
            <div className="form-grid">
              <label>
                Начало
                <input
                  required
                  type="date"
                  value={draft.start}
                  onChange={(e) => set({ ...draft, start: e.target.value })}
                />
              </label>
              <label>
                Конец
                <input
                  required
                  type="date"
                  min={draft.start}
                  value={draft.end}
                  onChange={(e) => set({ ...draft, end: e.target.value })}
                />
              </label>
            </div>
            <label>
              Бюджет времени, ч
              <input
                required
                type="number"
                step=".25"
                min=".25"
                max="744"
                value={draft.minutes / 60 || ''}
                onChange={(e) => set({ ...draft, minutes: +e.target.value * 60 })}
              />
            </label>
            <strong>Задачи из бэклога</strong>
            {items.map(({ task }) => (
              <label key={task.id} className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={draft.ids.includes(task.id)}
                  onChange={(e) =>
                    set({
                      ...draft,
                      ids: e.target.checked
                        ? [...draft.ids, task.id]
                        : draft.ids.filter((id) => id !== task.id),
                    })
                  }
                />
                {task.title}
              </label>
            ))}
            <button className="btn accent">Сохранить спринт</button>
          </form>
        )}
      </Dialog>
      {p.cycles.map((c) => {
        const rows = items.filter((i) => c.ids.includes(i.task.id));
        const plan = rows.reduce((n, i) => n + i.link.minutes, 0);
        const done = rows.filter((i) => i.task.completed).length;
        return (
          <Card key={c.id}>
            <span className="eyebrow">
              {{ draft: 'Черновик', active: 'Активен', closed: 'Завершён' }[c.status]} · {shortDay(c.start)} —{' '}
              {shortDay(c.end)}
            </span>
            <h2>{c.result || 'Спринт'}</h2>
            {c.status === 'closed' ? (
              <p>{c.summary}</p>
            ) : (
              <>
                <p className={plan > c.minutes ? 'or-over' : 'or-muted'}>
                  План {duration(plan)} из {duration(c.minutes)} · Выполнено {done}/{rows.length}
                </p>
                <div className="or-actions">
                  <button onClick={() => set(c)}>Изменить план и задачи</button>
                  <button
                    onClick={() =>
                      update((v) => {
                        if (c.status === 'draft')
                          for (const s of v.cycles) if (s.status === 'active') s.status = 'draft';
                        const current = v.cycles.find((s) => s.id === c.id)!;
                        current.status = c.status === 'active' ? 'draft' : 'active';
                        record(
                          v,
                          (current.status === 'active' ? 'Запущен' : 'Приостановлен') +
                            ' спринт · ' +
                            c.result,
                        );
                      })
                    }
                  >
                    {c.status === 'active' ? 'Приостановить' : 'Сделать активным'}
                  </button>
                  {c.status === 'active' && (
                    <button
                      onClick={() => {
                        if (confirm('Завершить спринт и записать итог?'))
                          void update((v) => {
                            const current = v.cycles.find((s) => s.id === c.id)!;
                            current.status = 'closed';
                            current.summary =
                              'Готово ' +
                              done +
                              '/' +
                              rows.length +
                              ' · ' +
                              duration(plan) +
                              ' · ' +
                              rows.map((i) => (i.task.completed ? '✓ ' : '○ ') + i.task.title).join(', ');
                            record(v, 'Спринт ' + c.result + ' · ' + current.summary);
                          });
                      }}
                    >
                      Завершить спринт
                    </button>
                  )}
                </div>
                {rows.map((i) => (
                  <PlanRow key={i.task.id} {...i} p={p} update={update} />
                ))}
              </>
            )}
          </Card>
        );
      })}
    </>
  );
}
function Ideas({ p, update }: PanelProps) {
  const [draft, set] = useState<Project['ideas'][number] | null>(null);
  return (
    <>
      <button
        className="btn accent"
        onClick={() => set({ id: crypto.randomUUID(), text: '', metric: '', fact: '', decision: '' })}
      >
        Новая гипотеза
      </button>
      <Dialog open={!!draft} title="Гипотеза" onClose={() => set(null)}>
        {draft && (
          <form
            className="editor-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await update((v) => {
                  v.ideas = [draft, ...v.ideas.filter((h) => h.id !== draft.id)];
                })
              )
                set(null);
            }}
          >
            {(['text', 'metric', 'fact', 'decision'] as const).map((k, i) => (
              <label key={k}>
                {['Гипотеза', 'Как проверяем и критерий успеха', 'Результат проверки', 'Решение'][i]}
                <textarea
                  required={!i}
                  maxLength={1200}
                  value={draft[k]}
                  onChange={(e) => set({ ...draft, [k]: e.target.value })}
                />
              </label>
            ))}
            <button className="btn accent">Сохранить</button>
          </form>
        )}
      </Dialog>
      {p.ideas.map((h) => (
        <Card key={h.id}>
          <h2>{h.text}</h2>
          <p>{h.metric}</p>
          <p>{h.fact}</p>
          <strong>{h.decision || 'На проверке'}</strong>
          <div className="or-actions">
            <button onClick={() => set(h)}>Изменить</button>
            <button
              onClick={() => {
                if (confirm('Удалить гипотезу?'))
                  void update((v) => {
                    v.ideas = v.ideas.filter((x) => x.id !== h.id);
                  });
              }}
            >
              Удалить гипотезу
            </button>
          </div>
        </Card>
      ))}
    </>
  );
}
