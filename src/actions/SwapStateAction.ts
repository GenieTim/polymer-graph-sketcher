import { Action } from "./Action";

/**
 * Action that replaces a whole state, e.g. the drawing when importing a file.
 *
 * Doing and undoing it both swap the current state with the other one. Thereby, also
 * changes that are not part of the history, such as colour settings, are kept and
 * come back together with the state they belong to.
 */
export class SwapStateAction<T> implements Action {
  /**
   * Creates a new SwapStateAction.
   *
   * @param otherState - The state to switch to
   * @param capture - Returns the current state
   * @param restore - Makes a state the current one
   */
  constructor(
    private otherState: T,
    private capture: () => T,
    private restore: (state: T) => void
  ) {}

  do(): void {
    const current = this.capture();
    try {
      this.restore(this.otherState);
    } catch (error) {
      // Do not stay halfway between the two states
      this.restore(current);
      throw error;
    }
    this.otherState = current;
  }

  undo(): void {
    this.do();
  }
}
