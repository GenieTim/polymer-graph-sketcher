type Attributes = Record<string, string | boolean>;

/**
 * Create an element. Attributes that are true are set without a value, those that are false left out.
 */
export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => {
    if (value !== false) {
      element.setAttribute(name, value === true ? "" : value);
    }
  });
  element.append(...children);
  return element;
}

/**
 * Get an element that the page must contain
 */
export function getRequiredElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`The page has no element '${id}'`);
  }
  return element as T;
}
