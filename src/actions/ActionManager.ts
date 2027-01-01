import { Action } from "./Action";
import { Observable } from "../core/Observable";

/**
 * The ActionManager class manages a stack of actions and provides methods to add, undo, and redo actions.
 * It maintains two stacks: one for completed actions that can be undone, and another for undone actions
 * that can be redone.
 */
export class ActionManager {
  /** Stack of actions that have been performed and can be undone */
  private doneStack: Action[] = [];

  /** Stack of actions that have been undone and can be redone */
  private undoneStack: Action[] = [];

  /** Notifies after any action is performed, undone or redone, and when the history is cleared */
  readonly changes = new Observable<void>();

  /** Callback function that is called after any action is performed, undone, or redone */
  private afterActionCallback: () => void;

  /**
   * Creates a new ActionManager instance.
   *
   * @param afterActionCallback - A callback function that will be invoked after any action
   *                             is performed, undone, or redone. Typically used to update the UI
   *                             or application state after an action completes.
   */
  constructor(afterActionCallback: () => void) {
    this.afterActionCallback = afterActionCallback;
  }

  /** Whether there is an action to undo */
  get canUndo(): boolean {
    return this.doneStack.length > 0;
  }

  /** Whether there is an action to redo */
  get canRedo(): boolean {
    return this.undoneStack.length > 0;
  }

  /** The action that would be undone next */
  get lastAction(): Action | null {
    return this.doneStack[this.doneStack.length - 1] ?? null;
  }

  private notifyChange(): void {
    this.afterActionCallback();
    this.changes.notify();
  }

  /**
   * Adds a new action to the manager and immediately executes it.
   * This method also clears the undo stack, as adding a new action
   * creates a new branch in the action history.
   * Actions without effect are ignored.
   *
   * @param action - The action to add and execute
   */
  addAction(action: Action): void {
    if (action.hasEffect?.() === false) {
      return;
    }
    action.do();
    this.doneStack.push(action);
    this.undoneStack = [];
    this.notifyChange();
  }

  /**
   * Take back the last action and do another one instead, such that they are one step in
   * the history. Used when it turns out that several inputs belong together.
   *
   * @param createAction - Creates the action to do, after the last one was taken back
   */
  replaceLastAction(createAction: () => Action): void {
    this.doneStack.pop()?.undo();
    const action = createAction();
    if (action.hasEffect?.() === false) {
      this.undoneStack = [];
      this.notifyChange();
    } else {
      this.addAction(action);
    }
  }

  /**
   * Undoes the most recent action in the done stack.
   * The undone action is moved to the undone stack so it can be redone if needed.
   * If the done stack is empty, this method does nothing.
   */
  undo(): void {
    if (this.doneStack.length) {
      const action: Action = this.doneStack.pop() as Action;
      action.undo();
      this.undoneStack.push(action);
      this.notifyChange();
    }
  }

  /**
   * Redoes the most recently undone action.
   * The redone action is moved back to the done stack.
   * If the undone stack is empty, this method does nothing.
   */
  redo(): void {
    if (this.undoneStack.length) {
      const action: Action = this.undoneStack.pop() as Action;
      action.do();
      this.doneStack.push(action);
      this.notifyChange();
    }
  }

  /**
   * Forgets all actions. To be used when the graph they refer to is replaced.
   */
  clear(): void {
    this.doneStack = [];
    this.undoneStack = [];
    this.changes.notify();
  }
}
