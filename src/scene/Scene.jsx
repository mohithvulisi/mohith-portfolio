import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, PerformanceMonitor } from "@react-three/drei";
import { motion, useStore } from "../store/useStore";
import { Bookshelf } from "./Bookshelf";
import { HeroBook } from "./HeroBook";
import { CameraRig } from "./CameraRig";
import { Effects } from "./Effects";
import { SUN } from "./library/lights";

// These light the live book only: the library brings its own light (see library/).
const Lights = () => {
  const reading = useRef();
  const rim = useRef();
  const sun = useRef();
  useFrame(() => {
    if (sun.current) sun.current.intensity = 2.4 - motion.lamp * 1.3;
    if (reading.current) reading.current.intensity = 0.5 + motion.lamp * 1.4;
    if (rim.current) rim.current.intensity = 0.1 + motion.lamp * 0.9;
  });
  return (
    <>
      <hemisphereLight args={["#435c7f", "#18110c", 0.62]} />
      <directionalLight ref={sun} position={SUN.direction} intensity={2.4} color="#ffdfbd" />
      <directionalLight ref={reading} position={[1.3, 3.0, 6.0]} intensity={0.2} color="#fff6eb" />
      <directionalLight ref={rim} position={[-2.5, 2.2, 4.5]} intensity={0.1} color="#dce8f8" />
    </>
  );
};

const Room = () => {
  const quality = useStore((s) => s.quality);
  return (
    <>
      <color attach="background" args={["#0a0807"]} />
      <Environment resolution={quality === "low" ? 64 : 128} frames={1} environmentIntensity={0.5}>
        <Lightformer form="rect" intensity={3.2} color="#ffd39e" position={[0, 5, 4]} scale={[8, 2, 1]} />
        <Lightformer form="rect" intensity={1.5} color="#7fa6d6" position={[-6, 1, 2]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="ring" intensity={2.4} color="#ffe3ba" position={[4, 2, 5]} scale={2.2} />
        {/* in front of the cover, so its gold foil has something bright to mirror */}
        <Lightformer form="rect" intensity={1.1} color="#fff0d6" position={[-4, 0, 8]} scale={[14, 7, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={4} color="#fff6e6" position={[-3, 3.2, 8]} scale={[12, 0.9, 1]} target={[0, 0, 0]} />
      </Environment>
    </>
  );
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
      <Room />
      <Lights />
      <CameraRig />
      <Bookshelf />
      {ready && <HeroBook />}
      <Effects />
    </>
  );
}
