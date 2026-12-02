import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaTimes } from 'react-icons/fa';
import { validateLinkUrl } from '../../utils/richTextLinks';
import styles from './LinkDialog.module.css';

// In-app replacement for window.prompt, which sandboxed Qortal iframes ignore.
function LinkDialog({ initialText = '', onSubmit, onCancel }) {
  const [text, setText] = useState(initialText);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const dialogRef = useRef(null);
  const urlRef = useRef(null);
  const id = useId();

  useEffect(() => { urlRef.current?.focus(); }, []);

  const handleSubmit = (event) => {
    // The dialog is portaled out of the DOM form, but React events still bubble to the
    // surrounding publish form, so stop them here.
    event.preventDefault();
    event.stopPropagation();
    const result = validateLinkUrl(url);
    if (result.error) {
      setError(result.error);
      urlRef.current?.focus();
      return;
    }
    onSubmit({ text, url: result.url });
  };

  const handleKeyDown = (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = dialogRef.current.querySelectorAll('input, button');
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div className={styles.overlay}>
      <div ref={dialogRef} className={styles.modal} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}
        onKeyDown={handleKeyDown}>
        <div className={styles.header}>
          <h2 id={`${id}-title`}>Add link</h2>
          <button type="button" onClick={onCancel} aria-label="Close">
            <FaTimes />
          </button>
        </div>
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <label>
            Text
            <input type="text" value={text} onChange={(event) => setText(event.target.value)}
              placeholder="Optional: the link URL is shown if empty" />
          </label>
          <label>
            URL
            <input ref={urlRef} type="url" inputMode="url" required value={url} placeholder="https://"
              aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `${id}-error` : undefined}
              onChange={(event) => { setUrl(event.target.value); setError(''); }} />
          </label>
          {error && <p id={`${id}-error`} className={styles.error} role="alert">{error}</p>}
          <div className={styles.actions}>
            <button type="button" className={styles.secondaryButton} onClick={onCancel}>Cancel</button>
            <button type="submit" className={styles.primaryButton}>Add link</button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

export default LinkDialog;
