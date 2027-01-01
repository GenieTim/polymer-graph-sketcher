import type { Arrow, Edge, Graph, Node } from "../models";

export interface Selectable {}

/** The items that a command for the selection applies to */
export interface EffectiveSelection {
  nodes: Node[];
  edges: Edge[];
  arrows: Arrow[];
}

export class SelectionService {
  private selectedItems: Selectable[] = [];

  addItem(item: Selectable): void {
    if (!this.hasItem(item)) {
      this.selectedItems.push(item);
    }
  }

  setItem(item: Selectable): void {
    this.selectedItems = [item];
  }

  hasItem(item: Selectable): boolean {
    return this.selectedItems.includes(item);
  }

  hasItems(items: Selectable[]): boolean {
    return items.every((i) => this.hasItem(i));
  }

  /**
   * Whether the given (distinct) items are selected, and no others
   */
  hasExactly(items: Selectable[]): boolean {
    return items.length === this.selectedItems.length && this.hasItems(items);
  }

  setSelectedItems(items: Selectable[]): void {
    this.selectedItems = [...items];
  }

  removeItems(items: Selectable[]): void {
    const removed = new Set(items);
    this.selectedItems = this.selectedItems.filter((item) => !removed.has(item));
  }

  removeLastItem(): void {
    if (this.selectedItems.length > 0) {
      this.selectedItems.pop();
    }
  }

  /**
   * Get a copy of the selected items (which is thus not affected by later changes)
   */
  getSelectedItems(): Selectable[] {
    return [...this.selectedItems];
  }

  getItemsOfClass<T extends Selectable>(cls: new (...args: any[]) => T): T[] {
    return this.selectedItems.filter((item) => item instanceof cls) as T[];
  }

  /**
   * Get the selected items, without those that are not in the graph (anymore)
   */
  getItemsIn(graph: Graph): Selectable[] {
    return this.selectedItems.filter((item) => graph.hasItem(item));
  }

  /**
   * Get the items of a graph that are selected, either directly or, for edges and arrows,
   * because both of their ends are. Items that are not in the graph (anymore) are left out.
   */
  getEffectiveItems(graph: Graph): EffectiveSelection {
    const selected = new Set(this.selectedItems);
    const nodes = graph.getAllNodes().filter((node) => selected.has(node));
    const ids = new Set(nodes.map(({ id }) => id));
    const isSelected = (item: Edge | Arrow) =>
      selected.has(item) || (ids.has(item.fromId) && ids.has(item.toId));
    return {
      nodes,
      edges: graph.getAllEdges().filter(isSelected),
      arrows: graph.getAllArrows().filter(isSelected),
    };
  }

  clearSelection(): void {
    this.selectedItems = [];
  }

  public get empty(): boolean {
    return this.selectedItems.length === 0;
  }

  public get length(): number {
    return this.selectedItems.length;
  }
}

export const selection = new SelectionService();
