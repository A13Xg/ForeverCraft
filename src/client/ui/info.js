// The info window, and the hidden way into the admin menu: five quick clicks on the logo, then a code.
// The code only hides the menu. What protects the data is that the server saves reviews only when it
// runs with `npm run admin`.
import { platform } from "../platform.js";

const KEY = "fc.admin";
const CODE = "debug";
const CLICKS = 5;
const MAX_GAP = 500; // ms between two clicks that still count as rapid

export function mountInfo({ admin, announce }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("info-dialog");
  const note = $("info-admin");
  const lockButton = $("info-lock");
  const codeDialog = $("code-dialog");
  const codeForm = $("code-form");
  const codeInput = $("code-input");
  const codeError = $("code-error");
  let clicks = 0;
  let lastClick = -Infinity;
  let isUnlocked = platform.load(KEY) === true;

  function render() {
    admin.show(isUnlocked);
    document.body.classList.toggle("is-admin", isUnlocked);
    $("admin-bar").hidden = !isUnlocked;
    window.dispatchEvent(new Event("resize")); // the frame takes room from the game
    lockButton.hidden = note.hidden = !isUnlocked;
    note.textContent = admin.isAvailable
      ? "Admin features are on. Press Review at the top right."
      : "Admin features are on, but this server cannot save reviews. Start it with npm run admin.";
  }

  function setUnlocked(next) {
    isUnlocked = next;
    platform.save(KEY, next);
    render();
    announce(next ? note.textContent : "Admin features are off.");
  }

  $("info-button").addEventListener("click", () => {
    clicks = 0;
    dialog.showModal();
  });

  $("info-logo").addEventListener("click", (e) => {
    clicks = e.timeStamp - lastClick <= MAX_GAP ? clicks + 1 : 1;
    lastClick = e.timeStamp;
    if (clicks < CLICKS || isUnlocked) return;
    clicks = 0;
    codeForm.reset();
    codeError.textContent = "";
    codeDialog.showModal();
  });

  codeForm.addEventListener("submit", (e) => {
    if (e.submitter?.value === "cancel") return;
    e.preventDefault();
    if (codeInput.value.trim().toLowerCase() !== CODE) {
      codeError.textContent = "That code is not right.";
      codeInput.select();
      return;
    }
    codeDialog.close();
    setUnlocked(true);
  });

  for (const button of [lockButton, $("admin-exit")]) {
    button.addEventListener("click", () => setUnlocked(false));
  }
  render();
}
