// The sound button at the top, and the volume in the info window.
export function mountSoundControl({ sounds, announce }) {
  const button = document.getElementById("sound-button");
  const slider = document.getElementById("info-volume");

  function render() {
    const isOn = sounds.isOn();
    button.setAttribute("aria-pressed", String(isOn));
    button.title = isOn ? "Sound is on" : "Sound is off";
    button.classList.toggle("is-off", !isOn);
    slider.value = isOn ? Math.round(sounds.getVolume() * 100) : 0;
  }

  button.addEventListener("click", () => {
    sounds.toggle();
    render();
    sounds.play("arrive");
    announce(button.title);
  });
  slider.addEventListener("input", () => {
    sounds.setVolume(slider.valueAsNumber / 100);
    render();
  });
  slider.addEventListener("change", () => sounds.play("place")); // to hear how loud it is
  // A soft click for every other button and folded list.
  document.addEventListener("click", (e) => {
    const pressed = e.target.closest(".button, summary, #progress-toggle");
    if (pressed && pressed !== button) sounds.play("tap");
  });
  render();
}
