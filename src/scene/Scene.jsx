import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Color, Object3D } from "three";
import { motion, useStore } from "../store/useStore";
import { Bookshelf } from "./Bookshelf";
import { HeroBook } from "./HeroBook";
import { CameraRig } from "./CameraRig";
import { Effects } from "./Effects";
import { Maple } from "./Maple";
import { Pond } from "./Pond";
import { Rain } from "./Rain";
import { Sparks } from "./Sparks";
import { createEnvironment } from "./environment";
import { AREA_LIGHTS, LANTERN, MOON } from "./library/lights";
import { sceneParts } from "./registry";

const MOONLIGHT = new Color("#a9c4f2");
const LAMPLIGHT = new Color("#ffdfbd");
const STAGE = [0.35, 0.75, -0.2]; // the middle of the book's flight, which the shadow map covers
const everywhere = (light) => light?.layers.enableAll(); // lit the same in every pass

// These light the live things only: the library brings its own light (see library/).
const Lights = () => {
  const hemisphere = useRef();
  const reading = useRef();
  const rim = useRef();
  const lantern = useRef();
  const moon = useRef();
  const stage = useMemo(() => {
    const target = new Object3D();
    target.position.set(...STAGE);
    return target;
  }, []);
  useEffect(() => {
    [hemisphere, reading, rim, lantern, moon].forEach((light) => everywhere(light.current));
    sceneParts.moon = moon.current;
    return () => {
      sceneParts.moon = null;
    };
  }, []);
  useFrame(() => {
    const { lamp } = motion;
    hemisphere.current.intensity = 0.4 + lamp * 0.22;
    moon.current.intensity = 1.9 - lamp * 0.8;
    moon.current.color.lerpColors(MOONLIGHT, LAMPLIGHT, lamp);
    lantern.current.intensity = 5 * (1 - lamp);
    reading.current.intensity = 0.5 + lamp * 1.4;
    rim.current.intensity = 0.1 + lamp * 0.9;
  });
  const { position: lanternAt } = AREA_LIGHTS.at(-2); // its side towards the reader
  return (
    <>
      <hemisphereLight ref={hemisphere} args={["#435c7f", "#18110c", 0.62]} />
      <primitive object={stage} />
      <directionalLight
        ref={moon}
        target={stage}
        position={STAGE.map((v, i) => v + MOON.direction[i] * 6)}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.02}
        shadow-camera-left={-2.6}
        shadow-camera-right={2.6}
        shadow-camera-top={2.6}
        shadow-camera-bottom={-2.6}
        shadow-camera-near={1}
        shadow-camera-far={13}
      />
      <pointLight ref={lantern} position={lanternAt} color={new Color(...LANTERN.colour.map((x) => x / LANTERN.colour[0]))} intensity={5} />
      <directionalLight ref={reading} position={[1.3, 3.0, 6.0]} intensity={0.2} color="#fff6eb" />
      <directionalLight ref={rim} position={[-2.5, 2.2, 4.5]} intensity={0.1} color="#dce8f8" />
    </>
  );
};

// Image-based light: the room around the reader, as a cube map.
const Surroundings = () => {
  const { gl, scene } = useThree();
  const quality = useStore((s) => s.quality);
  const target = useMemo(() => createEnvironment(gl, quality === "low" ? 64 : 128), [gl, quality]);
  useEffect(() => {
    scene.environment = target.texture;
    scene.environmentIntensity = 0.5;
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [scene, target]);
  return null;
};

const DevHandle = () => {
  const state = useThree();
  useEffect(() => {
    if (import.meta.env.DEV) window.__r3f = state;
  }, [state]);
  return null;
};

const declined = () => window.dispatchEvent(new Event("chronicles:perf-decline"));
const inclined = () => window.dispatchEvent(new Event("chronicles:perf-incline"));

export function Scene() {
  const ready = useStore((s) => s.ready);
  return (
    <>
      <PerformanceMonitor onDecline={declined} onIncline={inclined} flipflops={Infinity} bounds={() => [45, 58]} />
      <DevHandle />
      <Surroundings />
      <Lights />
      <CameraRig />
      <Bookshelf />
      <Pond />
      {ready && <HeroBook />}
      <Maple />
      <Sparks />
      <Rain />
      <Effects />
    </>
  );
}
