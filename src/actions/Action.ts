/**
 * The interface for actions that can be performed, and undone
 */
export interface Action {
  do(): void;
  undo(): void;
  /**
   * Optional: whether doing the action now would change anything.
   * Actions without effect are not added to the history.
   */
  hasEffect?(): boolean;
}
