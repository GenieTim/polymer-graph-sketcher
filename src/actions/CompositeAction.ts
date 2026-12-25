import { Action } from "./Action";

/**
 * Action that combines multiple actions, such that they are done and undone as one.
 */
export class CompositeAction implements Action {
  /**
   * Creates a new CompositeAction.
   *
   * @param actions - The actions to combine, in the order in which to perform them
   */
  constructor(private actions: Action[]) {}

  do() {
    this.actions.forEach((action) => action.do());
  }

  undo() {
    this.actions
      .slice()
      .reverse()
      .forEach((action) => action.undo());
  }
}
