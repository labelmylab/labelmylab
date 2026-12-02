// Minimal tween runner. Everything animated in the scene goes through one instance so that reduced motion
// (doors snap, glides cut) is a single switch.

export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2); // easeInOutCubic

export function createTweens({ reduced = () => false } = {}) {
  let live = [];

  function add({ duration, from, to, onUpdate, ease: curve = ease }) {
    if (reduced() || !(duration > 0)) {
      onUpdate(to);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      live.push({ duration, from, to, onUpdate, curve, t: 0, resolve });
    });
  }

  function update(dtMs) {
    const running = live;
    live = [];
    for (const tw of running) {
      tw.t = Math.min(tw.duration, tw.t + dtMs);
      const done = tw.t >= tw.duration;
      tw.onUpdate(done ? tw.to : tw.from + (tw.to - tw.from) * tw.curve(tw.t / tw.duration));
      if (done) tw.resolve();
      else live.push(tw);
    }
    // tweens added from inside an onUpdate/resolve callback were pushed to the new `live` already
  }

  return { add, update, active: () => live.length > 0 };
}
