/** Has `one` in view in the panel it is in, which scrolls by itself, and leaves the page where it is. */
export function reveal(panel: Element, one: Element): void {
  const [box, it] = [panel.getBoundingClientRect(), one.getBoundingClientRect()];
  if (it.top < box.top) panel.scrollTop += it.top - box.top;
  else if (it.bottom > box.bottom) {
    panel.scrollTop += Math.min(it.bottom - box.bottom, it.top - box.top);
  }
}
