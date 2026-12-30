// What the render pipeline (Effects.jsx) needs from the components that own it.
export const sceneParts = {
  room: null, // everything static: the whole library, one mesh
  water: null, // the pool's material; the pipeline hands it the mirrored view
  moon: null // the light whose shadow map the library, the mist and the book share
};

// Every render pass draws its own choice of these layers. The book, the leaves
// and the sparks stay on layer 0, which every pass but the captures draws.
export const LAYER = {
  live: 0,
  front: 1, // rain and water: only the picture itself
  room: 2,
  backdrop: 3, // the captured room on a quad
  halo: 4,
  smear: 5, // the moving room, blurred along its motion
  light: 6, // bloom and mist, laid over everything
  under: 7, // the room on a quad again, as the reflection sees it
  silhouette: 8 // and once more, only how far away it is
};
