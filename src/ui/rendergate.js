// Decides when the side panel may redraw itself after a sync update, so a redraw never eats a click that is in progress
// or wipes what someone has typed or ticked and not saved yet. A waiting update is drawn as soon as it is safe.
export function createRenderGate({ typing }) {
  let pressing = false; // a mouse button is down inside the panel
  let edited = false; // a form in the panel has unsaved changes
  let pending = false; // an update arrived and has not been drawn
  const blocked = () => typing() || pressing || edited;
  return {
    press() { pressing = true; },
    release() { pressing = false; },
    edit() { edited = true; },
    /** The panel was redrawn from the data (saved, cancelled, closed): nothing is unsaved or waiting any more. */
    clear() { edited = false; pending = false; },
    /** A sync update arrived. True: draw now. False: wait (it is remembered). */
    update() {
      if (blocked()) { pending = true; return false; }
      return true;
    },
    /** After a click or when focus moves: true once, when a waiting update can be drawn now. */
    flush() {
      if (!pending || blocked()) return false;
      pending = false;
      return true;
    },
  };
}
