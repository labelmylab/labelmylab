// Node resolve hook: lets tests `import 'three'` and get the same vendored build the browser uses (no npm dependency).
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') {
    return { url: new URL('../../vendor/three.module.min.js', import.meta.url).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
