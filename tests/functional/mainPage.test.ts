/**
 * Functional tests of the real page: index.html together with main.ts
 */

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { ActionManager } from '@/actions';
import { CommandRegistry } from '@/core/CommandRegistry';
import { Container } from '@/core/Container';
import { Graph } from '@/models';
import { GlobalSettings } from '@/utils';
import { mockDownload } from '../testUtils';
import html from '../../index.html?raw';

describe('Main page', () => {
  const container = Container.getInstance();
  let graph: Graph;
  const button = (id: string) => document.getElementById(id) as HTMLButtonElement;
  const clickCanvas = (x: number, y: number) =>
    document.getElementById('canvas')!.dispatchEvent(
      new MouseEvent('click', { clientX: x, clientY: y, bubbles: true })
    );
  const press = (key: string, init: KeyboardEventInit = {}) =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));

  beforeAll(async () => {
    // Without scripts and external styles
    document.body.innerHTML = html
      .slice(html.indexOf('<body>') + 6, html.indexOf('</body>'))
      .replace(/<script[\s\S]*?<\/script>/g, '');
    await import('@/main');
    await vi.waitFor(() => container.get('commands'));
    graph = container.get('graph');
  });

  beforeEach(() => {
    graph.clear();
    container.get<ActionManager>('actionManager').clear();
  });

  it('offers undo and redo buttons that follow the history', () => {
    expect([button('undoButton').disabled, button('redoButton').disabled]).toEqual([true, true]);

    clickCanvas(100, 100);
    expect([button('undoButton').disabled, button('redoButton').disabled]).toEqual([false, true]);

    button('undoButton').click();
    expect(graph.getNrOfNodes()).toBe(0);
    expect([button('undoButton').disabled, button('redoButton').disabled]).toEqual([true, false]);

    button('redoButton').click();
    expect(graph.getNrOfNodes()).toBe(1);
  });

  it('undoes and redoes with the keyboard', () => {
    clickCanvas(100, 100);
    press('z', { ctrlKey: true });
    expect(graph.getNrOfNodes()).toBe(0);
    press('Z', { metaKey: true, shiftKey: true });
    expect(graph.getNrOfNodes()).toBe(1);
    press('z', { metaKey: true });
    press('y', { ctrlKey: true });
    expect(graph.getNrOfNodes()).toBe(1);
  });

  it('does not undo while exporting', () => {
    clickCanvas(100, 100);
    const settings = container.get<GlobalSettings>('settings');
    settings.isScaled = true;
    try {
      expect(container.get<CommandRegistry>('commands').execute('edit.undo')).toBe(false);
    } finally {
      settings.isScaled = false;
    }
    expect(graph.getNrOfNodes()).toBe(1);
  });

  it('notifies about changes of the selection', () => {
    clickCanvas(100, 100);
    const observer = vi.fn();
    const unsubscribe = container.get<CommandRegistry>('commands').changes.subscribe(observer);
    press('c');
    expect(observer).toHaveBeenCalled(); // by the action, and by the command that ran it
    observer.mockClear();
    press('c'); // nothing left to clear
    expect(observer).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('saves only the graph with Cmd+S', () => {
    const original = document.createElement;
    const { downloadedFiles } = mockDownload();
    press('s', { metaKey: true });
    document.createElement = original;
    expect(downloadedFiles.map(({ filename }) => filename)).toEqual(['graph.json']);
  });
});
