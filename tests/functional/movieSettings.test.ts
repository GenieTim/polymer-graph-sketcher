/**
 * Functional tests for the settings of movies: resolution and interpolation mode
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import { createTestContainer, createTestGraph, cleanupTestEnvironment } from '../testUtils';
import { Container } from '@/core/Container';
import { Application } from '@/core/Application';
import { CanvasFacade } from '@/facades/CanvasFacade';
import { MovieFacade } from '@/facades/MovieFacade';
import { UIFacade } from '@/facades/UIFacade';
import { UIController } from '@/controllers/UIController';
import { Graph } from '@/models/Graph';
import { Point } from '@/models/Point';
import { Vector2d } from '@/models';
import { getMovieScaleFactor } from '@/services/ScalingService';
import { StorageService } from '@/services/StorageService';
import { interpolateCatmullRomWithPBC, interpolateCubicWithPBC, interpolateWithPBC } from '@/utils';
import {
  DEFAULT_MOVIE_RESOLUTION,
  GlobalSettings,
  InterpolationMode,
  MovieResolution,
} from '@/utils/GlobalSettings';

const { FULL_HD, QHD, UHD_4K } = MovieResolution;

/** The actual movie controls of index.html, rather than a copy that could deviate from it */
function addMovieControls(): void {
  // Without the head and scripts, as these would be fetched from the internet
  const html = indexHtml.replace(/<head>[^]*<\/head>|<script[^]*?<\/script>/g, '');
  const page = new DOMParser().parseFromString(html, 'text/html');
  ['stopMotionInterpolate', 'interpolationMode', 'movieResolution'].forEach((id) => {
    const template = document.createElement('div');
    template.innerHTML = page.getElementById(id)!.outerHTML;
    document.body.appendChild(template);
  });
}

const getSelect = (id: string) => document.getElementById(id) as HTMLSelectElement;

function change(element: HTMLInputElement | HTMLSelectElement): void {
  element.dispatchEvent(new Event('change'));
}

describe('Movie settings', () => {
  let container: Container;
  let settings: GlobalSettings;
  let canvasFacade: CanvasFacade;

  const resetSettings = () => {
    settings.movieResolution = DEFAULT_MOVIE_RESOLUTION;
    settings.interpolationMode = InterpolationMode.LINEAR;
  };

  beforeEach(() => {
    container = createTestContainer(825, 445);
    settings = container.get<GlobalSettings>('settings');
    canvasFacade = container.get<CanvasFacade>('canvas');
    resetSettings();
  });

  afterEach(() => {
    resetSettings();
    cleanupTestEnvironment();
  });

  describe('Resolution', () => {
    it('should fit the canvas into the resolution in both orientations', () => {
      expect(getMovieScaleFactor(1920, 1080, UHD_4K)).toBe(2);
      expect(getMovieScaleFactor(825, 445, FULL_HD)).toBeCloseTo(1920 / 825); // limited by the long side
      expect(getMovieScaleFactor(800, 600, FULL_HD)).toBeCloseTo(1080 / 600); // limited by the short side
      expect(getMovieScaleFactor(600, 800, FULL_HD)).toBe(getMovieScaleFactor(800, 600, FULL_HD));
      expect(getMovieScaleFactor(7680, 4320, FULL_HD)).toBe(0.25);
    });

    it('should give even dimensions within the bounds, and the exact canvas size when saving', () => {
      const app = container.get<Application>('app');
      const bounds = { [FULL_HD]: [1920, 1080], [QHD]: [2560, 1440], [UHD_4K]: [3840, 2160] };
      const canvasSizes = [[825, 445], [445, 825], [801, 601], [777, 777], [1921, 1081], [6001, 3999], [5000, 333], [101, 57]];

      Object.values(MovieResolution).forEach((resolution) => {
        canvasSizes.forEach(([width, height]) => {
          canvasFacade.resize(width, height);
          settings.canvasSize = new Point(width, height);
          canvasFacade.withScaledCanvas(
            () => {
              const size = canvasFacade.getDimensions();
              const [long, short] = bounds[resolution];
              const message = `${width}x${height} at ${resolution}: ${size.width}x${size.height}`;
              expect(size.width % 2 + size.height % 2, message).toBe(0);
              expect(Math.max(size.width, size.height), message).toBeLessThanOrEqual(long);
              expect(Math.min(size.width, size.height), message).toBeLessThanOrEqual(short);
              expect(Math.abs(size.width - width * settings.exportScaleFactor), message).toBeLessThanOrEqual(1.001);
              expect(Math.abs(size.height - height * settings.exportScaleFactor), message).toBeLessThanOrEqual(1.001);
              expect(StorageService.serialize(new Graph(), settings).settings.canvasSize, message)
                .toEqual({ x: width, y: height });
            },
            getMovieScaleFactor(width, height, resolution), app, new Graph(), settings, true
          );
          expect(canvasFacade.getDimensions()).toEqual({ width, height });
          expect(settings.canvasSize).toMatchObject({ x: width, y: height });
        });
      });
    });

    it('should create movies in the chosen resolution, regardless of the image scale factor', async () => {
      createTestGraph(container);
      settings.imageScaleFactor = 10;
      settings.movieResolution = FULL_HD;
      const movie = container.get<MovieFacade>('movie');
      movie.startStopMotionRecording();
      movie.captureStopMotionFrame(50);
      movie.stopStopMotionRecording();

      const captureStream = vi.mocked(HTMLCanvasElement.prototype.captureStream);
      captureStream.mockClear();
      await movie.createStopMotionMovie(true);

      const videoCanvas = captureStream.mock.contexts[0] as HTMLCanvasElement;
      expect([videoCanvas.width, videoCanvas.height]).toEqual([1920, 1036]);
      expect(settings.imageScaleFactor).toBe(10);
      expect(canvasFacade.getDimensions()).toEqual({ width: 825, height: 445 });
    });
  });

  describe('Persistence', () => {
    const load = (savedSettings: object) =>
      StorageService.deserialize({ graph: null, settings: savedSettings }, new Graph(), settings);

    it('should restore the saved resolution', () => {
      settings.movieResolution = QHD;
      const state = JSON.parse(JSON.stringify(StorageService.serialize(new Graph(), settings)));
      settings.movieResolution = FULL_HD;
      load(state.settings);
      expect(settings.movieResolution).toBe(QHD);
    });

    it('should use the default for missing or unknown resolutions', () => {
      [{}, { movieResolution: '8k' }, { movieResolution: null }, { movieResolution: 'toString' }].forEach((saved) => {
        settings.movieResolution = FULL_HD;
        expect(load(saved).success).toBe(true);
        expect(settings.movieResolution).toBe(DEFAULT_MOVIE_RESOLUTION);
      });
    });

    it('should support the resolution in GlobalSettings.fromJSON', () => {
      const json = { canvasSize: { x: 800, y: 600 }, backgroundColor: '#ffffff', imageScaleFactor: 10 };
      expect(GlobalSettings.fromJSON({ ...json, movieResolution: '1440p' }).movieResolution).toBe(QHD);
      expect(GlobalSettings.fromJSON({ ...json, movieResolution: '8k' }).movieResolution).toBe(DEFAULT_MOVIE_RESOLUTION);
      expect(GlobalSettings.fromJSON(json).movieResolution).toBe(DEFAULT_MOVIE_RESOLUTION);
    });
  });

  describe('Controls', () => {
    beforeEach(() => {
      addMovieControls();
      container.register('graphOperations', {});
      container.register('fileService', {});
      new UIController(container).attachEventListeners();
    });

    it('should offer all resolutions, with the default preselected', () => {
      const select = getSelect('movieResolution');
      expect(Array.from(select.options).map((option) => option.value)).toEqual(Object.values(MovieResolution));
      // Not `select.value`, as happy-dom selects the wrong option when parsing
      expect(select.querySelector('option[selected]')!.getAttribute('value')).toBe(DEFAULT_MOVIE_RESOLUTION);
    });

    it('should apply the chosen values', () => {
      getSelect('movieResolution').value = FULL_HD;
      change(getSelect('movieResolution'));
      getSelect('interpolationMode').value = 'cubic';
      change(getSelect('interpolationMode'));

      expect(settings.movieResolution).toBe(FULL_HD);
      expect(settings.interpolationMode).toBe(InterpolationMode.CUBIC);
    });

    it('should show loaded settings', () => {
      const uiFacade = container.get<UIFacade>('ui');
      settings.movieResolution = QHD;
      // Not offered, as it equals cubic, but may be contained in saved files
      settings.interpolationMode = InterpolationMode.CATMULL_ROM;
      uiFacade.updateSettingsUI(settings);
      expect(getSelect('movieResolution').value).toBe(QHD);
      expect(getSelect('interpolationMode').value).toBe('cubic');

      settings.interpolationMode = InterpolationMode.LINEAR;
      uiFacade.updateSettingsUI(settings);
      expect(getSelect('interpolationMode').value).toBe('linear');
    });

    it('should disable the interpolation mode when not interpolating', () => {
      const checkbox = document.getElementById('stopMotionInterpolate') as HTMLInputElement;
      expect(getSelect('interpolationMode').disabled).toBe(false);
      checkbox.checked = false;
      change(checkbox);
      expect(getSelect('interpolationMode').disabled).toBe(true);
      checkbox.checked = true;
      change(checkbox);
      expect(getSelect('interpolationMode').disabled).toBe(false);
    });
  });

  it('should give the same curves for cubic and Catmull-Rom, differing from linear', () => {
    const box = new Vector2d(800, 600);
    const [p0, p1, p2, p3] = [[100, 100], [200, 300], [350, 250], [780, 580]].map(([x, y]) => new Point(x, y));

    [[p0, p3], [null, p3], [p0, null], [null, null]].forEach(([previous, next]) => {
      [0, 0.2, 0.5, 0.9, 1].forEach((progress) => {
        const cubic = interpolateCubicWithPBC(previous, p1, p2, next, progress, box);
        const catmullRom = interpolateCatmullRomWithPBC(previous, p1, p2, next, progress, box);
        expect(catmullRom.x).toBeCloseTo(cubic.x, 8);
        expect(catmullRom.y).toBeCloseTo(cubic.y, 8);
      });
    });

    const linear = interpolateWithPBC(p1, p2, 0.5, box);
    expect(interpolateCubicWithPBC(p0, p1, p2, p3, 0.5, box).y).not.toBeCloseTo(linear.y, 0);
  });
});
