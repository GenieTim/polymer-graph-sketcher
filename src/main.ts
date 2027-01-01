/**
 * Main entry point for the Polymer Graph Sketcher application
 * This file bootstraps the application using dependency injection and the new architecture
 */

// Core imports
import { Container } from "./core/Container";
import { Application } from "./core/Application";
import { CommandRegistry } from "./core/CommandRegistry";

// Facade imports
import { CanvasFacade } from "./facades/CanvasFacade";
import { UIFacade } from "./facades/UIFacade";
import { MovieFacade } from "./facades/MovieFacade";

// Service imports
import { GraphOperationsService, FileService } from "./services";

// Controller imports
import { CanvasController } from "./controllers/CanvasController";
import { UIController } from "./controllers/UIController";
import { PropertiesController } from "./controllers/PropertiesController";
import { KeyboardController } from "./controllers/KeyboardController";

// Interaction mode imports
import { InteractionModeFactory } from "./interaction-modes/ModeFactory";

// Existing imports
import { ActionManager } from "./actions";
import { graph } from "./models";
import { GlobalSettings } from "./utils/GlobalSettings";
import { selection } from "./services/SelectionService";
import { doRandomWalk, doForceBalanceStep, doPositionEquilibrationStep } from "./services/SimulationService";
import { StorageService } from "./services/StorageService";
import { AutoSaveService } from "./services/AutoSaveService";
import { ExportService } from "./services/ExportService";
import { registerAppCommands } from "./commands/appCommands";
import { registerEditorCommands } from "./commands/editorCommands";
import { UserInterface } from "./ui/UserInterface";
import "./style.css";
/**
 * Bootstrap function - initializes and wires up the entire application
 */
function bootstrap(): void {
  // Get DOM elements
  const canvas = document.getElementById("canvas") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;

  if (!canvas || !ctx) {
    console.error("Failed to initialize canvas");
    return;
  }

  // Get singleton instances
  const settings = GlobalSettings.instance;
  const container = Container.getInstance();

  // Create node counter (shared state)
  const nodeCounter = { value: 0 };

  // Create and register services and facades
  const canvasFacade = new CanvasFacade(canvas, ctx, settings);
  const uiFacade = new UIFacade();
  const movieFacade = new MovieFacade(canvas, container);
  const graphOperations = new GraphOperationsService(container);
  const fileService = new FileService(container);

  container.register("canvas", canvasFacade);
  container.register("ui", uiFacade);
  container.register("movie", movieFacade);
  container.register("graphOperations", graphOperations);
  container.register("fileService", fileService);
  container.register("exportService", new ExportService(container));
  container.register("settings", settings);
  container.register("graph", graph);
  container.register("selection", selection);
  container.register("nodeCounter", nodeCounter);

  // Register simulation functions
  container.register("simulations", {
    doForceBalanceStep,
    doPositionEquilibrationStep
  });

  // Create Application instance
  const app = new Application(container);
  container.register("app", app);

  // Create ActionManager with render callback
  const actionManager = new ActionManager(() => app.render());
  container.register("actionManager", actionManager);

  // Create the commands for menus, buttons and shortcuts
  const commands = new CommandRegistry();
  // All changes of the history and the selection are actions
  actionManager.changes.subscribe(() => commands.changes.notify());
  container.register("commands", commands);

  // Create InteractionModeFactory
  const modeFactory = new InteractionModeFactory(
    nodeCounter,
    graph,
    selection,
    doRandomWalk,
    container
  );
  container.register("modeFactory", modeFactory);

  registerEditorCommands(container);
  registerAppCommands(container);

  // Create controllers
  const canvasController = new CanvasController(container);
  const uiController = new UIController(container);
  const keyboardController = new KeyboardController(container);

  // Initialize application
  app.initialize();

  // Attach event listeners
  canvasController.attachEventListeners();
  uiController.attachEventListeners();
  keyboardController.attachEventListeners();

  // Load saved state from localStorage
  const loadResult = StorageService.loadState(graph, settings);
  
  if (loadResult.success) {
    fileService.adoptDocument(loadResult.animations);
    console.log("Loaded previous state from localStorage");
  } else {
    // Set up initial UI state for new session
    uiFacade.updateCanvasSizeUI(settings.canvasSize.x, settings.canvasSize.y);

    // Initial clear and render
    graph.clear();
    selection.clearSelection();
  }
  
  app.render();

  const autoSave = new AutoSaveService(container);
  container.register("autoSave", autoSave);

  // Attached last, as they start with showing the loaded state
  const userInterface = new UserInterface(container);
  container.register("userInterface", userInterface);
  userInterface.attachEventListeners();
  new PropertiesController(container).attachEventListeners();

  // Not before, as the above also notifies about changes
  autoSave.start(loadResult.success);
  // The settings for movies are not part of the history
  document
    .getElementById("movie-panel")
    ?.addEventListener("change", () => autoSave.schedule());

  console.log("Application initialized successfully");
}

// Initialize when DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
