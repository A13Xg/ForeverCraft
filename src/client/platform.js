// The only module that touches browser storage. Desktop adapter is parked.

export const platform = {
  isDesktop() {
    return false;
  },

  // Returns true when the write succeeded.
  save(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch (err) {
      console.warn("save failed", err);
      return false;
    }
  },

  // Returns the parsed value, or null when missing or unreadable.
  load(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? null : JSON.parse(raw);
    } catch (err) {
      console.warn("load failed; starting a new game", err);
      return null;
    }
  },
};
