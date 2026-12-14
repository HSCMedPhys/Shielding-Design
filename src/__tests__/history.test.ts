import { describe, expect, it } from 'vitest';
import { History } from '../history';
import { duplicateProject, normalize, projectMeta, projectName } from '../storage';
import { newProject } from '../project';

describe('undo history', () => {
  it('undo / redo step by step, new change clears redo', () => {
    const h = new History<number>();
    h.record(0, 0);
    h.record(1, 1000);
    h.record(2, 2000); // state is now 3
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBe(1);
    expect(h.redo(1)).toBe(2);
    h.record(2, 5000); // new edit -> 9
    expect(h.canRedo).toBe(false);
    expect(h.undo(9)).toBe(2);
  });
  it('rapid changes (typing, dragging) merge into one step', () => {
    const h = new History<string>();
    h.record('', 0);
    h.record('a', 100);
    h.record('ab', 200);
    h.record('abc', 300); // now 'abcd'
    expect(h.undo('abcd')).toBe('');
    expect(h.canUndo).toBe(false);
  });
  it('breakStep separates quick discrete actions', () => {
    const h = new History<number>();
    h.record(0, 0);
    h.breakStep();
    h.record(1, 10);
    expect(h.undo(2)).toBe(1);
    expect(h.undo(1)).toBe(0);
  });
  it('limit drops the oldest steps', () => {
    const h = new History<number>(3);
    for (let i = 0; i < 10; i++) h.record(i, i * 1000);
    expect(h.undo(10)).toBe(9);
    expect(h.undo(9)).toBe(8);
    expect(h.undo(8)).toBe(7);
    expect(h.undo(7)).toBeNull();
  });
});

describe('project library helpers', () => {
  it('names projects by facility and room, falling back to the title', () => {
    const p = newProject();
    expect(projectName(p)).toBe(p.info.title);
    p.info.facility = 'Mercy';
    p.info.room = 'Rad 2';
    expect(projectName(p)).toBe('Mercy – Rad 2');
    expect(projectMeta(p, 5)).toMatchObject({ id: p.id, name: 'Mercy – Rad 2', updated: 5, images: 0 });
  });
  it('old project files without an id get one; duplicates get a new id', () => {
    const p = newProject();
    delete p.id;
    const n = normalize(JSON.parse(JSON.stringify(p)));
    expect(n.id).toMatch(/\w{4,}/);
    n.info.room = 'CT 1';
    const d = duplicateProject(n);
    expect(d.id).not.toBe(n.id);
    expect(d.info.room).toBe('CT 1 (copy)');
    n.info.room = '';
    n.info.facility = 'Mercy';
    expect(projectName(duplicateProject(n))).toBe('Mercy (copy)');
  });
});
