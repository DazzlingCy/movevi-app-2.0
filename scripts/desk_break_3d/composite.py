"""Composite the desk-break shot offline. See README.md for inputs."""
import argparse
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory

import numpy as np
import onnxruntime as ort


def extract_motion(source, model, output):
    # Decode 21 frames of pre-roll to warm up the recurrent matting model.
    width, height = 1152, 1080
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    session = ort.InferenceSession(str(model), options, providers=['CPUExecutionProvider'])
    memory = [np.zeros((1, 1, 1, 1), np.float32) for _ in range(4)]
    scale = np.array([480 / height], np.float32)
    names = ('src', 'r1i', 'r2i', 'r3i', 'r4i', 'downsample_ratio')
    cmd = ['ffmpeg', '-v', 'error', '-nostdin', '-y']
    decode = cmd + [
        '-ss', str(216 / 25), '-i', str(source), '-an', '-frames:v', '112',
        '-vf', f'crop={width}:{height}:384:0', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-',
    ]
    encode = cmd + [
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{width}x{height}', '-r', '25', '-i', '-',
        '-c:v', 'ffv1', '-level', '3', '-pix_fmt', 'bgra', str(output),
    ]
    with (sp.Popen(decode, stdout=sp.PIPE) as read, sp.Popen(encode, stdin=sp.PIPE) as write):
        for frame in range(112):
            raw = read.stdout.read(width * height * 3)
            if len(raw) != width * height * 3:
                raise RuntimeError(f'Missing source frame {frame + 216}')
            rgb = np.frombuffer(raw, np.uint8).reshape(height, width, 3)
            src = np.ascontiguousarray(rgb.transpose(2, 0, 1)[None], np.float32) / 255
            fg, alpha, *memory = session.run(None, dict(zip(names, (src, *memory, scale))))
            rgba = np.concatenate((fg, alpha), axis=1)[0].transpose(1, 2, 0)
            write.stdin.write(np.clip(rgba * 255 + .5, 0, 255).astype('uint8').tobytes())
    if write.returncode or read.returncode:
        raise RuntimeError('Could not isolate the moving subject')


# Omit both end poses on the return trip. The camera continues forward.
# Suppress residual green between the arms, then feather the edge in backlight.
# Roll off the cheek and ear highlights without darkening the hair rim.
FILTER = """
[0:v]gblur=sigma=2.8,format=gbrp[bg];
[1:v]trim=start_frame=21:end_frame=112,scale=608:570:flags=lanczos,format=gbrap,
split[go][return];
[return]trim=start_frame=1:end_frame=90,reverse,setpts=PTS-STARTPTS[back];
[go]setpts=PTS-STARTPTS[outward];
[outward][back]concat=n=2:v=1:a=0,settb=1/24,setpts=N,
split=2[rgba][mask];
[mask]geq=r='alpha(X,Y)*if(between(Y,195,380),
1-clip((g(X,Y)-r(X,Y)+8)/9,0,1)*clip((g(X,Y)-b(X,Y)-2)/8,0,1)*clip((g(X,Y)-72)/28,0,1),1)':
g='0':
b='0',
extractplanes=r,lut=y='clip((val-143)*2.35,0,255)',erosion=threshold0=125,gblur=sigma=0.76,
split=2[a][b];
[b]gblur=sigma=6.8[rim];
[a][rim]blend=all_expr='min(A,A*(0.76+0.24*B/255))'[alpha];
[rgba]format=gbrp,curves=
r='0/0.04 0.2/0.17 0.5/0.482 0.8/0.80 1/1':
g='0/0.045 0.2/0.159 0.5/0.433 0.8/0.745 1/0.965':
b='0/0.06 0.2/0.16 0.5/0.392 0.8/0.683 1/0.91',
split[native][highs];
[highs]curves=all='0/0 0.53/0.53 0.70/0.665 0.85/0.745 1/0.80'[soft];
[native][soft]blend=all_expr='A+(B-A)*clip((Y-297)/39,0,1)*clip((457-Y)/32,0,1)'[subject];
[subject][alpha]alphamerge[fg];
[bg][fg]overlay=354:30:format=gbrp:shortest=1,scale=out_color_matrix=bt709,format=yuv444p,vignette=PI/7.8,format=yuv420p[out]
""".replace('\n', '')


def export(folder, motion):
    video = folder / 'desk-break.mp4'
    sp.run([
        'ffmpeg', '-nostdin', '-y', '-v', 'error', '-framerate', '24',
        '-i', str(folder / 'frames' / 'studio-%04d.png'), '-i', str(motion),
        '-filter_complex', FILTER, '-map', '[out]', '-r', '24', '-an',
        '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-g', '60', '-crf', '16',
        '-color_primaries', 'bt709', '-colorspace', 'bt709', '-color_trc', 'bt709',
        '-movflags', '+faststart', str(video),
    ], check=True)
    count = sp.check_output([
        'ffprobe', '-v', 'error', '-show_entries', 'stream=nb_frames', '-of', 'csv=p=0', str(video),
    ])
    if count.strip() != b'180':
        raise RuntimeError('Expected a complete 180-frame loop')
    sp.run([
        'ffmpeg', '-nostdin', '-y', '-v', 'error', '-i', str(video), '-frames:v', '1',
        '-c:v', 'libwebp', '-quality', '94', str(video.with_suffix('.webp')),
    ], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, help='Blender plate output directory')
    parser.add_argument('source', type=Path, help='Pexels 4449934 in 1920×1080 at 25 fps')
    parser.add_argument('model', type=Path, help='RVM MobileNetV3 FP32 ONNX file')
    args = parser.parse_args()
    with TemporaryDirectory() as temp:
        take = Path(temp) / 'matte.mkv'
        extract_motion(args.source, args.model, take)
        export(args.folder, take)
