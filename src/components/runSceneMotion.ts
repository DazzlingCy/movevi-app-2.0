import type { RunSceneArtwork } from '../journey/runSceneArtwork';
import { gait, legPose } from '../journey/runSceneStride';

type Context = CanvasRenderingContext2D;
type Segment = (ctx: Context, x: number, y: number, angle?: number) => void;
type Leg = ReturnType<typeof legPose>;
const turn = Math.PI * 2;

// Build the joint textures once, at their native resolution. A frame then
// consists of rigid rotations and translations with one visible pose.
function segment(
  pivotX: number, pivotY: number, width: number, height: number,
  paint: (ctx: Context) => void, shade = 0,
): Segment {
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const c = layer.getContext('2d')!;
  c.translate(pivotX, pivotY);
  paint(c);
  if (shade) {
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = `rgba(32, 21, 36, ${shade})`;
    c.fillRect(-pivotX, -pivotY, width, height);
  }
  return (ctx, x, y, angle = 0) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.drawImage(layer, -pivotX, -pivotY);
    ctx.restore();
  };
}

function texture(image: HTMLImageElement, path: string, x: number, y: number, radius: number, shade = 0) {
  return segment(radius, radius, radius * 2, radius * 2, c => {
    c.translate(-x, -y);
    c.clip(new Path2D(path));
    c.drawImage(image, 0, 0);
  }, shade);
}

function stretch(image: HTMLImageElement) {
  const legs = texture(image, 'M116 167H206V335H116Z', 162, 172, 165);
  const trunk = texture(image, 'M138 103L149 96L164 102L184 100L190 118L182 142L197 176L140 179L125 177L144 143L132 118Z', 162, 172, 86);
  const head = texture(image, 'M123 46H194V95L173 94L176 103L166 111L153 102L149 96H123Z', 160, 99, 60);
  const left = texture(image, 'M100 103L112 88L140 101Q155 110 142 125L136 126Z', 140, 113, 42);
  const right = texture(image, 'M170 116Q175 101 187 102L212 86L225 101L187 125Q176 129 170 116', 182, 113, 46);
  const leftForearm = texture(image, 'M70 55H110L117 94L107 105L70 86Z', 110, 96, 46);
  const rightForearm = texture(image, 'M205 96L237 53H260V88L216 105Z', 214, 96, 47);
  return (ctx: Context, time: number) => {
    const cycle = turn * time / 3.8;
    const reach = (1 + Math.cos(cycle)) / 2;
    const lift = 2.2 * reach;
    // Shoulder leads the reach and the forearm follows through at each reversal.
    const angle = 1.72 * (1 - reach);
    const bend = .13 * Math.sin(cycle) + .16 * (1 - reach);
    ctx.save();
    ctx.translate(-159, -327);
    legs(ctx, 162, 172);
    ctx.translate(162, 172);
    ctx.rotate(.018 * Math.sin(cycle));
    ctx.save();
    ctx.translate(-22, -59 - lift);
    ctx.rotate(-angle);
    leftForearm(ctx, -30, -17, bend);
    left(ctx, 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(20, -59 - lift);
    ctx.rotate(angle);
    rightForearm(ctx, 32, -17, -bend);
    right(ctx, 0, 0);
    ctx.restore();
    trunk(ctx, 0, -lift);
    head(ctx, -2, -73 - lift, .04 * Math.sin(cycle - .6));
    ctx.restore();
  };
}

function shade(c: Context, path: string, colors: string[], radius: number) {
  const gradient = c.createLinearGradient(-radius, 0, radius, 0);
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
  c.fillStyle = gradient;
  c.fill(new Path2D(path));
}

function runningLeg(image: HTMLImageElement, uphill: boolean, back: boolean) {
  const darken = back ? .22 : 0;
  const skin = uphill ? ['#b98467', '#dfa585', '#f0bf9f', '#d6a285'] : ['#ab7051', '#d8996d', '#efb788', '#d7976a'];
  const tights = ['#39353a', '#494448', '#575055', '#4a4449'];
  const thigh = segment(28, 22, 56, 108, c => {
    shade(c, 'M-18 0C-19 21 -14 45 -10 66Q-8 78 2 76Q11 75 11 65C13 52 18 27 17 6Q17 -16 0 -17Q-16 -17 -18 0', uphill ? tights : skin, 17);
    if (!uphill) {
      shade(c, 'M-20 2Q-21 -17 -4 -17Q15 -17 18 1L19 34Q3 40 -21 36Z', ['#333236', '#464447', '#525053', '#5a5658'], 20);
      shade(c, 'M-9 1L-7 37L-2 38Q-6 24 -9 1', ['#736e6e', '#88817d'], 10);
    }
  }, darken);
  const calf = segment(21, 15, 42, 98, c => {
    shade(c, 'M-10 0Q-11 -11 0 -11Q10 -11 10 0C11 17 6 48 7 66Q6 73 0 72Q-7 72 -7 66C-6 41 -19 27 -10 0', skin, 12);
    if (uphill) {
      shade(c, 'M-10 0Q-11 -11 0 -11Q10 -11 10 0Q11 14 8 31Q-3 32 -13 29Q-15 16 -10 0', tights, 13);
    }
  }, darken);
  const shoe = uphill
    ? texture(image, 'M147 292L157 298Q162 309 176 298L182 287L204 303V329H147Z', 166, 305, 42, darken)
    : texture(image, 'M164 300L171 307Q180 315 186 303L197 293L220 306V332H164Z', 180, 311, 44, darken);

  return (ctx: Context, leg: Leg) => {
    const { hipY, kneeX, kneeY, ankleX, ankleY, angle } = leg;
    const femur = Math.atan2(-kneeX, kneeY - hipY);
    const shin = Math.atan2(kneeX - ankleX, ankleY - kneeY);
    calf(ctx, kneeX, kneeY, shin);
    thigh(ctx, 0, hipY, femur);
    shoe(ctx, ankleX, ankleY, angle);
  };
}

function runningArm(image: HTMLImageElement, uphill: boolean, back: boolean) {
  const shade = back ? .18 : 0;
  const upper = uphill
    ? texture(image, 'M116 131L118 117L151 89Q170 91 168 106Q168 115 153 121L135 137Q128 152 117 139Z', 158, 107, 51, shade)
    : texture(image, 'M104 138L119 112L145 95Q166 94 161 111Q159 124 143 126L126 144Q119 152 111 144Z', 148, 111, 49, shade);
  const fore = uphill
    ? texture(image, 'M120 141Q115 130 124 130Q132 130 134 135L143 164Q154 167 152 174Q149 180 139 177Q136 175 136 169Z', 126, 135, 52, shade)
    : texture(image, 'M110 142Q109 129 120 131Q125 132 130 143L142 165Q154 168 155 177Q151 186 142 183L135 174Z', 119, 139, 52, shade);
  const dx = uphill ? -32 : -29;
  const dy = 28;
  const length = Math.hypot(dx, dy);
  const base = Math.atan2(dy, dx);
  return (ctx: Context, x: number, y: number, cycle: number) => {
    const swing = Math.cos(cycle + 1.02);
    const shoulder = (uphill ? 1.54 : 1.65) + .66 * swing;
    const elbow = shoulder - 1.52 + .14 * Math.cos(cycle + .33);
    const jointX = x + Math.cos(shoulder) * length;
    const jointY = y + Math.sin(shoulder) * length;
    upper(ctx, x, y, shoulder - base);
    fore(ctx, jointX, jointY, elbow - (uphill ? 1.08 : .91));
  };
}

function run(image: HTMLImageElement, uphill: boolean) {
  const { duration, slope } = gait(uphill);
  const frontLeg = runningLeg(image, uphill, false);
  const backLeg = runningLeg(image, uphill, true);
  const frontArm = runningArm(image, uphill, false);
  const backArm = runningArm(image, uphill, true);
  const head = uphill
    ? texture(image, 'M147 34H216V89L188 89L187 103L171 93L165 88H147Z', 179, 88, 63)
    : texture(image, 'M144 36H202V91H177L177 101L164 97L154 89H144Z', 166, 92, 62);
  const body = uphill
    ? texture(image, 'M159 95L167 88L183 96L188 92Q205 112 189 135L173 174L153 168L149 162L143 159L148 125L147 110Z', 151, 176, 91)
    : texture(image, 'M136 124L140 99L157 90L178 99Q195 106 185 132L176 178L157 177L155 168L140 162Z', 154, 186, 99);
  const waist = segment(29, 38, 58, 66, c => {
    shade(c, 'M-20 3Q-18 -22 0 -21Q20 -20 20 1L20 12Q-3 15 -20 9Z',
      uphill ? ['#322e31', '#494449', '#5b545a'] : ['#39363a', '#484648', '#575355'], 21);
    if (uphill) {
      c.lineWidth = 1.2;
      c.strokeStyle = '#b9b0aa';
      c.stroke(new Path2D('M-20 4Q-7 12 20 11'));
    }
    shade(c, uphill ? 'M-9 -35L5 -47L22 -10L20 -2Q1 -6 -16 -12Z' : 'M-16 -33L0 -34L19 -17L20 -6Q0 -12 -19 -7Z',
      uphill ? ['#756183', '#ab8eb1', '#c1aaca'] : ['#263336', '#405253', '#364549'], 20);
  });
  return (ctx: Context, time: number) => {
    const phase = time / duration % 1;
    const cycle = phase * turn;
    const front = legPose(uphill, phase);
    const rear = legPose(uphill, phase + .5);
    ctx.save();
    ctx.translate(uphill ? -6 : -20, 0);
    ctx.save();
    ctx.rotate(slope);
    ctx.fillStyle = '#2119134d';
    ctx.beginPath();
    ctx.ellipse(0, .8, 55, uphill ? 7 : 3, 0, 0, turn);
    ctx.fill();
    for (const leg of [rear, front]) {
      ctx.globalAlpha = Math.max(0, 1 - leg.clearance / 13) ** 2;
      ctx.fillStyle = '#23191099';
      ctx.beginPath();
      ctx.ellipse(leg.toe - 9, 0, 20, uphill ? 3 : 1.8, 0, 0, turn);
      ctx.fill();
    }
    ctx.restore();
    backLeg(ctx, rear);
    frontLeg(ctx, front);
    ctx.translate(0, front.hipY);
    const twist = Math.cos(cycle + 1.02);
    const lean = .022 * Math.sin(2 * cycle + .35) - .014 * twist;
    ctx.rotate(lean);
    backArm(ctx, uphill ? 25 : 12, uphill ? -66 : -72, cycle + Math.PI);
    waist(ctx, 0, 0, .035 * twist);
    body(ctx, 0, 0);
    head(ctx, uphill ? 28 : 12, uphill ? -88 : -94, -.6 * lean + .018 * Math.sin(2 * cycle - 1.1));
    frontArm(ctx, (uphill ? 7 : -6) - 3.5 * twist, uphill ? -69 : -75, cycle);
    ctx.restore();
  };
}

export function createAthleteMotion(image: HTMLImageElement, mode: RunSceneArtwork) {
  const render = mode === 'desk-break' ? stretch(image) : run(image, mode === 'incline-training');
  return (ctx: Context, time: number) => {
    ctx.save();
    ctx.scale(1 / 3, 1 / 3);
    render(ctx, time);
    ctx.restore();
  };
}
