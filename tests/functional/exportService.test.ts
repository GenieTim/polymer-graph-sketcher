/**
 * Functional tests for the export of images for papers and slides
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Container } from '@/core/Container';
import { Application } from '@/core/Application';
import { CanvasFacade } from '@/facades/CanvasFacade';
import { Graph, Node, Point } from '@/models';
import { SVGCanvasRenderingContext2D } from '@/rendering';
import { crc32, setPngResolution } from '@/rendering/pngResolution';
import {
  DEFAULT_EXPORT_OPTIONS,
  EXPORT_PRESETS,
  ExportOptions,
  ExportService,
  getExportSize,
} from '@/services/ExportService';
import { cleanupTestEnvironment, createTestContainer, createTestGraph } from '../testUtils';

const CANVAS_SIZE = { x: 825, y: 445 };
/** A PNG of 1x1 pixels */
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (character) => character.charCodeAt(0)
);

/** Read the chunks of a PNG, and verify their checksums */
function readChunks(png: Uint8Array): { type: string; data: DataView }[] {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const chunks = [];
  for (let position = 8; position < png.length; ) {
    const length = view.getUint32(position);
    const typeAndData = png.subarray(position + 4, position + 8 + length);
    expect(view.getUint32(position + 8 + length)).toBe(crc32(typeAndData));
    chunks.push({
      type: String.fromCharCode(...typeAndData.subarray(0, 4)),
      data: new DataView(png.buffer, png.byteOffset + position + 8, length),
    });
    position += 12 + length;
  }
  return chunks;
}

describe('PNG resolution', () => {
  it('calculates the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('is stored before the image data, and only once', () => {
    const chunks = readChunks(setPngResolution(setPngResolution(PNG, 72), 300));
    expect(chunks.map(({ type }) => type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    const { data } = chunks[1];
    expect([data.getUint32(0), data.getUint32(4), data.getUint8(8)]).toEqual([11811, 11811, 1]);
  });
});

describe('Export size', () => {
  it('follows from the width and resolution', () => {
    expect(getExportSize(DEFAULT_EXPORT_OPTIONS, CANVAS_SIZE)).toMatchObject({
      width: 2008,
      height: 1083,
      physicalSize: { width: 170, height: 91.697 },
      dpi: 300,
      reduced: false,
    });
    expect(getExportSize({ format: 'png', size: { unit: 'px', width: 1920 } }, CANVAS_SIZE)).toMatchObject({
      width: 1920,
      height: 1036,
      physicalSize: null,
      dpi: null,
      reduced: false,
    });
  });

  it('offers presets that need no reduction', () => {
    const widths = EXPORT_PRESETS.map(({ size }) => getExportSize({ format: 'png', size }, CANVAS_SIZE));
    expect(widths.map(({ width }) => width)).toEqual([1004, 2008, 2008, 4016, 1920]);
    expect(widths.some(({ reduced }) => reduced)).toBe(false);
  });

  it('is reduced to what browsers support, keeping the physical size', () => {
    const size = { unit: 'mm', width: 1000, dpi: 1200 } as const;
    const png = getExportSize({ format: 'png', size }, CANVAS_SIZE);
    expect(png.reduced).toBe(true);
    expect(png.width).toBe(16384);
    expect(png.width * png.height).toBeLessThanOrEqual(2 ** 28);
    expect(png.physicalSize!.width).toBe(1000);
    expect(png.dpi).toBeCloseTo((16384 / 1000) * 25.4);
    expect(getExportSize({ format: 'svg', size }, CANVAS_SIZE).reduced).toBe(false);
  });

  it.each([0, -1, NaN, Infinity])('rejects a width or resolution of %d', (value) => {
    expect(() => getExportSize({ format: 'png', size: { unit: 'px', width: value } }, CANVAS_SIZE)).toThrow();
    expect(() => getExportSize({ format: 'png', size: { unit: 'mm', width: 85, dpi: value } }, CANVAS_SIZE)).toThrow();
  });
});

describe('SVG context', () => {
  it('nests saved states and clips to a rectangle', () => {
    const ctx = new SVGCanvasRenderingContext2D(100, 100);
    ctx.save();
    ctx.translate(5, 5);
    ctx.rect(10, 10, 80, 80);
    ctx.clip();
    ctx.save();
    ctx.translate(1, 1);
    ctx.restore();
    expect(ctx.currentXOffset).toBe(5);
    ctx.arc(50, 50, 5, 0, 7);
    ctx.restore();
    ctx.arc(20, 20, 5, 0, 7);
    expect(() => ctx.restore()).toThrow();

    const svg = ctx.getSVG();
    const [clipPath, group, outside] = Array.from(svg.children);
    expect(clipPath.children[0].getAttribute('width')).toBe('80');
    expect(group.getAttribute('clip-path')).toBe(`url(#${clipPath.id})`);
    expect(group.querySelectorAll('circle')).toHaveLength(1);
    expect(outside.tagName).toBe('circle');
  });

  it('does not clip without a saved state', () => {
    const ctx = new SVGCanvasRenderingContext2D(100, 100);
    ctx.rect(0, 0, 1, 1);
    expect(() => ctx.clip()).toThrow();
  });
});

describe('ExportService', () => {
  let container: Container;
  let service: ExportService;
  let graph: Graph;
  let contexts: any[];
  let canvases: HTMLCanvasElement[];

  const options = (changes: Partial<ExportOptions>): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...changes });
  const parse = (markup: string) => {
    const element = document.createElement('div');
    element.innerHTML = markup;
    return element.querySelector('svg')!;
  };

  beforeEach(() => {
    container = createTestContainer(825, 445);
    service = new ExportService(container);
    graph = createTestGraph(container);
    contexts = [];
    canvases = [];
    const original = HTMLCanvasElement.prototype.getContext;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string) {
      const ctx = Object.assign((original as any).call(this, type), { clip: vi.fn() });
      contexts.push(ctx);
      canvases.push(this);
      return ctx;
    } as any);
    HTMLCanvasElement.prototype.toBlob = vi.fn((callback: BlobCallback) => callback(new Blob([PNG])));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    cleanupTestEnvironment();
  });

  describe('PNG', () => {
    it('has the chosen size and resolution', async () => {
      const blob = await service.createPng(DEFAULT_EXPORT_OPTIONS);
      expect([canvases[0].width, canvases[0].height]).toEqual([2008, 1083]);
      expect(contexts[0].scale.mock.calls[0][0]).toBeCloseTo(2008 / 825);
      expect(blob.type).toBe('image/png');
      const chunks = readChunks(new Uint8Array(await blob.arrayBuffer()));
      expect(chunks[1].type).toBe('pHYs');
      expect(chunks[1].data.getUint32(0)).toBe(11811);
    });

    it('has no resolution if the size is in pixels', async () => {
      const blob = await service.createPng(options({ size: { unit: 'px', width: 1920 } }));
      expect(readChunks(new Uint8Array(await blob.arrayBuffer())).map(({ type }) => type)).not.toContain('pHYs');
    });

    it('is clipped instead of framed if transparent', async () => {
      await service.createPng(DEFAULT_EXPORT_OPTIONS);
      expect(contexts[0].rect.mock.calls).toEqual([[10, 10, 805, 425]]);
      expect(contexts[0].clip).toHaveBeenCalledOnce();
    });

    it('has a background, frame and border if chosen', async () => {
      await service.createPng(options({ transparentBackground: false, includeBorder: true }));
      expect(contexts[0].rect.mock.calls).toEqual([
        [0, 0, 825, 445],
        [0, 0, 825, 445],
        [10, 10, 805, 425],
      ]);
      expect(contexts[0].clip).not.toHaveBeenCalled();
    });

    it('touches neither the graph nor the canvas on the page', async () => {
      const { canvas } = container.get<CanvasFacade>('canvas');
      const before = JSON.stringify(graph);
      await service.createPng(DEFAULT_EXPORT_OPTIONS);
      expect(JSON.stringify(graph)).toBe(before);
      expect([canvas.width, canvas.height]).toEqual([825, 445]);
    });
  });

  describe('SVG', () => {
    it('has its size in mm, and the coordinates of the canvas', () => {
      const svg = service.createSvg(options({ format: 'svg' }));
      expect(svg).toContain('width="170mm"');
      expect(svg).toContain('height="91.697mm"');
      expect(svg).toContain('viewBox="0 0 825 445"');
    });

    it('has its size in pixels if chosen', () => {
      const svg = service.createSvg(options({ format: 'svg', size: { unit: 'px', width: 1920 } }));
      expect(svg).toContain('width="1920"');
      expect(svg).toContain('height="1036"');
    });

    it('contains only the clipped graph by default, without the selection', () => {
      container.get<any>('selection').addItem(graph.getNode(0));
      const svg = parse(service.createSvg(options({ format: 'svg' })));
      expect(svg.querySelectorAll('rect')).toHaveLength(1);
      expect(svg.querySelectorAll('clipPath rect')).toHaveLength(1);
      expect(svg.querySelectorAll('circle')).toHaveLength(3);
      expect(svg.querySelectorAll('g[clip-path] circle')).toHaveLength(3);
      expect(container.get<Application>('app').renderModeInteractive.value).toBe(true);
    });

    it('draws both halves of an edge across the boundary inside the clipped group', () => {
      graph.clear();
      graph.setNode(new Node(0, new Point(30, 200)));
      graph.setNode(new Node(1, new Point(800, 200)));
      graph.addEdge(0, 1, '#123456', 2);
      const svg = parse(service.createSvg(options({ format: 'svg' })));
      const lines = Array.from(svg.querySelectorAll('g[clip-path] line'));
      const xs = lines.map((line) => Number(line.getAttribute('x1')));
      expect(Math.min(...xs)).toBeLessThan(10);
      expect(Math.max(...xs)).toBeGreaterThan(815);
    });
  });

  it('draws the border only if chosen', () => {
    const transparent = parse(service.createSvg(options({ format: 'svg', includeBorder: true })));
    expect(transparent.querySelectorAll('rect')).toHaveLength(2);
    const opaque = parse(service.createSvg(options({ format: 'svg', transparentBackground: false })));
    expect(opaque.querySelectorAll('rect')).toHaveLength(2);
    expect(opaque.querySelectorAll('clipPath')).toHaveLength(0);
    // Many programs do not support this colour in SVGs
    expect(opaque.outerHTML).not.toContain('transparent');
  });

  it('refuses to export while the graph is scaled for another export', async () => {
    const scaling = container.get<CanvasFacade>('canvas').getScalingService();
    scaling.scaleForExport(2, graph);
    const result = await service.download();
    scaling.restoreFromScaling(graph);
    expect(result).toEqual({ success: false, message: expect.stringContaining('still running') });
  });

  it.each(['png', 'svg'] as const)('downloads a %s file, also with text that is not Latin', async (format) => {
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    graph.getNode(0).strokeColor = 'var(--π)';
    expect(await service.download(options({ format }))).toEqual({ success: true });
    expect(names).toEqual([`polymer-graph-sketch.${format}`]);
  });

  describe('Clipboard', () => {
    let items: Record<string, Blob | Promise<Blob>>[];
    const write = vi.fn();
    const stubClipboard = (clipboard: unknown, supportsSvg = true) => {
      items = [];
      vi.stubGlobal('navigator', { clipboard });
      vi.stubGlobal('ClipboardItem', class {
        static supports = (type: string) => supportsSvg && type === 'image/svg+xml';
        constructor(content: Record<string, Blob | Promise<Blob>>) {
          items.push(content);
        }
      });
    };

    it('gets a PNG as promise, in the same task as the click', async () => {
      write.mockResolvedValue(undefined);
      stubClipboard({ write });
      const result = service.copyToClipboard();
      expect(write).toHaveBeenCalledOnce();
      expect(items[0]['image/png']).toBeInstanceOf(Promise);
      expect(await result).toEqual({ success: true });
      expect((await items[0]['image/png']).type).toBe('image/png');
    });

    it.each([true, false])('gets an SVG as text, and as image if supported (%s)', async (supported) => {
      write.mockResolvedValue(undefined);
      stubClipboard({ write }, supported);
      expect(await service.copyToClipboard(options({ format: 'svg' }))).toEqual({ success: true });
      expect(Object.keys(items[0])).toEqual(supported ? ['text/plain', 'image/svg+xml'] : ['text/plain']);
      expect(await (await items[0]['text/plain']).text()).toMatch(/^<svg/);
    });

    it.each(['png', 'svg'] as const)('reports that it is unavailable for %s', async (format) => {
      stubClipboard(undefined);
      const result = await service.copyToClipboard(options({ format }));
      expect(result).toEqual({ success: false, message: expect.stringContaining('does not support') });
    });

    it('reports that access was refused', async () => {
      write.mockRejectedValue(Object.assign(new Error('refused'), { name: 'NotAllowedError' }));
      stubClipboard({ write });
      const result = await service.copyToClipboard();
      expect(result).toEqual({ success: false, message: expect.stringContaining('did not allow') });
    });

    it('reports why the image could not be created', async () => {
      HTMLCanvasElement.prototype.toBlob = vi.fn((callback: BlobCallback) => callback(null));
      write.mockImplementation(() => items[0]['image/png']);
      stubClipboard({ write });
      const result = await service.copyToClipboard();
      expect(result).toEqual({ success: false, message: expect.stringContaining('could not create') });
    });
  });
});

describe('Rendering on screen', () => {
  afterEach(cleanupTestEnvironment);

  it('still draws background, edges, temporary elements, nodes, frame and border in this order', () => {
    const container = createTestContainer(800, 600);
    createTestGraph(container, { nodeCount: 2 });
    const app = container.get<Application>('app');
    const extra = { draw: vi.fn() };
    app.render({ x: 1, y: 1 }, [extra]);
    const elements = app.elementsToDraw.value as any[];
    expect(elements).toHaveLength(7);
    expect(elements[0]).toMatchObject({ width: 800, height: 600, lineWidth: 0, fillColor: '#ffffff' });
    expect(elements[2]).toBe(extra);
    expect(elements[3]).toMatchObject({ radius: 10 });
    expect(elements[5]).toMatchObject({ width: 800, height: 600, lineWidth: 20, strokeColor: '#ffffff' });
    expect(elements[6]).toMatchObject({ topLeft: { x: 10, y: 10 }, width: 780, height: 580, lineWidth: 4, strokeColor: '#000000' });
  });
});
