// The border around a new element, in the dock and on the workspace. It stays, also after a reload, until the
// element is used in a craft or looked at in the dock. Then it shimmers and fades on every copy at once.
const FADE = 3000; // ms. The same as --fade in game.css

export function createFresh({ state, save }) {
  const fading = new Map(); // id to the moment it started

  // Marks a tile. The dock draws its tiles again all the time, so a fade goes on from where it was.
  function decorate(el, id) {
    const start = fading.get(id);
    el.classList.toggle("is-fading", start !== undefined);
    el.classList.toggle("is-fresh", start !== undefined || state.fresh.includes(id));
    if (start !== undefined) el.style.setProperty("--faded", `${start - performance.now()}ms`);
  }

  function decorateAll(id) {
    for (const el of document.querySelectorAll(`.tile[data-item="${CSS.escape(id)}"]`)) {
      decorate(el, id);
    }
  }

  return {
    decorate,
    add(id) {
      if (!state.fresh.includes(id)) state.fresh.push(id);
    },
    see(id) {
      if (!state.fresh.includes(id)) return;
      state.fresh = state.fresh.filter((other) => other !== id);
      fading.set(id, performance.now());
      decorateAll(id);
      setTimeout(() => {
        fading.delete(id);
        decorateAll(id);
      }, FADE);
      save();
    },
  };
}
