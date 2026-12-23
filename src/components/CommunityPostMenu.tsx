import { useState } from 'react';
import { Check, Ellipsis, Flag } from 'lucide-react';
import { REPORT_REASONS, type ReportReason } from '../journey/community';
import Modal from './journey/Modal';
import styles from './CommunityView.module.css';

interface Props {
  reported: boolean;
  onReport: (reason: ReportReason) => Promise<void>;
}

export default function CommunityPostMenu({ reported, onReport }: Props) {
  const [step, setStep] = useState<'menu' | 'report' | null>(null);
  const [reason, setReason] = useState<ReportReason>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function close() {
    setStep(null);
    setReason(undefined);
    setError('');
  }

  async function submit() {
    if (!reason || saving || reported) return;
    setSaving(true);
    try {
      await onReport(reason);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : '举报失败，请重试');
    } finally { setSaving(false); }
  }

  return <>
    <button type="button" aria-label="更多操作" aria-haspopup="dialog" aria-expanded={!!step}
      onClick={() => setStep('menu')}><Ellipsis fill="currentColor" /></button>
    {step === 'menu' && <Modal labelId="post-options" onClose={close}
      backdropClassName={styles.menuBackdrop} className={styles.menu}>
      <span id="post-options" className="sr-only">帖子操作</span>
      <button type="button" disabled={reported} onClick={() => setStep('report')}>
        {reported ? <>已举报<Check size={18} /></> : <>举报<Flag size={18} /></>}
      </button>
      {reported && <button type="button" onClick={close}>关闭</button>}
    </Modal>}
    {step === 'report' && <Modal labelId="report-title" onClose={saving ? undefined : close}
      backdropClassName={styles.reportBackdrop} className={styles.reportSheet}>
      <div className={styles.choices}>
        <h2 id="report-title">举报原因</h2>
        {REPORT_REASONS.map(value => <label key={value}>
          <input type="radio" name="report-reason" checked={value === reason}
            disabled={saving} onChange={() => setReason(value)} />
          {value}
          {value === reason && <Check size={20} aria-hidden="true" />}
        </label>)}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button type="button" disabled={!reason || saving || reported} onClick={submit}>
          {saving ? '提交中' : '提交举报'}
        </button>
      </div>
      <button type="button" disabled={saving} onClick={close}>取消</button>
    </Modal>}
  </>;
}
