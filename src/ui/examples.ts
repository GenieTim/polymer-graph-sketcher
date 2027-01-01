import type { Container } from "../core/Container";
import { EXAMPLES, renderExampleThumbnail, type Example } from "../examples";
import type { InteractionModeFactory } from "../interaction-modes/ModeFactory";
import type { FileService } from "../services";
import type { GlobalSettings } from "../utils";
import { createElement } from "./dom";
import { showToast } from "./toast";

/**
 * Create buttons with a preview of each example
 */
export function createExampleCards(onPick: (example: Example) => void): HTMLElement {
  const cards = EXAMPLES.map((example) => {
    const thumbnail = createElement("span", { class: "example-thumbnail", "aria-hidden": "true" });
    thumbnail.innerHTML = renderExampleThumbnail(example);
    const card = createElement(
      "button",
      { type: "button", class: "example-card", title: example.description },
      thumbnail,
      createElement("span", { class: "example-title" }, example.title)
    );
    card.dataset.example = example.id;
    card.addEventListener("click", () => onPick(example));
    return card;
  });
  return createElement("div", { class: "example-cards" }, ...cards);
}

/**
 * Replace the drawing by an example, after asking if there is something to replace
 * @returns whether it was loaded
 */
export function loadExample(container: Container, example: Example): boolean {
  const { canvasSize } = container.get<GlobalSettings>("settings");
  try {
    const data = example.build({ x: canvasSize.x, y: canvasSize.y });
    if (!container.get<FileService>("fileService").loadState(data, { confirm: true })) {
      return false;
    }
  } catch (error) {
    console.error("Could not load the example:", error);
    showToast("The example could not be loaded.", "error");
    return false;
  }
  // To play with the example, rather than adding to it by accident
  container.get<InteractionModeFactory>("modeFactory").setCurrentMode("select");

  const area = document.getElementById("canvas-viewport");
  if (
    area &&
    (area.scrollWidth > area.clientWidth || area.scrollHeight > area.clientHeight) &&
    container.has("viewport")
  ) {
    container.get<{ zoomToFit(): void }>("viewport").zoomToFit();
  }
  return true;
}
