import gsap from "gsap";
import { hitElements, motion } from "../store/useStore";
import { cardOf } from "../scene/director";

// A printed card rises off the page and opens into its detail panel. One timeline:
// played it opens, reversed it lays the card back. Returned paused; null if the card is not in view.
export const lift = (dialog, panel, item) => {
  const card = cardOf(item);
  const from = card && hitElements.get(card.key)?.getBoundingClientRect();
  if (!from?.width || from.right > window.innerWidth + 1 || from.left < -1) return null;

  const [article, art] = panel.children;
  const [u, v, w, h] = card.rect;
  const { image } = card;
  art.width = w * image.width;
  art.height = h * image.height;
  art.getContext("2d").drawImage(image, u * image.width, v * image.height, art.width, art.height, 0, 0, art.width, art.height);

  const to = panel.getBoundingClientRect();
  const folded = Math.max(0, to.height - (to.width * from.height) / from.width); // what the card does not cover yet
  const lit = "sepia(0.16) hue-rotate(-14deg) brightness(0.84) contrast(0.78) drop-shadow(0px 0px 0px rgba(0,0,0,0))"; // matched to the page on screen
  const raised = "sepia(0) hue-rotate(0deg) brightness(0.96) contrast(1) drop-shadow(14px 30px 18px rgba(0,0,0,0.5))";
  const landed = "sepia(0) hue-rotate(0deg) brightness(1) contrast(1) drop-shadow(10px 10px 0px rgba(0,0,0,0.52))";

  const tl = gsap.timeline({ paused: true, onComplete: () => gsap.set([dialog, panel, article, art, ...article.children], { clearProps: "all" }) });
  tl.fromTo(motion, { lift: 0 }, { lift: 1, duration: 0.06 }, 0)
    .from(dialog, { backgroundColor: "rgba(6,4,3,0)", backdropFilter: "blur(0px)", duration: 0.5, ease: "power1.inOut" }, 0)
    .fromTo(
      panel,
      { x: from.left + from.width / 2 - to.left - to.width / 2, scale: from.width / to.width, transformOrigin: "50% 0%", transformPerspective: 1400 },
      { x: 0, scale: 1, duration: 0.7, ease: "power3.inOut" },
      0
    )
    .fromTo(panel, { y: from.top - to.top }, { y: 0, duration: 0.7, ease: "power2.inOut" }, 0)
    .fromTo(panel, { filter: lit }, { filter: raised, duration: 0.32, ease: "power2.out" }, 0)
    .to(panel, { filter: landed, duration: 0.4, ease: "power2.inOut" }, 0.34)
    .fromTo(panel, { rotationX: 0, rotation: 0 }, { rotationX: 16, rotation: -1.4, duration: 0.3, ease: "sine.out" }, 0)
    .to(panel, { rotationX: 0, rotation: 0, duration: 0.42, ease: "sine.inOut" }, 0.3)
    .fromTo(article, { clipPath: `inset(0px 0px ${folded}px 0px)` }, { clipPath: "inset(0px 0px 0px 0px)", duration: 0.5, ease: "power3.inOut" }, 0.3)
    .fromTo(art, { opacity: 1 }, { opacity: 0, duration: 0.24, ease: "none" }, 0.34)
    .from(article.children, { opacity: 0, y: 10, duration: 0.3, stagger: 0.03, ease: "power2.out" }, 0.56);
  return tl;
};
