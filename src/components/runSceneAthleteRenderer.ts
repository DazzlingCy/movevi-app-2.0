import {
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector4,
  WebGLRenderer,
} from 'three';

interface Timeline {
  size: [number, number];
  region: [number, number, number, number];
  gutter: number;
  pages: { image: string; columns: number; count: number }[];
  durations: number[];
}

interface Frame {
  page: Texture;
  uv: Vector4;
  end: number;
}

function findFrame(frames: readonly Frame[], time: number) {
  let first = 0;
  let last = frames.length - 1;
  while (first < last) {
    const middle = (first + last) >>> 1;
    if (frames[middle].end <= time) first = middle + 1;
    else last = middle;
  }
  return first;
}

export async function playRunSceneAthlete(canvas: HTMLCanvasElement, atlasUrl: string, signal: AbortSignal) {
  const container = canvas.parentElement;
  const context = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false });
  if (!container || !context) throw new Error('WebGL2 is unavailable');

  const response = await fetch(`${atlasUrl}/timeline.json`, { signal });
  if (!response.ok) throw new Error('Could not load the athlete timeline');
  const timeline = await response.json() as Timeline;
  const [frameWidth, frameHeight] = timeline.size;
  const [left, top, width, height] = timeline.region;
  const { gutter, durations, pages } = timeline;
  if (!durations.length || durations.some(duration => !Number.isFinite(duration) || duration <= 0) ||
      pages.reduce((count, page) => count + page.count, 0) !== durations.length) {
    throw new Error('Invalid athlete timeline');
  }

  const loader = new TextureLoader();
  const loaded = await Promise.allSettled(pages.map(page => loader.loadAsync(`${atlasUrl}/${page.image}`)));
  const textures = loaded.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  let renderer: WebGLRenderer | undefined;
  let observer: ResizeObserver | undefined;
  let geometry: PlaneGeometry | undefined;
  let material: ShaderMaterial | undefined;
  let lastTick: number | undefined;
  const resetClock = () => { lastTick = undefined; };
  const dispose = () => {
    observer?.disconnect();
    renderer?.setAnimationLoop(null);
    geometry?.dispose();
    material?.dispose();
    textures.forEach(texture => texture.dispose());
    renderer?.dispose();
    document.removeEventListener('visibilitychange', resetClock);
    queueMicrotask(() => {
      if (!canvas.isConnected && !context.isContextLost()) renderer?.forceContextLoss();
    });
  };

  try {
    signal.throwIfAborted();
    if (textures.length !== pages.length || context.isContextLost()) throw new Error('Could not load the athlete textures');

    const frames: Frame[] = [];
    let totalTime = 0;
    for (const [index, page] of pages.entries()) {
      const texture = textures[index];
      const image = texture.image as HTMLImageElement;
      texture.colorSpace = SRGBColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = LinearFilter;
      for (let tile = 0; tile < page.count; tile++) {
        const x = (tile % page.columns) * (width + gutter * 2) + gutter;
        const y = Math.floor(tile / page.columns) * (height + gutter * 2) + gutter;
        totalTime += durations[frames.length];
        frames.push({
          page: texture,
          uv: new Vector4(
            (x + .5) / image.width,
            1 - (y + height - .5) / image.height,
            (width - 1) / image.width,
            (height - 1) / image.height,
          ),
          end: totalTime,
        });
      }
    }

    const uniforms = { pose: { value: frames[0].page }, poseRect: { value: frames[0].uv } };
    material = new ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `
        varying vec2 sheetPosition;
        void main() {
          sheetPosition = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D pose;
        uniform vec4 poseRect;
        varying vec2 sheetPosition;
        void main() {
          gl_FragColor = texture2D(pose, poseRect.xy + sheetPosition * poseRect.zw);
          #include <colorspace_fragment>
        }
      `,
    });
    geometry = new PlaneGeometry(width, height);
    const figure = new Mesh(geometry, material);
    figure.position.set(left + (width - frameWidth) / 2, (frameHeight - height) / 2 - top, 0);
    const scene = new Scene();
    scene.add(figure);
    const camera = new OrthographicCamera(-frameWidth / 2, frameWidth / 2, frameHeight / 2, -frameHeight / 2, .1, 10);
    camera.position.z = 1;
    const player = new WebGLRenderer({ canvas, context, alpha: true, antialias: false, depth: false, stencil: false });
    renderer = player;
    player.setClearColor(0, 0);
    player.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const resize = () => {
      player.setSize(container.clientWidth, container.clientHeight, false);
      player.render(scene, camera);
    };
    for (const texture of textures) player.initTexture(texture);
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(container);

    let time = 0;
    let displayed = 0;
    // WebP encodes frame times in integer milliseconds. Even out that rounding
    // for constant-rate loops while preserving intentional holds in the stretch.
    const uniformCadence = Math.max(...durations) - Math.min(...durations) <= 1;
    document.addEventListener('visibilitychange', resetClock);
    player.setAnimationLoop(now => {
      if (document.hidden) return;
      if (lastTick !== undefined) time = (time + now - lastTick) % totalTime;
      lastTick = now;
      const index = uniformCadence ? Math.min(frames.length - 1, Math.floor(time * frames.length / totalTime)) : findFrame(frames, time);
      if (index === displayed) return;
      displayed = index;
      uniforms.pose.value = frames[index].page;
      uniforms.poseRect.value = frames[index].uv;
      player.render(scene, camera);
    });
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
