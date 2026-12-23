import { useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { PHOTO_LIMIT, POST_LIMIT, type CommunityPostExtras } from '../journey/community';
import styles from './CommunityComposer.module.css';

type Props = {
  onClose: () => void;
  onPublish: (text: string, extras: CommunityPostExtras) => Promise<void>;
};

// Re-encode pixels only, without the original file's EXIF or location metadata.
async function encodePhoto(file: File) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error();
    for (const [edge, quality] of [[1280, .85], [1024, .78], [768, .72], [480, .65], [320, .6]]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.startsWith('data:image/jpeg;base64,') && data.length <= PHOTO_LIMIT) return data;
    }
    throw new Error();
  } finally {
    image.close();
  }
}

export default function CommunityComposer({ onClose, onPublish }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string>();
  const [busy, setBusy] = useState<'photo' | 'publish' | null>(null);
  const [error, setError] = useState('');
  const saving = busy === 'publish';

  async function selectPhoto(file: File) {
    setBusy('photo');
    setError('');
    try { setPhoto(await encodePhoto(file)); }
    catch { setError('无法处理这张图片，请换一张重试'); }
    finally { setBusy(null); }
  }

  async function publish() {
    if (!text.trim() || busy) return;
    setBusy('publish');
    setError('');
    try { await onPublish(text.trim(), { photo }); }
    catch (err) { setError(err instanceof Error ? err.message : '发布失败，请重试'); }
    finally { setBusy(null); }
  }

  return <form className={styles.editor} onSubmit={event => { event.preventDefault(); void publish(); }}>
    <header>
      <button className={styles.close} type="button" onClick={onClose} disabled={saving} aria-label="关闭发帖"><X /></button>
      <h1>发帖</h1>
      <button type="submit" className={styles.publish} disabled={!!busy || !text.trim()}>
        <span>{saving ? '发布中' : '发布'}</span>
      </button>
    </header>
    {error && <p role="alert">{error}</p>}
    <div className={styles.fields}>
      <textarea aria-label="帖子内容" placeholder="此刻你想分享…" rows={5} value={text} maxLength={POST_LIMIT}
        required readOnly={saving} onChange={e => { setText(e.target.value); setError(''); }} />
      <span className={styles.count}>{text.length} / {POST_LIMIT}</span>
      <input ref={picker} type="file" accept="image/*" hidden onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void selectPhoto(file);
      }} />
      <div className={styles.attachment}>
        <button className={styles.photo} type="button" aria-label={photo ? '更换图片' : '添加图片'}
          disabled={!!busy} onClick={() => picker.current?.click()}>
          {photo ? <><img src={photo} alt="帖子配图预览" /><span>更换</span></>
            : <><ImagePlus aria-hidden="true" />添加图片</>}
        </button>
        {photo && <button className={styles.remove} type="button" aria-label="移除图片" disabled={!!busy}
          onClick={() => { setPhoto(undefined); setError(''); }}><X size={22} /></button>}
      </div>
      {busy === 'photo' && <p role="status">正在处理图片…</p>}
    </div>
  </form>;
}
