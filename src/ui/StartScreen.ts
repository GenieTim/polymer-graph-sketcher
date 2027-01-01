import type { Container } from "../core/Container";
import type { ActionManager } from "../actions";
import type { InteractionModeFactory } from "../interaction-modes/ModeFactory";
import type { Graph } from "../models";
import { createElement, getRequiredElement } from "./dom";
import { createExampleCards, loadExample } from "./examples";
import { addDismissible } from "./layers";

/**
 * What an empty drawing offers to start with. It goes away as soon as anything is drawn or a
 * tool is chosen, and does not cover the whole canvas.
 */
export class StartScreen {
  private element = getRequiredElement("start-screen");

  constructor(private container: Container) {}

  attachEventListeners(): void {
    getRequiredElement("startBlankButton").addEventListener("click", () => this.hide());
    addDismissible(() => this.hide());

    this.container.get<ActionManager>("actionManager").changes.subscribe(() => {
      if (!this.isDrawingEmpty()) this.hide();
    });
    this.container
      .get<InteractionModeFactory>("modeFactory")
      .changes.subscribe(() => this.hide());

    if (this.isDrawingEmpty()) this.show();
  }

  show(): void {
    const examples = getRequiredElement("start-examples");
    if (!examples.hasChildNodes()) {
      examples.append(createExampleCards((example) => loadExample(this.container, example)));
    }
    this.element.hidden = false;
  }

  /** @returns whether it was shown */
  hide(): boolean {
    const wasShown = !this.element.hidden;
    this.element.hidden = true;
    return wasShown;
  }

  private isDrawingEmpty(): boolean {
    return this.container.get<Graph>("graph").getNrOfNodes() === 0;
  }
}

/**
 * Fill the dialog with the examples, for when there is a drawing already
 */
export function fillExamplesDialog(container: Container, close: () => void): void {
  const body = getRequiredElement("examplesDialogBody");
  if (body.querySelector(".example-cards")) {
    return; // only needed once
  }
  body.append(
    createElement("p", { class: "text-secondary" }, "An example replaces your drawing. You can go back with Undo."),
    createExampleCards((example) => {
      if (loadExample(container, example)) close();
    })
  );
}
