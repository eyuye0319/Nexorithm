// Evidence selection with client-side checks (server re-validates by magic bytes) and an optional
// voice note recorded locally with MediaRecorder. Nothing is uploaded until the report is submitted.
import { useRef, useState } from 'react';
import { Paperclip, Mic, Square, Trash2, FileAudio, FileImage, FileText } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { Alert, Button } from './ui.jsx';

export const MAX_MB = 15;
export const MAX_FILES = 6;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/aac'];

function iconFor(type) {
  if (type.startsWith('image/')) return FileImage;
  if (type.startsWith('audio/')) return FileAudio;
  return FileText;
}

/** Shared evidence logic: client-side checks, file input and local voice-note recording. */
export function useEvidence(files, setFiles) {
  const { t } = useI18n();
  const inputRef = useRef(null);
  const recRef = useRef(null);
  const [error, setError] = useState('');
  const [recording, setRecording] = useState(false);

  const add = (list) => {
    setError('');
    const next = [...files];
    for (const f of list) {
      if (next.length >= MAX_FILES) { setError(t('report.tooManyFiles', { count: MAX_FILES })); break; }
      if (f.size > MAX_MB * 1024 * 1024) { setError(t('report.fileTooLarge', { name: f.name, mb: MAX_MB })); continue; }
      if (f.type && !ALLOWED.includes(f.type)) { setError(t('report.fileTypeNotAllowed', { name: f.name })); continue; }
      next.push(f);
    }
    setFiles(next);
  };

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError(t('report.micDenied')); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const type = (rec.mimeType || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') ? 'm4a' : 'webm';
        const blob = new Blob(chunks, { type });
        add([new File([blob], `${t('report.voiceNote')}-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.${ext}`, { type })]);
      };
      rec.start();
      recRef.current = rec;
      setRecording(true);
    } catch {
      setError(t('report.micDenied'));
    }
  };
  const stopRecording = () => { recRef.current?.stop(); setRecording(false); };

  const fileInput = <input ref={inputRef} type="file" multiple hidden accept={ALLOWED.join(',')} onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />;
  return { add, error, recording, startRecording, stopRecording, openPicker: () => inputRef.current?.click(), fileInput, full: files.length >= MAX_FILES };
}

/** Compact list of chosen files with a remove button. */
export function EvidenceList({ files, setFiles }) {
  const { t } = useI18n();
  if (!files.length) return null;
  return (
    <ul className="divide-y divide-lilac rounded-xl border border-lilac bg-white">
      {files.map((f, i) => {
        const Icon = iconFor(f.type || '');
        return (
          <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-3 py-2.5 text-sm">
            <Icon className="h-5 w-5 shrink-0 text-brand" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            <span className="shrink-0 text-xs text-muted">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
            <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-danger" aria-label={`${t('report.remove')} ${f.name}`}>
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function EvidencePicker({ files, setFiles }) {
  const { t } = useI18n();
  const { error, recording, startRecording, stopRecording, openPicker, fileInput } = useEvidence(files, setFiles);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('report.evidenceIntro')}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={openPicker} disabled={files.length >= MAX_FILES}>
          <Paperclip className="h-4 w-4" aria-hidden />{t('report.addFiles')}
        </Button>
        {!recording ? (
          <Button type="button" variant="secondary" onClick={startRecording} disabled={files.length >= MAX_FILES}><Mic className="h-4 w-4" aria-hidden />{t('report.recordAudio')}</Button>
        ) : (
          <Button type="button" variant="danger" onClick={stopRecording}><Square className="h-4 w-4" aria-hidden />{t('report.stopRecording')}</Button>
        )}
        {recording && <span className="inline-flex items-center gap-2 text-sm font-medium text-danger" role="status"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />{t('report.recording')}</span>}
        {fileInput}
      </div>
      <p className="text-xs text-muted">{t('report.allowedTypes', { mb: MAX_MB, count: MAX_FILES })}</p>
      {error && <Alert tone="warning">{error}</Alert>}
      <EvidenceList files={files} setFiles={setFiles} />
    </div>
  );
}
