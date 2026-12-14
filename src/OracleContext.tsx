import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useApp } from './AppContext';
import { request } from './lib/api';
import type { Task } from './types';

export type ProjectLink = { id: string; inbox: boolean; direction: string; sprint: boolean; minutes: number };
export type Sprint = {
  id: string;
  result: string;
  start: string;
  end: string;
  minutes: number;
  ids: string[];
  status: 'draft' | 'active' | 'closed';
  summary?: string;
};
export type Project = {
  created: string;
  cycles: Sprint[];
  ideas: { id: string; text: string; metric: string; fact: string; decision: string }[];
  previous: number;
  id: string;
  name: string;

  archived: boolean;
  directions: { id: string; name: string; priority: number }[];
  links: ProjectLink[];
  log: { at: string; text: string }[];
};
type Snapshot = { revision: number; projects: Project[]; tasks: Task[] };
export function record(p: Project, text: string) {
  p.log.unshift({ at: new Date().toISOString(), text });
}
export function attach(projects: Project[], task: Pick<Task, 'id' | 'title'>, id: string, inbox = true) {
  const target = projects.find((p) => p.id === id);
  if (id && (!target || target.archived)) throw Error('Выбери активный проект');
  for (const p of projects)
    if (p.links.some((l) => l.id === task.id)) {
      if (p === target) return;
      p.links = p.links.filter((l) => l.id !== task.id);
      record(p, 'Убрана задача «' + task.title + '»');
    }
  if (target) {
    target.links.unshift({ id: task.id, inbox, direction: '', sprint: false, minutes: 0 });
    record(target, 'Добавлена задача «' + task.title + '»');
  }
}
function useStore() {
  const { ready, tab, tasks, buffer, notify, refreshTasks, demo } = useApp();
  const [doc, setDoc] = useState<Snapshot>({ revision: 0, projects: [], tasks: [] });
  const [loaded, setLoaded] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [selected, select] = useState(''),
    [section, sectionTo] = useState(0);
  const version = useRef(0),
    writing = useRef(false),
    current = useRef(doc);
  function setSnapshot(s: Snapshot) {
    current.current = s;
    setDoc(s);
    setError('');
    setLoaded(true);
  }
  async function reload() {
    if (!ready || writing.current) return;
    const n = ++version.current;
    try {
      if (demo) throw Error('Для работы с проектами войди в ProDesk.');
      const s = await request<Snapshot>('os6', 'oracle_read');
      if (!Array.isArray(s.projects) || !Array.isArray(s.tasks)) throw Error('Обнови сервер Оракула.');
      for (const project of s.projects) {
        if (!project.cycles) {
          const legacy = project as Project & Pick<Sprint, 'result' | 'start' | 'end' | 'minutes'>;
          const { result, start, end, minutes } = legacy;
          project.created = project.log.at(-1)?.at || start;
          project.previous = project.log.filter(
            (l) => l.text.startsWith('Спринт ') && l.text.includes('Готово'),
          ).length;
          project.ideas = [];
          project.cycles = [
            {
              id: project.id,
              result,
              start,
              end,
              minutes,
              status: 'active',
              ids: project.links.filter((l) => l.sprint).map((l) => l.id),
            },
          ];
          for (const key of ['start', 'end', 'minutes', 'result']) Reflect.deleteProperty(project, key);
        }
      }
      if (n === version.current) setSnapshot(s);
    } catch (e: any) {
      if (n === version.current) setError(e.message);
    }
  }
  useEffect(() => {
    void reload();
  }, [ready, tab]);
  useEffect(() => {
    const refresh = () => void reload();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [ready]);
  async function save(change: (ps: Project[]) => void) {
    if (writing.current || !loaded) {
      notify('Дождись загрузки проектов');
      return false;
    }
    writing.current = true;
    setBusy(true);
    version.current++;
    try {
      const { revision, projects } = current.current;
      const next = structuredClone(projects);
      change(next);
      for (const p of next) {
        const ids = new Set(p.links.map((l) => l.id));
        for (const cycle of p.cycles)
          if (cycle.status !== 'closed') cycle.ids = cycle.ids.filter((id) => ids.has(id));
        for (const l of p.links) {
          l.inbox = false;
          l.sprint = p.cycles.some((c) => c.status === 'active' && c.ids.includes(l.id));
        }
      }
      const r = await request<{ revision: number }>('os6', 'oracle_save', { projects: next, revision });
      setSnapshot({ ...current.current, projects: next, revision: r.revision });
      return true;
    } catch (e: any) {
      notify(e.message);
      setError(e.message);
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    function completed(event: Event) {
      const task = (event as CustomEvent<Task>).detail;
      if (!current.current.projects.some((p) => p.links.some((l) => l.id === task.id))) return;
      void save((ps) => {
        const project = ps.find((p) => p.links.some((l) => l.id === task.id));
        if (project) record(project, (task.completed ? 'Выполнено · ' : 'Снова в работе · ') + task.title);
      });
    }
    window.addEventListener('prodesk:completion', completed);
    return () => window.removeEventListener('prodesk:completion', completed);
  }, [loaded]);
  const byId = new Map([...doc.tasks, ...buffer, ...tasks].map((t) => [t.id, t]));
  const owner = (id: string) => doc.projects.find((p) => p.links.some((l) => l.id === id));
  async function assign(t: Pick<Task, 'id' | 'title'>, id: string, inbox = true) {
    const success = await save((ps) => attach(ps, t, id, inbox));
    if (success) await reload();
    return success;
  }
  const moving = useRef(false),
    [pending, setMoving] = useState(false);
  async function schedule(t: Task, day: string | null) {
    if (t.completed || writing.current || moving.current || t.day === day) return;
    moving.current = true;
    setMoving(true);
    try {
      await request('os8', 'task_native_patch', { taskId: t.id, key: 'day', value: day });
      const p = owner(t.id);
      if (p)
        await save((ps) =>
          record(
            ps.find((x) => x.id === p.id)!,
            t.title + ' → ' + (day || 'Без даты'),
          ),
        );
      await Promise.all([refreshTasks(), reload()]);
      notify(day ? 'В плане на ' + day : 'Дата снята');
    } catch (e: any) {
      notify(e.message);
      await reload();
    } finally {
      moving.current = false;
      setMoving(false);
    }
  }
  return {
    projects: doc.projects,
    loaded,
    error,
    busy: busy || pending,
    byId,
    owner,
    assign,
    save,
    reload,
    schedule,
    selected,
    select,
    section,
    sectionTo,
  };
}
const Context = createContext<ReturnType<typeof useStore> | null>(null);
export function OracleProvider({ children }: { children: React.ReactNode }) {
  return <Context.Provider value={useStore()}>{children}</Context.Provider>;
}
export function useOracle() {
  return useContext(Context)!;
}
export function ProjectSelect({ task, close }: { task: Task; close?: () => void }) {
  const o = useOracle(),
    project = o.owner(task.id);
  return (
    <select
      aria-label="Проект"
      disabled={o.busy || !o.loaded}
      value={project?.id || ''}
      onChange={async (e) => {
        if (await o.assign(task, e.target.value)) close?.();
      }}
    >
      <option value="">Без проекта</option>
      {o.projects
        .filter((p) => !p.archived || p === project)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </select>
  );
}
