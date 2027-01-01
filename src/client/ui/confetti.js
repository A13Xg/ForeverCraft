// Confetti for a first discovery. Decoration only, and skipped under reduced motion.
import { animate } from "./tile.js";

const COLORS = 5; // .confetti-0 to .confetti-4 in game.css

const between = (low, high) => low + Math.random() * (high - low);

// Throws `count` pieces up and out from a point in `layer`. They fall and fade.
export function throwConfetti(layer, { x, y }, count) {
  for (let i = 0; i < count; i++) {
    const piece = document.createElement("span");
    piece.className = `confetti confetti-${i % COLORS}`;
    piece.style.left = `${x}px`;
    piece.style.top = `${y}px`;
    layer.append(piece);
    const side = between(-170, 170);
    const top = between(-190, -70);
    const turn = between(-540, 540);
    animate(
      piece,
      [
        { translate: "0 0", rotate: "0deg", opacity: 1, easing: "cubic-bezier(0.1, 0.8, 0.4, 1)" },
        {
          translate: `${side * 0.8}px ${top}px`,
          rotate: `${turn / 2}deg`,
          offset: 0.35,
          easing: "ease-in",
        },
        { opacity: 1, offset: 0.7 },
        { translate: `${side}px ${top + between(200, 280)}px`, rotate: `${turn}deg`, opacity: 0 },
      ],
      { duration: between(1200, 1900) },
      () => piece.remove(),
    );
  }
}
