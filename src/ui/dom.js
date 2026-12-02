// Tiny DOM helper: el('button', { class: 'btn', onclick }, 'Label') -> <button class="btn">Label</button>
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

/** The app logo beside a heading: the start card and the lab setup. */
export const brand = (title = 'LabelMyLab') => el('div', { class: 'brand' }, el('img', { src: 'icons/logo.svg', alt: '', width: 48, height: 48 }), el('h1', {}, title));
