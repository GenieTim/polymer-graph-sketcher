/**
 * What lies above the page and can be closed with Escape: menus, dialogs, the start screen
 */

interface BootstrapComponent {
  show(): void;
  hide(): void;
}

interface BootstrapClass {
  getOrCreateInstance(element: Element): BootstrapComponent;
}

declare global {
  interface Window {
    /** Loaded by index.html; missing in tests */
    bootstrap?: { Dropdown: BootstrapClass; Modal: BootstrapClass };
  }
}

const OPEN_MENU_TOGGLE = '[data-bs-toggle="dropdown"].show';

const dismissers: (() => boolean)[] = [];

/**
 * Let Escape also close something else
 * @param dismiss - Closes it; returns whether it was open
 */
export function addDismissible(dismiss: () => boolean): void {
  dismissers.push(dismiss);
}

/** Get the button of the open menu, if any */
export function getOpenMenuToggle(): HTMLElement | null {
  return document.querySelector<HTMLElement>(OPEN_MENU_TOGGLE);
}

export function showMenu(toggle: HTMLElement): void {
  window.bootstrap?.Dropdown.getOrCreateInstance(toggle).show();
}

export function hideMenu(toggle: HTMLElement): void {
  window.bootstrap?.Dropdown.getOrCreateInstance(toggle).hide();
}

function isDialogOpen(): boolean {
  // While closing, only the latter still tells that the key press was meant for the dialog
  return (
    document.querySelector(".modal.show") !== null ||
    document.body.classList.contains("modal-open")
  );
}

/**
 * Whether key presses are meant for a menu or a dialog, rather than for the drawing
 */
export function isLayerCapturingKeys(): boolean {
  return isDialogOpen() || getOpenMenuToggle() !== null;
}

/**
 * Close what is on top
 * @returns whether there was something to close
 */
export function dismissTopLayer(): boolean {
  const dialog = document.querySelector(".modal.show");
  if (dialog) {
    closeDialog(dialog);
    return true;
  }
  const menuToggle = getOpenMenuToggle();
  if (menuToggle) {
    hideMenu(menuToggle);
    return true;
  }
  return dismissers.some((dismiss) => dismiss());
}

/**
 * Open a dialog, closing another one that is open. The focus returns when it is closed.
 */
export function openDialog(dialog: HTMLElement): void {
  document.querySelectorAll(".modal.show").forEach(closeDialog);
  const previousFocus = document.activeElement;
  dialog.addEventListener(
    "hidden.bs.modal",
    () => {
      // Browsers only remove the focus from hidden elements after a while
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    },
    { once: true }
  );
  window.bootstrap?.Modal.getOrCreateInstance(dialog).show();
}

export function closeDialog(dialog: Element): void {
  window.bootstrap?.Modal.getOrCreateInstance(dialog).hide();
}
