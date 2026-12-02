import { useId, useState } from 'react';
import { CROSS_PUBLISH_DESTINATIONS } from '../../utils/crossPublish/plan';
import { defaultQuitterTemplate, fillQuitterTemplate, QUITTER_LINK_PLACEHOLDER, QUITTER_TEXT_LIMIT } from '../../utils/crossPublish/quitter';
import styles from './CrossPublishPanel.module.css';

const DESCRIPTIONS = {
  qtube: 'List this video on Q-Tube. Q-Tube gets a metadata entry that points at the video already '
    + 'uploaded here, so the video is not uploaded twice. The chosen thumbnail is used as the cover.',
  quitter: 'Post one short public announcement on Quitter (also shown in TorQ) that links here. '
    + 'It is posted once and not repeated when you edit.',
};

// Owner-only, opt-in cross-publish choices shown inside a publish form.
function CrossPublishPanel({
  kind, title, selections, quitterText, link, qtubeUnavailable = '', disabled, onChange, onPreview,
}) {
  const id = useId();
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [isPreviewing, setIsPreviewing] = useState(false);
  const destinations = CROSS_PUBLISH_DESTINATIONS[kind] || [];
  const quitterLength = fillQuitterTemplate(quitterText, link).length;

  const toggle = (destination, checked) => {
    setPreview(null);
    const next = { selections: { ...selections, [destination]: checked } };
    if (destination === 'quitter' && checked && !quitterText.trim()) {
      next.quitterText = defaultQuitterTemplate({ kind, title });
    }
    onChange(next);
  };

  const showPreview = async () => {
    setPreviewError('');
    setIsPreviewing(true);
    try {
      setPreview(await onPreview());
    } catch (error) {
      setPreview(null);
      setPreviewError(error?.message || 'The preview could not be built.');
    } finally {
      setIsPreviewing(false);
    }
  };

  return (
    <fieldset className={styles.panel} disabled={disabled}>
      <legend>Also publish to other Qortal apps</legend>
      <p className={styles.hint}>Optional. Nothing is posted to another app unless you tick it here.</p>

      {destinations.map((destination) => {
        const unavailable = destination === 'qtube' ? qtubeUnavailable : '';
        return (
          <div key={destination}>
            <label className={styles.checkRow}>
              <input
                type="checkbox"
                checked={Boolean(selections[destination]) && !unavailable}
                disabled={Boolean(unavailable)}
                onChange={(event) => toggle(destination, event.target.checked)}
              />
              <span>
                <strong>{destination === 'qtube' ? 'Q-Tube' : 'Quitter'}</strong>
                {' '}
                {DESCRIPTIONS[destination]}
              </span>
            </label>
            {unavailable && <p className={styles.hint}>{unavailable}</p>}
          </div>
        );
      })}

      {selections.quitter && (
        <label className={styles.textLabel} htmlFor={`${id}-quitter`}>
          Quitter announcement
          <textarea
            id={`${id}-quitter`}
            rows={4}
            value={quitterText}
            aria-describedby={`${id}-quitter-count`}
            onChange={(event) => { setPreview(null); onChange({ quitterText: event.target.value }); }}
          />
          <span id={`${id}-quitter-count`} className={quitterLength > QUITTER_TEXT_LIMIT ? styles.over : styles.hint}>
            {quitterLength} / {QUITTER_TEXT_LIMIT} characters with the link. {QUITTER_LINK_PLACEHOLDER} becomes the link.
          </span>
        </label>
      )}

      {(selections.qtube || selections.quitter) && onPreview && (
        <div className={styles.preview}>
          <button type="button" className={styles.previewButton} onClick={showPreview} disabled={isPreviewing}>
            {isPreviewing ? 'Building preview...' : 'Preview cross-publish payloads'}
          </button>
          {previewError && <p className={styles.over} role="alert">{previewError}</p>}
          {preview && (
            <pre className={styles.previewJson} aria-label="Cross-publish payload preview">
              {JSON.stringify(preview, null, 2)}
            </pre>
          )}
        </div>
      )}
    </fieldset>
  );
}

export default CrossPublishPanel;
