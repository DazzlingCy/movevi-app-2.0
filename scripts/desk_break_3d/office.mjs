// Offline Three.js render. The mobile client only decodes the exported film.
import * as THREE from 'three';

const W = 1672, H = 941, frameHeight = 1058, center = new THREE.Vector2(W / 2, 347);
const distance = 3000;
const project = (x, y, z) => new THREE.Vector3(
  x + (center.x - x) * z / distance,
  -y + (y - center.y) * z / distance,
  z,
);

// Profile of the clasped hands, sleeves and silhouette in the original camera.
const profile = `
  M 971 941 L 993 815 Q 1003 701 1041 626 L 1054 593 Q 1046 578 1058 569
  Q 1062 552 1081 538 Q 1073 503 1012 432 Q 986 414 965 367
  Q 943 340 942 311 Q 922 300 928 279 Q 918 270 924 259 Q 913 251 917 239
  L 907 204 L 910 202 Q 893 151 883 96 Q 875 64 923 46 Q 907 44 916 36
  L 930 39 Q 927 31 938 24 L 946 25 L 951 23 L 958 25 Q 963 13 974 21
  Q 1004 12 1018 22 L 1034 32 L 1040 29 L 1056 39 L 1054 43
  Q 1096 67 1131 98 L 1134 98 L 1161 121 Q 1169 124 1178 148
  Q 1186 150 1190 166 Q 1198 173 1198 187 Q 1211 200 1221 239
  Q 1242 295 1250 341 L 1267 400 Q 1278 458 1295 550 L 1305 586
  L 1266 599 L 1276 635 Q 1294 664 1283 713 L 1264 941 Z
  M 912 85 Q 928 146 950 188 L 953 189 L 965 222 Q 975 221 977 232
  L 986 250 C 975 206 1008 172 1032 167 Q 1087 131 1123 200 L 1129 203 L 1128 188 L 1115 179
  L 1106 151 L 1094 134 L 1097 130 Q 1067 92 1030 68 L 1026 70 L 1014 55
  Q 1006 48 989 54 L 970 65 L 956 65 L 949 70 L 919 81 Z
  M 1019 312 Q 1028 314 1035 304 Q 1044 319 1068 310 Q 1080 321 1078 342
  L 1073 344 L 1047 337 L 1025 323 Z
  M 1130 280 Q 1149 273 1149 258 L 1140 225 Q 1168 275 1157 306 L 1147 313 Z`;

function silhouette() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  const path = new Path2D(profile);
  ctx.strokeStyle = '#00ff00';
  ctx.lineWidth = 19;
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.fill(path, 'evenodd');
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
}

// A camera-projected relief with rounded cross sections. Spine, shoulders and
// head move independently. Both hands share one bone to maintain the grip.
function stretchRig(material) {
  const bones = [];
  function joint(x, y, z, parent) {
    const bone = new THREE.Bone();
    bone.position.copy(project(x, y, z));
    if (parent) {
      bone.position.sub(parent.getWorldPosition(new THREE.Vector3()));
      parent.add(bone);
    }
    bones.push(bone);
    return bone;
  }
  const hips = joint(1155, 610, 0);
  const waist = joint(1155, 572, 0, hips);
  const chest = joint(1140, 435, 0, waist);
  const shoulders = joint(1105, 347, 0, chest);
  const arms = joint(1044, 204, 0, shoulders);
  const head = joint(1110, 332, 20, chest);
  const geometry = new THREE.PlaneGeometry(1, 1, 240, 410);
  const positions = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  const weights = [], indices = [];
  const smooth = THREE.MathUtils.smoothstep;
  const cap = (x, y) => Math.sqrt(Math.max(0, 1 - x*x - y*y));
  for (let i = 0; i < positions.count; ++i) {
    const x = 850 + uv.getX(i) * 482, y = (1 - uv.getY(i)) * 900;
    const neck = smooth(y, 88, 141) * (1 - smooth(y, 311, 365))
      * smooth(x, 969 + .46 * (y - 249), 1000 + .46 * (y - 249))
      * (1 - smooth(x, 1124 + .31 * (y - 188), 1150 + .31 * (y - 188)));
    const torso = cap((x - 1154 - .21 * (y - 520)) / 161, (y - 506) / 225);
    const skull = cap((x - 1066) / 92, (y - 234) / 92);
    const sleeve = cap((Math.abs(x - 1024 - .35 * (y - 160)) - 113) / 60, (y - 210) / 230);
    const depth = Math.max(104 * torso, 112 * skull, 50 * sleeve, 40 * cap((x-978)/113, (y-52)/50));
    const v = project(x, y, depth);
    positions.setXYZ(i, v.x, v.y, v.z);
    uv.setXY(i, x / W, y / H);
    if (y < 385) {
      const upper = (1 - neck) * (1 - smooth(y, 286, 381));
      const forearm = upper * (1 - smooth(y, 114, 256));
      indices.push(2, 3, 4, 5);
      weights.push(1 - neck - upper, upper - forearm, forearm, neck);
    } else {
      const base = smooth(y, 530, 624), upper = 1 - smooth(y, 406, 554);
      indices.push(0, 1, 2, 0);
      weights.push(base, 1 - base - upper, upper, 0);
    }
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(hips);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
  return {
    mesh,
    pose(t) {
      const rise = (1 - Math.cos(t)) / 2;
      const breath = Math.sin(2 * t - .4);
      const lift = (1 - Math.cos(t - .23)) / 2;
      waist.rotation.set(.015 * rise, -.028 * rise, -.148 * rise);
      chest.rotation.set(-.034 * rise + .008 * breath, .049 * rise, -.123 * lift);
      chest.scale.set(1 + .006 * breath, 1 + .004 * breath, 1 + .034 * breath);
      shoulders.rotation.set(-.04 * lift, .031 * Math.sin(t), -.034 * lift);
      arms.rotation.set(.051 * rise, .023 * lift, .032 * Math.sin(t - .34));
      head.rotation.set(-.03 * lift, -.048 * rise, .032 * lift + .012 * Math.sin(t));
    },
  };
}

const vertexShader = `
  varying vec2 photoUV;
  #include <common>
  #include <skinning_pars_vertex>
  void main() {
    photoUV = uv;
    #include <skinbase_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
  }`;
const fragmentShader = `
  varying vec2 photoUV;
  uniform sampler2D photo, outline;
  uniform float time;
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    vec4 n = fract(sin(mod(dot(i, vec2(41.,289.)) + vec4(0.,41.,289.,330.), 251.)) * 4123.12);
    return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y);
  }
  void main() {
    vec2 uv = photoUV;
    vec3 rgb = texture2D(photo, uv).rgb;
    vec4 mask = texture2D(outline, uv);
    float a = mask.r * mask.a;
    float sun = .5 + .5*sin(time - .7);
    #ifdef ATHLETE
      a *= 1. - smoothstep(602.,636.,uv.y*941.);
      if(a < .01) discard;
      rgb *= 1. + .033 * sun;
    #else
      // Wall behind the silhouette, shaded from the window and hanging shelf.
      vec2 s = uv * vec2(1672.,941.);
      float edge = smoothstep(.0,.014,-uv.y);
      float ceiling = 1.-smoothstep(.08,.15,abs(uv.x-.588));
      vec2 extension = vec2(uv.x,abs(uv.y)*(.82-.81*ceiling));
      rgb = mix(rgb, textureLod(photo, extension, min(5.,abs(uv.y)*45.) * (1.-.65*ceiling)).rgb, edge);
      float daylight = smoothstep(0.,300.,s.y) - smoothstep(330.,620.,s.y);
      vec3 wall = mix(vec3(.655,.64,.55)+daylight*vec3(.06,.075,.104),
                      vec3(.525,.5,.407),smoothstep(879.,1250.,s.x));
      wall += (noise(s*.4)-.5)*.008;
      float matte = max(smoothstep(.0,.9,mask.a),textureLod(outline,uv,4.).a);
      float backdrop = smoothstep(856.,897.,s.x) * (1.-smoothstep(1234.,1286.,s.x));
      backdrop *= smoothstep(-20.,58.,s.y) * (1.-smoothstep(403.,550.,s.y));
      float moving = 1. - smoothstep(563.,615.,s.y);
      rgb = mix(rgb, wall, max(backdrop, matte*moving));
      rgb = mix(rgb, texture2D(photo,uv).rgb, smoothstep(567.,585.,s.y)*step(1155.,s.x));
      vec2 leaves = vec2(s.x*.022, (s.y + .57*s.x)*.041);
      float wind = sin(time*2.+s.y*.006) + .36*sin(time*5.+s.x*.008);
      float shade = noise(leaves + vec2(.79*wind, .35*cos(time*3.)));
      float window = smoothstep(.08,.42,uv.x)*smoothstep(.1,.46,uv.y) + .65*smoothstep(.78,.92,uv.x);
      float patches = smoothstep(.51,.91,rgb.g)*window;
      rgb *= 1. + .06*sun - patches * (.22*smoothstep(.31,.85,shade) + .06*(1.-sun));
      a = 1.;
    #endif
    vec3 dusk = vec3(.94,.99,1.04), light = vec3(1.025,1.008,.976);
    rgb *= mix(dusk,light,smoothstep(.10,.75,rgb.g));
    gl_FragColor = vec4(rgb,a);
  }`;

window.init = async src => {
  const scene = new THREE.Scene(), renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(1344, 850);
  const camera = new THREE.PerspectiveCamera(360 / Math.PI * Math.atan(frameHeight / (2 * distance)), W / frameHeight, 10, 5000);
  const photo = await new THREE.TextureLoader().loadAsync(src);
  photo.flipY = false;
  const uniforms = { photo: { value: photo }, outline: { value: silhouette() }, time: { value: 0 } };
  const makeMaterial = transparent => new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent, defines: transparent ? { ATHLETE: 1 } : {},
  });
  const room = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < 4; i++) {
    const x = (i % 2) * (W + 72) - 36, y = i < 2 ? -220 : H;
    const p = project(x, y, -560);
    room.attributes.position.setXYZ(i, p.x, p.y, p.z);
    room.attributes.uv.setXY(i, x/W, y/H);
  }
  const rig = stretchRig(makeMaterial(true));
  scene.add(new THREE.Mesh(room, makeMaterial(false)), rig.mesh);
  window.frame = phase => {
    const t = phase * 2 * Math.PI;
    uniforms.time.value = t;
    rig.pose(t);
    camera.position.set(center.x+16*Math.sin(t), -center.y-3*Math.sin(t), distance-49+39*Math.cos(t));
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/jpeg', .98).split(',')[1];
  };
};
