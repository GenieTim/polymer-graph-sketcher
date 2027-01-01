import { Action } from "./Action";

/**
 * Action that sets properties of items, such as nodes, edges, arrows or the settings.
 */
export class PropertyUpdateAction<T extends object> implements Action {
  /** The values to restore when undoing, for each item */
  private previousValues: Partial<T>[] = [];

  /**
   * Creates a new PropertyUpdateAction.
   *
   * @param items - The items to update
   * @param changes - The properties to change, with the value all items get
   */
  constructor(
    private items: T[],
    private changes: Partial<T>
  ) {}

  private get properties(): (keyof T)[] {
    return Object.keys(this.changes) as (keyof T)[];
  }

  hasEffect(): boolean {
    return this.items.some((item) =>
      this.properties.some((property) => item[property] !== this.changes[property])
    );
  }

  do() {
    this.previousValues = this.items.map((item) => {
      const values: Partial<T> = {};
      this.properties.forEach((property) => {
        values[property] = item[property];
      });
      return values;
    });
    this.items.forEach((item) => Object.assign(item, this.changes));
  }

  undo() {
    this.items.forEach((item, index) => Object.assign(item, this.previousValues[index]));
  }
}
