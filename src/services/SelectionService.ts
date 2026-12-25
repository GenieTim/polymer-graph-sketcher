export interface Selectable {}

export class SelectionService {
  private selectedItems: Selectable[] = [];

  toggleItems(items: Selectable[]): void {
    items.forEach((item) => {
      if (this.hasItem(item)) {
        this.removeItem(item);
      } else {
        this.addItem(item);
      }
    });
  }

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

  setSelectedItems(items: Selectable[]): void {
    this.selectedItems = [...items];
  }

  removeItem(item: Selectable): void {
    this.selectedItems = this.selectedItems.filter((i) => i !== item);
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
