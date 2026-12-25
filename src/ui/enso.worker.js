import { runEnso } from "./enso";

// Off the main thread, which is busy drawing pages for most of the load.
let setTarget;
onmessage = ({ data }) => {
  if (data.canvas) setTarget = runEnso(data.canvas, data.still);
  else setTarget(data.target);
};
