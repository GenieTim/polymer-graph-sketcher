/**
 * Functional tests of the property fields, with the real page
 */

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { ActionManager, AddNodeAction, PropertyUpdateAction, SelectNodesAction } from '@/actions';
import { Application } from '@/core/Application';
import { CommandRegistry } from '@/core/CommandRegistry';
import { Container } from '@/core/Container';
import { InteractionModeFactory } from '@/interaction-modes/ModeFactory';
import { Graph, Node, Point } from '@/models';
import { FileService, GraphOperationsService, SelectionService, StorageService, doRandomWalk } from '@/services';
import type { Selectable } from '@/services';
import { Rectangle } from '@/rendering';
import { Colour, GlobalSettings, assignDefaultStyle, createDefaultStyle } from '@/utils';
import html from '../../index.html?raw';

/** Without scripts and external styles */
const body = html
  .slice(html.indexOf('<body>') + 6, html.indexOf('</body>'))
  .replace(/<script[\s\S]*?<\/script>/g, '');

describe('Property fields', () => {
  const container = Container.getInstance();
  let graph: Graph;
  let selection: SelectionService;
  let settings: GlobalSettings;
  let manager: ActionManager;

  const input = (id: string) => document.getElementById(id) as HTMLInputElement;
  const fire = (id: string, type: string) => input(id).dispatchEvent(new Event(type, { bubbles: true }));
  const enter = (id: string, value: string) => {
    input(id).value = value;
    fire(id, 'input');
    fire(id, 'change');
  };
  const check = (id: string, checked: boolean) => {
    input(id).checked = checked;
    fire(id, 'change');
  };
  const clickButton = (id: string) => (document.getElementById(id) as HTMLButtonElement).click();
  const clickCanvas = (x: number, y: number, init: MouseEventInit = {}) =>
    document.getElementById('canvas')!.dispatchEvent(
      new MouseEvent('click', { clientX: x, clientY: y, bubbles: true, ...init })
    );
  const setMode = (mode: string) => container.get<InteractionModeFactory>('modeFactory').setCurrentMode(mode);
  /** Select anything, including edges and arrows, and notify as for any action */
  const select = (...items: Selectable[]) => manager.addAction(new SelectNodesAction(items as Node[], true));
  const nodes = (...ids: number[]) => ids.map((id) => graph.getNode(id));
  const summary = () => document.getElementById('selection-summary')!.textContent;
  const isDisabled = (kind: string) => document.getElementById(`${kind}StyleFields`)!.hasAttribute('disabled');
  const marker = (id: string) => document.getElementById(`${id}Mixed`)!;
  const lastNode = () => graph.getAllNodes().slice(-1)[0];

  beforeAll(async () => {
    localStorage.clear();
    document.body.innerHTML = body;
    await import('@/main');
    await vi.waitFor(() => container.get('commands'));
    graph = container.get('graph');
    selection = container.get('selection');
    settings = container.get('settings');
    manager = container.get('actionManager');
  });

  beforeEach(() => {
    graph.clear();
    selection.clearSelection();
    Object.assign(settings, { backgroundColor: '#ffffff', borderColor: '#000000', disablePBC: false });
    assignDefaultStyle(settings.defaultStyle, createDefaultStyle());
    // 0 -edge-> 1 -arrow-> 2
    graph.setNode(new Node(0, new Point(100, 100), 20, 3, '#ff0000', '#000000'));
    graph.setNode(new Node(1, new Point(200, 100), 20, 4, '#00ff00', '#000000'));
    graph.setNode(new Node(2, new Point(300, 100), 8, 3, '#000', '#000000'));
    graph.addEdge(0, 1, '#0000ff', 5);
    graph.addArrow(1, 2, '#00ffff', 6, true, false);
    container.get<{ value: number }>('nodeCounter').value = 3;
    setMode('vertex');
    manager.clear();
  });

  it('starts with the values of the page', () => {
    const page = new DOMParser().parseFromString(body, 'text/html');
    const value = (id: string) => page.getElementById(id)!.getAttribute('value')!.toLowerCase();
    const isChecked = (id: string) => page.getElementById(id)!.hasAttribute('checked');
    expect(createDefaultStyle()).toEqual({
      vertex: {
        radius: Number(value('vertexRadius')), strokeWidth: Number(value('vertexStrokeWidth')),
        fillColor: value('nodeFillColor'), strokeColor: value('nodeColor'),
      },
      edge: { color: value('edgeColor'), weight: Number(value('lineWidth')) },
      arrow: {
        color: value('arrowColor'), width: Number(value('arrowWidth')),
        headAtStart: isChecked('arrowHeadAtStart'), headAtEnd: isChecked('arrowHeadAtEnd'),
      },
    });
  });

  it('shows the selected vertex, without affecting the next new one', () => {
    setMode('select');
    clickCanvas(100, 100);
    expect(summary()).toBe('1 vertex selected');
    expect(input('vertexRadius').value).toBe('20');
    expect(input('nodeFillColor').value).toBe('#ff0000');

    setMode('vertex');
    clickCanvas(400, 300);
    expect(lastNode()).toMatchObject({ id: 3, ...createDefaultStyle().vertex });
    expect(input('vertexRadius').value).toBe('5.5');
  });

  it('changes only the selected vertices, undoably', () => {
    select(...nodes(0, 2));
    enter('vertexRadius', '12');
    expect(graph.getAllNodes().map(({ radius }) => radius)).toEqual([12, 20, 12]);
    expect(settings.defaultStyle).toEqual(createDefaultStyle());

    manager.undo();
    expect(graph.getAllNodes().map(({ radius }) => radius)).toEqual([20, 20, 8]);
    expect(input('vertexRadius').value).toBe('');
    manager.redo();
    expect(input('vertexRadius').value).toBe('12');
  });

  it('edits the defaults if nothing is selected, undoably', () => {
    expect(summary()).toBe('Nothing selected');
    enter('vertexRadius', '9');
    enter('arrowColor', '#123456');
    check('arrowHeadAtStart', true);
    expect(settings.defaultStyle.vertex.radius).toBe(9);
    expect(settings.defaultStyle.arrow).toMatchObject({ color: '#123456', headAtStart: true });
    expect(graph.getNode(0).radius).toBe(20);

    clickCanvas(400, 300);
    expect(lastNode().radius).toBe(9);
    for (let i = 0; i < 4; i++) manager.undo();
    expect(settings.defaultStyle).toEqual(createDefaultStyle());
    expect(input('vertexRadius').value).toBe('5.5');
    expect(input('arrowHeadAtStart').checked).toBe(false);
  });

  it('shows mixed values, and writes nothing until they are edited', () => {
    const before = JSON.stringify(graph);
    select(...nodes(0, 1));
    expect(input('vertexRadius')).toMatchObject({ value: '20', placeholder: '' });
    expect(input('vertexStrokeWidth')).toMatchObject({ value: '', placeholder: 'mixed' });
    expect(input('nodeFillColor').hasAttribute('data-mixed')).toBe(true);
    expect(marker('nodeFillColor')).toMatchObject({ hidden: false, textContent: 'mixed' });
    expect(marker('nodeColor').hidden).toBe(true);
    fire('vertexStrokeWidth', 'blur');
    expect(JSON.stringify(graph)).toBe(before);

    enter('nodeFillColor', '#abcdef');
    expect(nodes(0, 1, 2).map(({ fillColor }) => fillColor)).toEqual(['#abcdef', '#abcdef', '#000']);
    expect(marker('nodeFillColor').hidden).toBe(true);
  });

  it('shows mixed checkboxes as indeterminate', () => {
    graph.addArrow(0, 2, '#00ffff', 6, false, false);
    select(...nodes(0, 1, 2));
    expect(input('arrowHeadAtStart').indeterminate).toBe(true);
    expect(input('arrowHeadAtEnd')).toMatchObject({ indeterminate: false, checked: false });
    check('arrowHeadAtStart', true);
    expect(graph.getAllArrows().map(({ headAtStart }) => headAtStart)).toEqual([true, true]);
    expect(input('arrowHeadAtStart')).toMatchObject({ indeterminate: false, checked: true });
  });

  it('applies to edges and arrows between selected vertices', () => {
    select(...nodes(0, 1, 2));
    expect(summary()).toBe('3 vertices, 1 edge, 1 arrow selected');
    expect([input('lineWidth').value, input('arrowWidth').value]).toEqual(['5', '6']);
    enter('lineWidth', '7');
    enter('arrowColor', '#111111');
    expect(graph.getAllEdges()[0].weight).toBe(7);
    expect(graph.getAllArrows()[0].color).toBe('#111111');
  });

  it('supports edges and arrows that are selected directly', () => {
    setMode('select');
    select(graph.getAllEdges()[0]);
    expect(summary()).toBe('1 edge selected');
    expect([isDisabled('vertex'), isDisabled('edge'), isDisabled('arrow')]).toEqual([true, false, true]);
    enter('edgeColor', '#222222');
    expect(graph.getAllEdges()[0].color).toBe('#222222');
    enter('vertexRadius', '50'); // not possible in browsers
    expect(graph.getAllNodes().map(({ radius }) => radius)).toEqual([20, 20, 8]);
    expect(settings.defaultStyle).toEqual(createDefaultStyle());

    select(graph.getAllArrows()[0], ...nodes(0, 1));
    expect(summary()).toBe('2 vertices, 1 edge, 1 arrow selected');
    manager.addAction(new SelectNodesAction([], true));
    expect([isDisabled('vertex'), isDisabled('edge'), isDisabled('arrow')]).toEqual([false, false, false]);
  });

  it('ignores selected items that are not in the graph anymore', () => {
    const [edge] = graph.getAllEdges();
    selection.setSelectedItems([graph.getNode(0), edge]);
    graph.clear();
    expect(selection.getEffectiveItems(graph)).toEqual({ nodes: [], edges: [], arrows: [] });
  });

  it.each(['', '0', '-3', 'abc'])('restores the shown value instead of applying "%s"', (value) => {
    select(graph.getNode(0));
    manager.clear();
    enter('vertexRadius', value);
    expect(graph.getNode(0).radius).toBe(20);
    expect(input('vertexRadius').value).toBe('20');
    expect(manager.canUndo).toBe(false);
  });

  it('keeps a number being typed, and applies it to what was selected', () => {
    select(graph.getNode(0));
    input('vertexRadius').value = '1';
    fire('vertexRadius', 'input');
    select(graph.getNode(2));
    expect(input('vertexRadius').value).toBe('1');
    expect(input('vertexStrokeWidth').value).toBe('3');

    input('vertexRadius').value = '15';
    fire('vertexRadius', 'input');
    fire('vertexRadius', 'change');
    expect(nodes(0, 2).map(({ radius }) => radius)).toEqual([15, 8]);
    expect(input('vertexRadius').value).toBe('8');
  });

  it('copies the shown style to the defaults on request', () => {
    const button = document.getElementById('useAsDefaultButton')!;
    expect(button.hidden).toBe(true);
    select(...nodes(0, 1)); // different fill colours and stroke widths
    expect(button.hidden).toBe(false);
    clickButton('useAsDefaultButton');
    expect(settings.defaultStyle).toEqual({
      vertex: { ...createDefaultStyle().vertex, radius: 20 },
      edge: { color: '#0000ff', weight: 5 },
      arrow: createDefaultStyle().arrow,
    });
    clickCanvas(400, 300);
    expect(lastNode().radius).toBe(20);

    manager.undo();
    manager.undo();
    expect(settings.defaultStyle).toEqual(createDefaultStyle());
  });

  it('redoes creating a vertex with its original style', () => {
    clickCanvas(400, 300);
    manager.undo();
    settings.defaultStyle.vertex.radius = 30;
    manager.redo();
    expect(lastNode().radius).toBe(5.5);

    const action = new AddNodeAction(10, new Point(1, 1));
    settings.defaultStyle.vertex.radius = 40;
    manager.addAction(action);
    expect(graph.getNode(10).radius).toBe(30);
  });

  it('draws edges, arrows, walks and side chains in the default style', () => {
    enter('lineWidth', '4');
    enter('vertexRadius', '7');
    enter('arrowWidth', '3');
    select(graph.getNode(0)); // must not matter

    const walk = doRandomWalk(new Point(50, 50));
    expect(walk.nodes.every(({ radius }) => radius === 7)).toBe(true);
    expect(walk.edges.every(({ weight }) => weight === 4)).toBe(true);

    setMode('edge');
    clickCanvas(300, 100);
    expect(graph.getAllEdges().slice(-1)[0]).toMatchObject({ color: '#000000', weight: 4 });
    setMode('arrow');
    select(graph.getNode(0));
    clickCanvas(300, 100);
    expect(graph.getAllArrows().slice(-1)[0]).toMatchObject({
      color: '#ff0000', width: 3, headAtStart: false, headAtEnd: true,
    });

    select(graph.getNode(0)); // with the edges to 1 and 2
    container.get<GraphOperationsService>('graphOperations').generateSideChains(20, 1, 0, 0);
    expect(lastNode().radius).toBe(7);
    expect(graph.getAllEdges().slice(-1)[0].weight).toBe(4);
  });

  describe('canvas settings', () => {
    it('can be undone, and are what is rendered', () => {
      const background = () =>
        (container.get<Application>('app').elementsToDraw.value[0] as Rectangle & { fillColor: string }).fillColor;
      enter('backgroundColor', '#aabbcc');
      enter('borderColor', '#112233');
      check('disablePBC', true);
      expect(settings).toMatchObject({ backgroundColor: '#aabbcc', borderColor: '#112233', disablePBC: true });
      expect(background()).toBe('#aabbcc');

      for (let i = 0; i < 3; i++) manager.undo();
      expect(settings).toMatchObject({ backgroundColor: '#ffffff', borderColor: '#000000', disablePBC: false });
      expect(background()).toBe('#ffffff');
      expect([input('backgroundColor').value, input('borderColor').value]).toEqual(['#ffffff', '#000000']);
      expect(input('disablePBC').checked).toBe(false);
    });

    it('can be changed while something is selected', () => {
      select(graph.getNode(0));
      enter('backgroundColor', '#aabbcc');
      expect(settings.backgroundColor).toBe('#aabbcc');
    });
  });

  describe('files', () => {
    const load = (data: unknown) => container.get<FileService>('fileService').loadState(data);
    const createFile = (fileSettings: object = {}) => ({
      graph: { nodes: [], edges: [] }, settings: fileSettings,
    });

    it('contain the default style, which undoing an import restores', () => {
      enter('vertexRadius', '9');
      const file = JSON.parse(JSON.stringify(StorageService.serialize(graph, settings)));
      enter('vertexRadius', '11');
      enter('edgeColor', '#123123');

      load(file);
      expect(settings.defaultStyle.vertex.radius).toBe(9);
      expect(input('vertexRadius').value).toBe('9');
      expect(input('edgeColor').value).toBe('#000000');

      manager.undo();
      expect(settings.defaultStyle.vertex.radius).toBe(11);
      expect(input('edgeColor').value).toBe('#123123');
      // Earlier actions still refer to the same objects
      for (let i = 0; i < 3; i++) manager.undo();
      expect(settings.defaultStyle).toEqual(createDefaultStyle());
    });

    it('keep the current defaults for whatever is missing or invalid', () => {
      enter('vertexRadius', '9');
      load(createFile());
      expect(settings.defaultStyle.vertex.radius).toBe(9);
      load(createFile({
        defaultStyle: { vertex: { radius: -1, strokeWidth: '4', fillColor: 'x', strokeColor: '#ABC' }, edge: null },
      }));
      expect(settings.defaultStyle).toEqual({
        ...createDefaultStyle(),
        vertex: { ...createDefaultStyle().vertex, radius: 9, strokeColor: '#aabbcc' },
      });
    });

    it('can contain colours in short form', () => {
      load({
        graph: {
          nodes: [{ id: 0, coordinates: { x: 1, y: 1 }, radius: 5, strokeWidth: 1, fillColor: '#F00', strokeColor: 'transparent' }],
          edges: [],
        },
        settings: { backgroundColor: '#000', borderColor: 'invalid' },
      });
      expect(settings).toMatchObject({ backgroundColor: '#000000', borderColor: '#000000' });
      expect(input('backgroundColor').value).toBe('#000000');
      expect(graph.getNode(0)).toMatchObject({ fillColor: '#ff0000', strokeColor: 'transparent' });
      select(graph.getNode(0));
      expect(marker('nodeColor')).toMatchObject({ hidden: false, textContent: 'transparent' });
    });
  });

  it('merges edges only when clicking the button', () => {
    enter('mergeConnectionColor', '#0000ff');
    expect(graph.getNrOfNodes()).toBe(3);
    clickButton('mergeEdgesButton');
    expect(graph.getNrOfNodes()).toBe(2);
    manager.undo();
    expect(graph.getNrOfNodes()).toBe(3);

    manager.clear();
    enter('mergeConnectionColor', '#00ff00');
    clickButton('mergeEdgesButton');
    expect(manager.canUndo).toBe(false);
  });

  it('selects by stroke only when clicking the button', () => {
    graph.getNode(1).strokeColor = '#ff0000';
    graph.getNode(2).strokeColor = 'transparent';
    enter('selectVerticesStroke', '#fe0000');
    expect(selection.empty).toBe(true);
    clickButton('selectByStrokeButton');
    expect(selection.getSelectedItems()).toEqual(nodes(1));
  });

  it('resets the shape of bonds when clearing the canvas, undoably', () => {
    Object.assign(graph, { zigzagSpacing: 8, zigzagLength: 0, zigzagEndLengths: 3 });
    container.get<CommandRegistry>('commands').execute('file.new');
    expect(graph).toMatchObject({ zigzagSpacing: 4, zigzagLength: 3, zigzagEndLengths: 1.5 });
    manager.undo();
    expect(graph).toMatchObject({ zigzagSpacing: 8, zigzagLength: 0, zigzagEndLengths: 3 });
  });

  it('does not add actions without effect to the history', () => {
    manager.addAction(new PropertyUpdateAction([graph.getNode(0)], { radius: 20 }));
    expect(manager.canUndo).toBe(false);
  });
});

describe('Colour conversion', () => {
  it.each([
    ['#000', '#000000'], ['#AbC', '#aabbcc'], ['#FFFFFF', '#ffffff'], ['#1234', '#112233'],
    ['#12345678', '#123456'], ['rgb(1, 2, 255)', '#0102ff'], ['rgba(1,2,3,0.5)', '#010203'],
    ['red', null], ['', null], ['#12', null],
  ])('converts %s for colour inputs', (colour, expected) => {
    expect(Colour.toOpaqueHex(colour)).toBe(expected);
  });

  it.each([
    ['#000', '#000000'], ['#abcF', '#aabbcc'], ['#ABCDEFff', '#abcdef'],
    ['#1234', '#1234'], ['#12345678', '#12345678'], ['red', 'red'], [undefined, undefined],
  ])('normalises %s without changing the appearance', (colour, expected) => {
    expect(Colour.normalise(colour)).toBe(expected);
  });
});
