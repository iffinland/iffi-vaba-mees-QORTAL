import { useId, useState } from 'react';
import { CROSS_PUBLISH_DESTINATIONS, CROSS_PUBLISH_LABELS, hasCrossPublishSelection } from '../../utils/crossPublish/plan';
import { defaultQuitterTemplate, fillQuitterTemplate, QUITTER_LINK_PLACEHOLDER, QUITTER_TEXT_LIMIT } from '../../utils/crossPublish/quitter';
import styles from './CrossPublishPanel.module.css';

const DESCRIPTIONS = {
  qtube: 'List this video on Q-Tube. Q-Tube gets a metadata entry that points at the video already '
    + 'uploaded here, so the video is not uploaded twice. The chosen thumbnail is used as the cover.',
  subwire: {
    video: 'Publish this video on Subwire as an episode that plays the video already uploaded here. '
      + 'The chosen thumbnail is the cover; without one a title card is generated.',
    blog: 'Publish this post on Subwire: as an episode when it contains a video attachment, otherwise '
      + 'as an essay. The featured image is the cover; without one a title card is generated.',
  },
  quitter: 'Post one short public announcement on Quitter (also shown in TorQ) that links here. '
    + 'It is posted once and not repeated when you edit.',
};

// Owner-only, opt-in cross-publish choices shown inside a publish form.
function CrossPublishPanel({
  kind, title, selections, quitterText, link, unavailable = {}, disabled, onChange, onPreview,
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
        const reason = unavailable[destination] || '';
        const description = DESCRIPTIONS[destination];
        return (
          <div key={destination}>
            <label className={styles.checkRow}>
              <input
                type="checkbox"
                checked={Boolean(selections[destination]) && !reason}
                disabled={Boolean(reason)}
                onChange={(event) => toggle(destination, event.target.checked)}
              />
              <span>
                <strong>{CROSS_PUBLISH_LABELS[destination]}</strong>
                {' '}
                {typeof description === 'string' ? description : description[kind]}
              </span>
            </label>
            {reason && <p className={styles.hint}>{reason}</p>}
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

      {hasCrossPublishSelection(selections) && onPreview && (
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
