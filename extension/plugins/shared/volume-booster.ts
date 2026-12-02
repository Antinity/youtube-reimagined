import type { PluginContext } from '@/plugin-engine';

export interface BoostSettings {
  boost: number;
  normalize: boolean;
}

export function readBoostSettings(values: Readonly<Record<string, unknown>>): BoostSettings {
  const boost = Number(values.boost);
  return {
    boost: Number.isFinite(boost) ? Math.min(400, Math.max(100, boost)) : 100,
    normalize: values.normalize === true,
  };
}

/** The graph is only worth building (and can only be avoided) when something audible changes. */
export function needsGraph(s: BoostSettings) {
  return s.boost > 100 || s.normalize;
}

export function boostGain(s: BoostSettings) {
  return Math.min(400, Math.max(100, s.boost)) / 100;
}

interface Graph {
  context: AudioContext;
  gain: GainNode;
  compressor: DynamicsCompressorNode;
  normalizing: boolean;
}

/**
 * createMediaElementSource can succeed only once per media element, and an element that has a source
 * node plays solely through that node for the rest of its life. So the graph is cached per element and
 * never torn down: "off" means gain 1 with the compressor bypassed, and the context is left running
 * (closing it would silence the video until the page reloads).
 */
const graphs = new WeakMap<HTMLMediaElement, Graph>();
const failed = new WeakSet<HTMLMediaElement>();

function route(graph: Graph, normalize: boolean) {
  if (graph.normalizing === normalize) return;
  graph.gain.disconnect();
  if (normalize) {
    graph.gain.connect(graph.compressor);
    graph.compressor.connect(graph.context.destination);
  } else {
    graph.compressor.disconnect();
    graph.gain.connect(graph.context.destination);
  }
  graph.normalizing = normalize;
}

function createGraph(video: HTMLMediaElement) {
  const context = new AudioContext({ latencyHint: 'playback' });
  const source = context.createMediaElementSource(video);
  const gain = context.createGain();
  const compressor = context.createDynamicsCompressor();
  // Level out loud peaks (also keeps boosted audio from clipping).
  compressor.threshold.value = -28;
  compressor.knee.value = 24;
  compressor.ratio.value = 10;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.25;
  source.connect(gain);
  gain.connect(context.destination);
  const graph: Graph = { context, gain, compressor, normalizing: false };
  graphs.set(video, graph);
  return graph;
}

function setGain(graph: Graph, value: number) {
  graph.gain.gain.setTargetAtTime(value, graph.context.currentTime, 0.02);
}

export function applyBoost(video: HTMLMediaElement, s: BoostSettings) {
  let graph = graphs.get(video);
  if (!graph) {
    if (!needsGraph(s) || failed.has(video)) return;
    try {
      graph = createGraph(video);
    } catch (error) {
      // The element is already wired to another context, for example by a previous copy of the extension.
      failed.add(video);
      console.warn('Volume Booster could not attach to the video', error);
      return;
    }
  }
  const active = needsGraph(s);
  route(graph, active && s.normalize);
  setGain(graph, active ? boostGain(s) : 1);
  if (active) void resume(graph);
}

/** Restores unity gain and removes the compressor from the signal path. The graph itself stays. */
export function bypassBoost(video: HTMLMediaElement) {
  const graph = graphs.get(video);
  if (!graph) return;
  route(graph, false);
  setGain(graph, 1);
  // A hooked element is silent while its context is suspended, so keep it running.
  void resume(graph);
}

function resume(graph: Graph) {
  return graph.context.state === 'running' ? undefined : graph.context.resume().catch(() => undefined);
}

export function resumeBoost(video: HTMLMediaElement | null) {
  const graph = video && graphs.get(video);
  if (graph) void resume(graph);
}

export function mountVolumeBooster(onCleanup: PluginContext['onCleanup'], initial: Readonly<Record<string, unknown>>) {
  let settings = readBoostSettings(initial);
  let current: HTMLVideoElement | null = null;
  const listeners = new AbortController();

  function release() {
    if (current) bypassBoost(current);
    current = null;
  }

  // Autoplay rules can leave a new context suspended until the page sees a gesture or playback.
  const wake = () => resumeBoost(current);
  const options = { capture: true, signal: listeners.signal };
  for (const event of ['pointerdown', 'keydown', 'play', 'playing']) document.addEventListener(event, wake, options);

  onCleanup(() => {
    listeners.abort();
    release();
  });

  return {
    attach(video: HTMLVideoElement) {
      if (current !== video) release();
      current = video;
      applyBoost(video, settings);
    },
    update(values: Readonly<Record<string, unknown>>) {
      settings = readBoostSettings(values);
      if (current) applyBoost(current, settings);
    },
    detach: release,
  };
}
