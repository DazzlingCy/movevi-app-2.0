# 改善久坐 · 窗边伸展

当前首页和抽屉共用同一幅居家办公场景。Three.js 把原图投射到带骨骼的立体浮雕上，分别控制腰背、肩颈和双臂。双手共用一个关节。窗外光影和相机运动与人物同步，每 8 秒循环一次。页面只加载 1344 × 850、30 fps 的静音短片或同构图的首帧封面。

原图为生成的 1672 × 941 PNG，文件名为 `exec-102c0000-4393-41ab-9445-5ad852952dbc.png`。没有原图时可用 `public/images/run-scenes/mode-covers/desk-break.webp` 预览，清晰度会降低。轮廓和镜头坐标基于此构图。

在项目根目录执行以下命令。需要本地 Chrome、Playwright、FFmpeg 和项目的 Node 依赖。Playwright 可通过 `NODE_PATH` 指向外部安装目录。

```sh
node scripts/desk_break_3d/render-office.mjs office.png output/office --samples
node scripts/desk_break_3d/render-office.mjs office.png output/office
```

检查 4 张样帧和循环效果后，一起更新 `public/video/run-scenes` 中的 `desk-break.mp4` 和 `desk-break.webp`。

## 存档版本 · 海边晨光

旧版使用 1200 × 600 的静音循环视频。打开 `exports/Coast.blend` 可以修改书桌、海面、远山、窗帘、灯光和镜头。人物来自 Los Muertos Crew 的 [Woman doing Stretching on Beach](https://www.pexels.com/video/woman-doing-stretching-on-beach-10042945/)，在渲染之后合成。移动端只需播放成片。

视频以 24 fps 播放 123 帧。使用原片第 150 至 272 帧的两轮正向绕肩动作，从第 187 帧的开肩姿势开始。在头顶交接动作的前后，用相邻周期的光流校正头部位置，每帧保留一次曝光。

### 重新生成海边场景

在项目根目录使用 Blender 4.5、FFmpeg 8 和 Python 3.12。将 [1080p 原片](https://videos.pexels.com/video-files/10042945/10042945-hd_1920_1080_24fps.mp4) 存为 `output/coast/athlete.mp4`。从 [Robust Video Matting 发行页](https://github.com/PeterL1n/RobustVideoMatting/releases/tag/v1.0.0) 下载 `rvm_mobilenetv3_fp32.onnx` 放在同一目录。

```sh
python -m pip install numpy==2.2.6 onnxruntime==1.22.1 opencv-python-headless==4.12.0.88
blender -b --factory-startup --python-exit-code 1 -P scripts/desk_break_3d/studio.py -- output/coast coast
python scripts/desk_break_3d/coast_film.py output/coast output/coast/athlete.mp4 output/coast/rvm_mobilenetv3_fp32.onnx
```

检查 `output/coast` 中的 `desk-break.mp4` 和首帧封面 `desk-break.webp`，将二者一起复制到 `public/video/run-scenes`。渲染时生成的 `Coast.blend` 可单独备份至 `exports`。

## 存档版本 · 城市夕阳

用 Blender 4.5 打开 `exports/DeskRoom.blend` 可以编辑旧版房间、窗帘、灯光和镜头。窗外的[多伦多城市照片](https://images.unsplash.com/photo-1517935706615-2717063c2225)已打包进工程。

动画以 24 fps 播放 180 帧。人物取自 Ketut Subiyanto 拍摄的 [Woman Stretching Outdoor](https://www.pexels.com/video/woman-stretching-outdoor-4449934/)，使用原视频的第 237 至 327 帧（从 0 计数），再按反向顺序回到起始姿态。去掉回程两端的重复帧，保持窗帘和镜头独立运动。

在项目根目录执行。准备 Blender 4.5、FFmpeg 8、Python 3.12 和以下两个文件，放到 `output/desk-break`。

- 将上述 Pexels 视频的 1920 × 1080、25 fps 版本保存为 `4449934-hd.mp4`。抠像范围和时间点按这个版本设置。
- 从 [Robust Video Matting 发行页](https://github.com/PeterL1n/RobustVideoMatting/releases/tag/v1.0.0) 下载 `rvm_mobilenetv3_fp32.onnx`。

```sh
python -m pip install numpy==2.3.5 onnxruntime==1.22.1
blender -b --factory-startup --python-exit-code 1 -P scripts/desk_break_3d/studio.py -- output/desk-break plate
python scripts/desk_break_3d/composite.py output/desk-break output/desk-break/4449934-hd.mp4 output/desk-break/rvm_mobilenetv3_fp32.onnx
```

原版全 3D 人物仍保存在 `exports/DeskBreak.blend`，可用 `studio.py` 的 `render` 模式在独立目录重新渲染。
