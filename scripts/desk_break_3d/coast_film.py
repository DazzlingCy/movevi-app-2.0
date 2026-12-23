"""Compose the terrace animation with a continuous, forward arm-circle take."""
import argparse
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory
from math import cos, pi, sin

import cv2
import numpy as np
import onnxruntime as ort


LENGTH = 123
FIRST = 150
OPENING = 187  # Both arms are visible in the poster.
SIZE = (1200, 600)


def matte(source, model, cache):
    # Prime the recurrent state before the edit. The crop includes the whole
    # arm sweep, including the handles used to match the loop.
    options = ort.SessionOptions()
    options.intra_op_num_threads = 5
    session = ort.InferenceSession(str(model), options, providers=['CPUExecutionProvider'])
    memory = [np.zeros((1, 1, 1, 1), np.float32) for _ in range(4)]
    scale = np.array([.48], np.float32)
    names = ('src', 'r1i', 'r2i', 'r3i', 'r4i', 'downsample_ratio')
    video = cv2.VideoCapture(str(source))
    if not video.isOpened() or abs(video.get(cv2.CAP_PROP_FPS) - 23.976) > .01:
        raise ValueError('Expected the 23.976 fps original')
    video.set(cv2.CAP_PROP_POS_FRAMES, FIRST - 40)
    try:
        for n in range(FIRST - 40, FIRST + LENGTH + 5):
            ok, raw = video.read()
            if not ok or raw.shape[:2] != (1080, 1920):
                raise ValueError(f'Missing or incorrectly sized frame {n}')
            rgb = cv2.cvtColor(raw[:,384:1728], cv2.COLOR_BGR2RGB)
            x = np.ascontiguousarray(rgb.transpose(2, 0, 1)[None], np.float32) / 255
            fg, alpha, *memory = session.run(None, dict(zip(names, (x, *memory, scale))))
            if n >= FIRST - 4:
                rgba = np.concatenate((fg, alpha), axis=1)[0].transpose(1, 2, 0)
                pixels = np.clip(255*rgba+.5, 0, 255).astype('uint8')
                if not cv2.imwrite(str(cache/f'fg-{n:03d}.png'), cv2.cvtColor(pixels, cv2.COLOR_RGBA2BGRA)):
                    raise OSError('Could not cache the matte')
    finally:
        video.release()


def subject(cache, frame):
    # Match the changing scale, roll and drift of the source camera to
    # the fixed floor under the athlete, leaving the shoulder motion intact.
    image = cv2.imread(str(cache/f'fg-{frame:03d}.png'), cv2.IMREAD_UNCHANGED)
    t = (frame - FIRST) / LENGTH
    scale = .62 * (1 + .011*cos(2*pi*(frame-OPENING)/LENGTH))
    matrix = np.float32([
        [1 + .02571*t, .01182*t, 12.01*t - 690],
        [-.01182*t, 1 + .02571*t, -62.096*t]])
    matrix *= scale
    drift = .5 - .5*cos(2*pi*t)
    matrix[:, 2] += (830 - 12*drift, 41 - 14*drift)
    return cv2.warpAffine(image, matrix, SIZE, flags=cv2.INTER_LINEAR)


def pose(cache, frame):
    # Correct the residual movement of the head at the overhead pass. Use a
    # single exposure per frame, including the fingers crossing the sky.
    offset = (frame - FIRST + 4) % LENGTH - 4
    primary = subject(cache, frame)
    if abs(offset) >= 4:
        return primary
    match = subject(cache, frame - LENGTH if offset < 0 else frame + LENGTH)

    def guide(pixels):
        gray = cv2.cvtColor(pixels, cv2.COLOR_BGRA2GRAY)
        return np.where(pixels[:,:,3] > 140, gray, 240).astype('uint8')

    roi = np.s_[160:476, 610:1030]
    flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    motion = flow.calc(guide(primary[roi]), guide(match[roi]), None)
    y,x = np.indices(motion.shape[:2],dtype=np.float32)
    weight = .25*(1+cos(pi*offset/4))*np.clip((135-abs(y-123))/52,0,1)
    grid = np.stack((x,y),axis=2) - motion*weight[:,:,None]
    primary[roi] = cv2.remap(primary[roi], grid, None, cv2.INTER_LINEAR)
    return primary


def composite(background, person, phase):
    # Warm the rim near the silhouette with reflected light from the room.
    base = cv2.GaussianBlur(background,(0,0),1.85).astype(np.float32)/255
    alpha = np.clip((person[:,:,3].astype(np.float32)-36)/207,0,1)
    alpha = cv2.GaussianBlur(alpha,(0,0),.65)
    edge = np.maximum(0,alpha-cv2.GaussianBlur(alpha,(0,0),4.2))
    figure = person[:,:,:3].astype(np.float32)/255
    figure = np.power(figure,.78)*np.float32([.90,.98,1.12])
    edge_light = cv2.GaussianBlur(base, (0,0), 8)**2 * edge[:,:,None]
    figure += .6*edge_light
    result = base + (figure-base)*alpha[:,:,None]
    # A passing arm shades the lens just as it crosses the sun.
    y,x = np.ogrid[:SIZE[1],:SIZE[0]]
    sun_x = 650 + 23*sin(phase)
    halo = np.exp(-((x-sun_x)**2+(y-229)**2)/(2*106**2)).astype(np.float32)
    result += halo[:,:,None]*np.float32([.019,.046,.105])*(1-alpha[212:246,int(sun_x)-17:int(sun_x)+17].mean())
    r2=((x-675)/675)**2+((y-257)/570)**2
    result *= (1-.24*r2)[:,:,None].astype(np.float32)
    return np.clip((result-.034)*266+.5,0,255).astype('uint8')


def export(folder, cache):
    movie = folder/'desk-break.mp4'
    ffmpeg = ['ffmpeg','-v','error','-nostdin','-y']
    args = ffmpeg + [
        '-f','rawvideo','-vcodec','rawvideo','-s',f'{SIZE[0]}x{SIZE[1]}','-pix_fmt','bgr24',
        '-r','24','-i','-','-an','-vf','scale=out_color_matrix=bt709,format=yuv420p',
        '-c:v','libx264','-preset','slow','-crf','16','-g','60','-profile:v','high',
        '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
        '-movflags','+faststart',str(movie)]
    with sp.Popen(args,stdin=sp.PIPE) as proc:
        for i in range(LENGTH):
            plate = cv2.imread(str(folder/'frames'/f'studio-{i+1:04d}.png'))
            if plate is None or plate.shape[:2] != SIZE[::-1]:
                raise ValueError(f'Missing or incorrectly sized Blender frame {i+1}')
            actor = pose(cache,FIRST+(OPENING-FIRST+i)%LENGTH)
            proc.stdin.write(composite(plate,actor,2*pi*i/LENGTH).tobytes())
    if proc.returncode:
        raise RuntimeError('Failed to encode the scene')
    sp.run(ffmpeg+['-i',str(movie),'-frames:v','1','-c:v','libwebp','-quality','94',
                   str(movie.with_suffix('.webp'))], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, help='Blender coast render directory')
    parser.add_argument('source', type=Path, help='Pexels 10042945, 1080p')
    parser.add_argument('model', type=Path, help='RVM MobileNetV3 FP32')
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        matte(args.source, args.model, Path(tmp))
        export(args.folder,Path(tmp))
