import { useEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { useStore } from "../store/useStore";
import { getImage } from "../textures/pageRenderer";
import { LIBRARY_LIGHT } from "../textures/TextureManager";
import { createLibrary } from "./library/geometry";
import { createLibraryMaterial, paintLibrary } from "./library/material";
import { renderSpineSheet } from "./library/spines";
import { LAYER, sceneParts } from "./registry";

export function Bookshelf() {
  const { gl, scene } = useThree();
  const ready = useStore((s) => s.ready);
  const room = useRef();
  const library = useMemo(createLibrary, []); // modelled while the fonts and pictures are still loading
  const material = useMemo(createLibraryMaterial, []);

  useEffect(() => {
    sceneParts.room = room.current;
    return () => {
      sceneParts.room = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    paintLibrary(material, getImage(LIBRARY_LIGHT), renderSpineSheet(library.books, library.sheet, 2560), scene.environment, gl.capabilities.getMaxAnisotropy());
    room.current.userData.painted = true; // now it can be captured
  }, [ready, material, library, gl, scene]);

  return <mesh ref={room} geometry={library.geometry} material={material} layers={LAYER.room} />;
}
