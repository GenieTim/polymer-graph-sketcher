/**
 * Functional tests of the interface around the canvas, with the real page
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { ActionManager, AddNodeAction } from '@/actions';
import { CommandRegistry, MENUS } from '@/core/CommandRegistry';
import { Container } from '@/core/Container';
import { MovieFacade } from '@/facades/MovieFacade';
import { InteractionModeFactory } from '@/interaction-modes/ModeFactory';
import { Graph, Point } from '@/models';
import { AutoSaveService } from '@/services/AutoSaveService';
import { StorageService } from '@/services/StorageService';
import { loadExportPreferences, saveExportPreferences, toExportOptions } from '@/ui/exportPreferences';
import { formatShortcut, matchesShortcut } from '@/ui/shortcuts';
import { GlobalSettings } from '@/utils';
import html from '../../index.html?raw';

const key = (key: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });

describe('Shortcuts', () => {
  it.each<[string, KeyboardEvent, boolean]>([
    ['V', key('v'), true],
    ['V', key('V', { shiftKey: true }), false],
    ['V', key('v', { metaKey: true }), false],
    ['V', key('м', { code: 'KeyV' }), true], // Cyrillic
    ['Shift+A', key('A', { shiftKey: true }), true],
    ['Mod+Shift+Z', key('z', { ctrlKey: true, shiftKey: true }), true],
    ['Mod+Z', key('z', { ctrlKey: true, shiftKey: true }), false],
    ['Mod++', key('+', { metaKey: true }), true],
    ['Mod++', key('+', { metaKey: true, shiftKey: true }), true],
    ['Mod+-', key('-', { ctrlKey: true }), true],
    ['Shift+1', key('!', { shiftKey: true, code: 'Digit1' }), true],
    ['Shift+1', key('+', { shiftKey: true, code: 'Digit1' }), true], // Swiss
    ['Shift+1', key('1', { code: 'Digit1' }), false],
    ['?', key('?', { shiftKey: true }), true],
    ['Escape', key('Escape'), true],
  ])('compares %s', (shortcut, event, expected) => {
    expect(matchesShortcut(event, shortcut)).toBe(expected);
  });

  it('shows shortcuts as usual on the platform', () => {
    expect(formatShortcut('Mod+Shift+Z', true)).toBe('⌘⇧Z');
    expect(formatShortcut('Mod+Shift+Z', false)).toBe('Ctrl+Shift+Z');
    expect(formatShortcut('Mod++', false)).toBe('Ctrl++');
    expect(formatShortcut('Escape', false)).toBe('Esc');
  });
});

describe('Export preferences', () => {
  beforeEach(() => localStorage.clear());

  it('remembers the choices', () => {
    const preferences = {
      ...loadExportPreferences(), format: 'svg' as const, preset: 'custom',
      custom: { unit: 'px' as const, width: 640, dpi: 300 },
    };
    saveExportPreferences(preferences);
    expect(loadExportPreferences()).toEqual(preferences);
    expect(toExportOptions(loadExportPreferences()).size).toEqual({ unit: 'px', width: 640 });
  });

  it('does not need a resolution for SVGs', () => {
    const preferences = {
      ...loadExportPreferences(), preset: 'custom', custom: { unit: 'mm' as const, width: 50, dpi: NaN },
    };
    expect(toExportOptions({ ...preferences, format: 'svg' }).size).toEqual({ unit: 'mm', width: 50, dpi: 300 });
    expect(toExportOptions({ ...preferences, format: 'png' }).size).toEqual({ unit: 'mm', width: 50, dpi: NaN });
  });

  it.each(['null', '{', '{"format":"gif","preset":"none","custom":{"width":-1,"unit":"in"}}'])(
    'falls back to the defaults for %s', (stored) => {
      const defaults = loadExportPreferences();
      localStorage.setItem('polymer-graph-sketcher-export', stored);
      expect(loadExportPreferences()).toEqual(defaults);
    }
  );
});

describe('User interface', () => {
  const container = Container.getInstance();
  let graph: Graph;
  let commands: CommandRegistry;
  let manager: ActionManager;
  let movie: MovieFacade;
  const byId = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T;
  const press = (name: string, target: HTMLElement = document.body, init: KeyboardEventInit = {}) => {
    const event = key(name, init);
    target.dispatchEvent(event);
    return event;
  };
  const addNode = () => manager.addAction(new AddNodeAction(graph.getNextNodeId(), new Point(50, 50)));

  beforeAll(async () => {
    localStorage.clear();
    document.body.innerHTML = html
      .slice(html.indexOf('<body>') + 6, html.indexOf('</body>'))
      .replace(/<script[\s\S]*?<\/script>/g, '');
    await import('@/main');
    await vi.waitFor(() => container.get('userInterface'));
    graph = container.get('graph');
    commands = container.get('commands');
    manager = container.get('actionManager');
    movie = container.get('movie');
  });

  beforeEach(() => {
    graph.clear();
    manager.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('lists every command that is not hidden in its menu', () => {
    const labels = [...document.querySelectorAll('#menu-bar .menu-label')].map((item) => item.textContent);
    expect(labels.sort()).toEqual(MENUS.flatMap((menu) => commands.getByMenu(menu)).map(({ label }) => label).sort());
  });

  it('gives every shortcut to one command only', () => {
    const shortcuts = commands.getAll().flatMap(({ shortcuts }) => shortcuts ?? []);
    expect(new Set(shortcuts).size).toBe(shortcuts.length);
  });

  it('refers only to existing commands', () => {
    document.querySelectorAll<HTMLElement>('[data-command]').forEach(({ dataset }) => {
      expect(commands.get(dataset.command!), dataset.command).not.toBeNull();
    });
  });

  it('shows the current tool, however it was chosen', () => {
    const pressed = () =>
      [...document.querySelectorAll<HTMLElement>('#tool-bar [aria-pressed="true"]')].map(({ dataset }) => dataset.command);
    press('e');
    expect(pressed()).toEqual(['tool.edge']);
    container.get<InteractionModeFactory>('modeFactory').setCurrentMode('vertex');
    expect(pressed()).toEqual(['tool.vertex']);
    press('d');
    expect(pressed()).toEqual(['tool.eraser']);
  });

  it('leaves the keys that number inputs need to them', () => {
    press('v');
    const input = byId<HTMLInputElement>('vertexRadius');
    ['e', '1', 'Backspace', 'ArrowUp'].forEach((name) => {
      expect(press(name, input).defaultPrevented, name).toBe(false);
    });
    expect(press('v', input, { ctrlKey: true }).defaultPrevented).toBe(false);
    press('s', input);
    expect(byId('selection-summary').textContent).toBe('Nothing selected');
    expect(document.querySelector('[data-command="tool.select"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('leaves a field with Escape before clearing the selection', () => {
    addNode();
    const input = byId<HTMLInputElement>('vertexRadius');
    input.focus();
    press('Escape', input);
    expect(byId('selection-summary').textContent).toBe('1 vertex selected');
    press('Escape');
    expect(byId('selection-summary').textContent).toBe('Nothing selected');
  });

  it('shows the start screen for a new drawing until something is drawn', () => {
    addNode();
    expect(byId('start-screen').hidden).toBe(true);
    commands.execute('file.new');
    expect(graph.getNrOfNodes()).toBe(0);
    expect(byId('start-screen').hidden).toBe(false);
    press('Escape');
    expect(byId('start-screen').hidden).toBe(true);

    commands.execute('file.new');
    manager.undo();
    expect(graph.getNrOfNodes()).toBe(1);
    expect(byId('start-screen').hidden).toBe(true);
  });

  it('ignores the shortcut for frames unless recording', () => {
    expect(() => press('f')).not.toThrow();
    expect(movie.getStopMotionFrameCount()).toBe(0);
    expect(byId('movie-panel').hidden).toBe(true);
  });

  it('shows the captured frames, and the state after undoing an import', () => {
    commands.execute('movie.panel');
    byId('startStopMotionBtn').click();
    addNode();
    press('f');
    press('f');
    expect(byId('stopMotionIndicator').textContent).toBe('Recording: 2 frames');
    expect(document.querySelectorAll('#movie-frames li')).toHaveLength(2);
    byId('removeLastFrameBtn').click();
    byId('stopStopMotionBtn').click();
    expect(byId('stopMotionIndicator').textContent).toBe('1 frame captured');
    expect(byId('captureFrameBtn').disabled).toBe(true);
    const data = JSON.parse(JSON.stringify(
      StorageService.serialize(graph, container.get('settings'), movie.getSerializableAnimationData())
    ));

    movie.clearStopMotionFrames();
    commands.execute('movie.panel');
    expect(byId('movie-panel').hidden).toBe(true);
    container.get<any>('fileService').loadState(data);
    expect(byId('movie-panel').hidden).toBe(false);
    expect(byId('clearStopMotionFramesBtn').disabled).toBe(false);
    manager.undo();
    expect(byId('stopMotionIndicator').textContent).toBe('Not recording');
    expect(byId('clearStopMotionFramesBtn').disabled).toBe(true);
  });

  it('saves shortly after changes, but not while exporting', () => {
    const save = vi.spyOn(StorageService, 'saveState');
    const settings = container.get<GlobalSettings>('settings');
    addNode();
    addNode();
    expect(byId('save-status').textContent).toBe('Saving…');
    settings.isScaled = true;
    vi.advanceTimersByTime(3000);
    expect(save).not.toHaveBeenCalled();
    settings.isScaled = false;
    vi.advanceTimersByTime(1100);
    expect(save).toHaveBeenCalledOnce();
    expect(byId('save-status').textContent).toBe('Saved');

    save.mockReturnValueOnce(false);
    addNode();
    vi.advanceTimersByTime(1100);
    expect(byId('save-status').textContent).toBe('Not saved');
    save.mockRestore();
  });

  it('does not save a cleared state again until something changes', () => {
    addNode();
    vi.advanceTimersByTime(1100);
    vi.stubGlobal('confirm', () => true);
    commands.execute('file.clearSavedState');
    window.dispatchEvent(new Event('beforeunload'));
    expect(StorageService.hasSavedState()).toBe(false);
    addNode();
    window.dispatchEvent(new Event('beforeunload'));
    expect(StorageService.hasSavedState()).toBe(true);
    expect(container.get<AutoSaveService>('autoSave').status.value).toBe('saved');
  });

  it('does not overwrite what another tab saved if nothing was drawn here', () => {
    addNode();
    vi.advanceTimersByTime(1100);
    const save = vi.spyOn(StorageService, 'saveState');
    commands.execute('view.zoomIn');
    commands.execute('tool.select');
    window.dispatchEvent(new Event('beforeunload'));
    expect(save).not.toHaveBeenCalled();
    save.mockRestore();
    commands.execute('view.zoomReset');
  });

  it('shows the defaults of what the tool draws, if nothing like that is selected', () => {
    addNode();
    press('e');
    const title = (kind: string) => byId(`${kind}StyleFields`).querySelector('legend')!.textContent;
    expect([title('vertex'), title('edge')]).toEqual(['Selected vertex', 'New edges']);
    expect(['vertex', 'edge', 'arrow'].map((kind) => byId(`${kind}StyleFields`).hidden)).toEqual([false, false, true]);
    expect(byId('canvasFields').hidden).toBe(true);

    const width = byId<HTMLInputElement>('lineWidth');
    width.value = '7';
    width.dispatchEvent(new Event('change'));
    expect(container.get<GlobalSettings>('settings').defaultStyle.edge.weight).toBe(7);
    press('s');
    expect(byId('edgeStyleFields').hidden).toBe(true);
  });
});
