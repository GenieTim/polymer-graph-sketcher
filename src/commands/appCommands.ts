import { ActionManager, GraphMutationAction, PropertyUpdateAction } from "../actions";
import type { CommandRegistry } from "../core/CommandRegistry";
import type { Container } from "../core/Container";
import type { MovieFacade } from "../facades/MovieFacade";
import type { UIFacade } from "../facades/UIFacade";
import type { InteractionModeFactory } from "../interaction-modes/ModeFactory";
import type { Graph } from "../models";
import type { FileService, GraphOperationsService } from "../services";
import type { AutoSaveService } from "../services/AutoSaveService";
import { showToast } from "../ui/toast";
import { TOOLS } from "../ui/tools";
import type { UserInterface } from "../ui/UserInterface";
import type { GlobalSettings } from "../utils";
import { CITATION } from "../utils/citation";

const DOCUMENTATION_URL = "./documentation.html";

const openPage = (url: string): void => {
  window.open(url, "_blank", "noopener");
};

/**
 * Register the commands for files, generators, tools, movies and help. Most of them use the
 * `userInterface` of the container, which only has to exist once they are run.
 */
export function registerAppCommands(container: Container): void {
  const commands = container.get<CommandRegistry>("commands");
  const settings = container.get<GlobalSettings>("settings");
  const modeFactory = container.get<InteractionModeFactory>("modeFactory");
  const actionManager = container.get<ActionManager>("actionManager");
  const graphOperations = container.get<GraphOperationsService>("graphOperations");
  const fileService = container.get<FileService>("fileService");
  const movie = container.get<MovieFacade>("movie");
  const getInterface = () => container.get<UserInterface>("userInterface");

  /** Run as many steps of a simulation as chosen in the given input, as a single action */
  const simulate = (name: string, inputId: string): void => {
    const steps = container.get<UIFacade>("ui").getInputValueAsNumber(inputId) || 1;
    const step = container.get<Record<string, () => void>>("simulations")[name];
    actionManager.addAction(
      new GraphMutationAction(() => {
        for (let i = 0; i < steps; i++) step();
      })
    );
  };

  commands.register(
    // File
    {
      id: "file.new",
      label: "New",
      menu: "File",
      group: "file",
      run: () => {
        if (container.get<Graph>("graph").getNrOfNodes() > 0) {
          graphOperations.clearGraph();
        }
        getInterface().startScreen.show();
      },
    },
    {
      id: "file.open",
      label: "Open…",
      menu: "File",
      group: "file",
      shortcuts: ["Mod+O"],
      run: () => document.getElementById("import")?.click(),
    },
    {
      id: "file.save",
      label: "Save",
      menu: "File",
      group: "file",
      shortcuts: ["Mod+S"],
      run: () => fileService.exportGraph(),
    },
    {
      id: "file.exportImage",
      label: "Export image…",
      menu: "File",
      group: "export",
      shortcuts: ["Mod+E"],
      run: () => getInterface().exportDialog.open(),
    },
    {
      id: "file.copyPng",
      label: "Copy as PNG",
      menu: "File",
      group: "export",
      run: () => void getInterface().exportDialog.copyAs("png"),
    },
    {
      id: "file.copySvg",
      label: "Copy as SVG",
      menu: "File",
      group: "export",
      run: () => void getInterface().exportDialog.copyAs("svg"),
    },
    {
      id: "file.clearSavedState",
      label: "Clear saved state",
      menu: "File",
      group: "storage",
      run: () => {
        if (confirm("Remove the drawing that is saved in this browser? This cannot be undone.")) {
          container.get<AutoSaveService>("autoSave").clear();
          showToast("Saved state cleared. Your drawing is saved again once you change it.");
        }
      },
    },

    // Tools of the tool bar
    ...TOOLS.map(({ mode, label, shortcuts }) => ({
      id: `tool.${mode}`,
      label,
      menu: "Edit" as const,
      group: "tools",
      shortcuts,
      run: () => {
        modeFactory.setCurrentMode(mode);
      },
      isChecked: () => modeFactory.isCurrent(mode),
    })),

    // Generate
    {
      id: "generate.examples",
      label: "Examples…",
      menu: "Generate",
      group: "examples",
      run: () => getInterface().infoDialogs.openExamples(),
    },
    {
      id: "generate.sideChains",
      label: "Add side chains…",
      menu: "Generate",
      group: "generators",
      run: () => getInterface().sidePanel.openSection("generate", "sideChainLength"),
    },
    {
      id: "generate.randomWalk",
      label: "Random walk settings…",
      menu: "Generate",
      group: "generators",
      run: () => getInterface().sidePanel.openSection("generate", "randomWalkStepSize"),
    },

    // Tools
    {
      id: "tools.forceBalance",
      label: "Force balance step",
      menu: "Tools",
      group: "simulation",
      run: () => simulate("doForceBalanceStep", "nForceBalanceSteps"),
    },
    {
      id: "tools.positionEquilibration",
      label: "Position equilibration step",
      menu: "Tools",
      group: "simulation",
      run: () => simulate("doPositionEquilibrationStep", "nPositionEquilibrationSteps"),
    },
    {
      id: "tools.disablePBC",
      label: "Disable periodic boundaries",
      menu: "Tools",
      group: "simulation",
      run: () =>
        actionManager.addAction(
          new PropertyUpdateAction([settings], { disablePBC: !settings.disablePBC })
        ),
      isChecked: () => settings.disablePBC,
    },
    {
      id: "tools.removeDuplicateEdges",
      label: "Remove duplicate edges",
      menu: "Tools",
      group: "topology",
      run: () => graphOperations.removeDuplicateEdges(),
    },
    {
      id: "tools.removeSelfEdges",
      label: "Remove self-edges",
      menu: "Tools",
      group: "topology",
      run: () => graphOperations.removeSelfEdges(),
    },
    {
      id: "tools.removeBifunctionalNodes",
      label: "Remove bifunctional nodes",
      menu: "Tools",
      group: "topology",
      run: () => graphOperations.removeBifunctionalNodes(),
    },
    {
      id: "tools.mergeEdges",
      label: "Merge edges by colour…",
      menu: "Tools",
      group: "colour",
      run: () => getInterface().sidePanel.openSection("tools", "mergeConnectionColor"),
    },
    {
      id: "tools.selectByStroke",
      label: "Select by stroke colour…",
      menu: "Tools",
      group: "colour",
      run: () => getInterface().sidePanel.openSection("tools", "selectVerticesStroke"),
    },

    // Movie
    {
      id: "movie.panel",
      label: "Record movie",
      menu: "Tools",
      group: "movie",
      run: () => {
        const { moviePanel } = getInterface();
        moviePanel.setOpen(!moviePanel.isOpen);
      },
      isChecked: () => container.has("userInterface") && getInterface().moviePanel.isOpen,
    },
    {
      id: "movie.capture",
      label: "Capture frame",
      menu: "Tools",
      group: "movie",
      shortcuts: ["F"],
      run: () => getInterface().moviePanel.capture(),
      isEnabled: () => movie.isStopMotionRecording(),
    },

    // View
    {
      id: "view.sidePanel",
      label: "Side panel",
      menu: "View",
      group: "panels",
      run: () => {
        const { sidePanel } = getInterface();
        sidePanel.setOpen(!sidePanel.isOpen);
      },
      isChecked: () => container.has("userInterface") && getInterface().sidePanel.isOpen,
    },

    // Help
    {
      id: "help.documentation",
      label: "Documentation",
      menu: "Help",
      group: "help",
      run: () => openPage(DOCUMENTATION_URL),
    },
    {
      id: "help.shortcuts",
      label: "Keyboard shortcuts",
      menu: "Help",
      group: "help",
      shortcuts: ["?"],
      run: () => getInterface().infoDialogs.openShortcuts(),
    },
    {
      id: "help.cite",
      label: "Cite…",
      menu: "Help",
      group: "about",
      run: () => getInterface().infoDialogs.openCitation(),
    },
    {
      id: "help.github",
      label: "GitHub",
      menu: "Help",
      group: "about",
      run: () => openPage(CITATION.url),
    }
  );
  modeFactory.changes.subscribe(() => commands.changes.notify());
}
