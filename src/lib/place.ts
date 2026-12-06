// Numbers a stylesheet places an element by (custom properties such as `--top`), set through the CSSOM: the page's
// policy (`style-src 'self'`, tools/csp.mjs) refuses a `style` attribute in the markup, but not `style.setProperty`.

/** Svelte action: set each value as the custom property `--<name>` of the element, and again on every change. */
export function place(node: HTMLElement, values: Record<string, number>): { update(values: Record<string, number>): void } {
  const apply = (next: Record<string, number>) => {
    for (const [name, value] of Object.entries(next)) node.style.setProperty(`--${name}`, String(value));
  };
  apply(values);
  return { update: apply };
}
