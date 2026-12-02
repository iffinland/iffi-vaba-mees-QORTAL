import { validateCoverFile } from '../../utils/thumbnailImage';
import { useEffect, useMemo, useState } from 'react';
import { FaTimes } from 'react-icons/fa';
import CrossPublishPanel from '../common/CrossPublishPanel';
import RichTextEditor from '../common/RichTextEditor';
import { estimateCrossPublishLink, previewCrossPublish } from '../../services/crossPublishService';
import {
  crossPublishProblem, emptyCrossPublishSelections, hasCrossPublishSelection, qtubeUnavailableReason,
  subwireUnavailableReason,
} from '../../utils/crossPublish/plan';
import VideoFramePicker from './VideoFramePicker';
import styles from './VideoPublishModal.module.css';

const initialForm = {
  title: '',
  performer: '',
  descriptionHtml: '',
  playlist: '',
  newPlaylist: '',
  publishedDate: '',
  sourceType: 'qtube',
  sourceUrl: '',
  thumbnailFile: null,
  thumbnailSource: '',
  videoFile: null,
  videoDuration: 0,
  crossPublish: emptyCrossPublishSelections(),
  quitterText: '',
};

const toEditForm = (video) => ({
  title: video?.title || '',
  performer: video?.performer || '',
  descriptionHtml: video?.descriptionHtml || '',
  playlist: video?.playlist || '',
  newPlaylist: '',
  publishedDate: video?.publishedDate || '',
  sourceType: video?.sourceType || 'qtube',
  sourceUrl: video?.sourceUrl || '',
  // Edit mode keeps the current thumbnail unless a new image or frame is chosen.
  thumbnailFile: null,
  thumbnailSource: '',
  videoFile: null,
  videoDuration: 0,
  crossPublish: emptyCrossPublishSelections(),
  quitterText: '',
});

// A frame thumbnail belongs to the selected video file, so it is dropped with that file.
const withoutFrameThumbnail = (form) => (form.thumbnailSource === 'frame'
  ? { ...form, thumbnailFile: null, thumbnailSource: '' }
  : form);

function VideoPublishModal({
  crossPublishName = '',
  editVideo,
  isOpen,
  isPublishing,
  onClose,
  onPublish,
  playlists,
}) {
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [thumbnailInputKey, setThumbnailInputKey] = useState(0);
  const isEditMode = Boolean(editVideo);

  const playlistOptions = useMemo(() => Array.from(new Set(playlists.filter(Boolean))), [playlists]);

  useEffect(() => {
    if (!isOpen) return;
    // Start from the defaults so every field has a defined value and every input stays controlled.
    setForm({ ...initialForm, ...(editVideo ? toEditForm(editVideo) : {}) });
    setError('');
  }, [editVideo, isOpen]);

  if (!isOpen) return null;

  const updateField = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const updateSourceType = (sourceType) => {
    setForm((current) => {
      const next = {
        ...current,
        sourceType,
        sourceUrl: sourceType === 'upload' ? '' : current.sourceUrl,
        videoFile: sourceType === 'upload' ? current.videoFile : null,
      };
      return next.videoFile ? next : withoutFrameThumbnail(next);
    });
  };

  const updateVideoFile = (videoFile) => {
    setForm((current) => ({ ...withoutFrameThumbnail(current), videoFile, videoDuration: 0 }));
  };

  // Q-Tube can only list a video uploaded from this site in a container it plays.
  const qtubeFilename = form.videoFile?.name
    || (isEditMode && form.sourceType === 'upload' ? editVideo?.qdnVideo?.filename || '' : '');
  const qtubeUnavailable = qtubeUnavailableReason({
    title: form.title, sourceType: form.sourceType, filename: qtubeFilename,
  });
  const subwireUnavailable = subwireUnavailableReason({
    kind: 'video', title: form.title, sourceType: form.sourceType, filename: qtubeFilename,
  });
  const unavailable = { qtube: qtubeUnavailable, subwire: subwireUnavailable };
  // Unavailable destinations stay off, even if they were ticked before the source changed.
  const activeSelections = Object.fromEntries(
    Object.entries(form.crossPublish).map(([destination, selected]) => [destination, selected && !unavailable[destination]]),
  );
  const crossPublishLink = estimateCrossPublishLink('video', editVideo?.identifier);

  const updateCrossPublish = ({ selections, quitterText }) => {
    setForm((current) => ({
      ...current,
      ...(selections ? { crossPublish: selections } : {}),
      ...(quitterText !== undefined ? { quitterText } : {}),
    }));
  };

  const previewItem = () => ({
    identifier: editVideo?.identifier || 'new-video-identifier-assigned-at-publish',
    title: form.title,
    descriptionHtml: form.descriptionHtml,
    created: editVideo?.created,
    qdnThumbnail: editVideo?.qdnThumbnail || null,
    qdnVideo: qtubeFilename ? {
      service: 'VIDEO',
      name: crossPublishName,
      identifier: editVideo?.qdnVideo?.identifier || editVideo?.identifier || 'new-video-identifier-assigned-at-publish',
      filename: qtubeFilename,
    } : null,
  });

  const updateThumbnailFile = (thumbnailFile) => {
    setForm((current) => ({ ...current, thumbnailFile, thumbnailSource: thumbnailFile ? 'file' : '' }));
  };

  const selectFrameThumbnail = (frameFile) => {
    setForm((current) => ({ ...current, thumbnailFile: frameFile, thumbnailSource: 'frame' }));
    // Clear the manual file input so only one thumbnail choice is active.
    setThumbnailInputKey((key) => key + 1);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    const crossPublish = crossPublishName ? activeSelections : emptyCrossPublishSelections();
    if (hasCrossPublishSelection(crossPublish)) {
      const problem = crossPublishProblem({
        kind: 'video',
        selections: crossPublish,
        quitterText: form.quitterText,
        link: crossPublishLink,
        qtube: { title: form.title, sourceType: form.sourceType, filename: qtubeFilename },
        subwire: { title: form.title, sourceType: form.sourceType, filename: qtubeFilename },
      });
      if (problem) {
        setError(problem);
        return;
      }
    }

    try {
      if (form.thumbnailFile) validateCoverFile(form.thumbnailFile);
      const { thumbnailSource: _thumbnailSource, ...publishForm } = form;
      await onPublish({
        ...publishForm,
        crossPublish,
        playlist: form.newPlaylist.trim() || form.playlist,
      });
      if (!isEditMode) {
        setForm(initialForm);
      }
      onClose();
    } catch (err) {
      setError(err?.message || 'Unable to publish video.');
    }
  };

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true">
      <div className={styles.modal}>
        <div className={styles.header}>
          <h2>{isEditMode ? 'Edit video' : 'Publish video'}</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <FaTimes />
          </button>
        </div>

        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.sourceTabs}>
            {[
              ['qtube', 'Q-Tube link'],
              ['bridge', 'Qortal video bridge'],
              ['upload', 'Upload file'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={form.sourceType === value ? styles.activeSource : ''}
                onClick={() => updateSourceType(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className={styles.sourceHint}>
            All fields are optional. Playback needs an uploaded video file or a working
            QDN video link.
          </p>

          {/* Separate keys: the text and file inputs share a position, and React must not reuse one
              element for both, or it switches between controlled and uncontrolled. */}
          {form.sourceType === 'upload' ? (
            <label key="video-file">
              Video file
              <input
                type="file"
                accept="video/*"
                onChange={(event) => updateVideoFile(event.target.files?.[0] || null)}
              />
              {isEditMode && (
                <span className={styles.fieldHint}>
                  Leave empty to keep the current uploaded video.
                </span>
              )}
            </label>
          ) : (
            <label key="video-link">
              {form.sourceType === 'bridge' ? 'Qortal video bridge QDN URI' : 'Video link'}
              <input
                type="text"
                value={form.sourceUrl ?? ''}
                onChange={(event) => updateField('sourceUrl', event.target.value)}
                placeholder={
                  form.sourceType === 'bridge'
                    ? 'Paste qortal://VIDEO/Qortal-Video-Bridge/video-identifier'
                    : 'Paste a Q-Tube video link'
                }
              />
            </label>
          )}

          {form.sourceType === 'upload' && (
            <VideoFramePicker
              file={form.videoFile}
              isSelected={form.thumbnailSource === 'frame'}
              onFrame={selectFrameThumbnail}
              onDuration={(videoDuration) => updateField('videoDuration', videoDuration)}
              disabled={isPublishing}
            />
          )}

          <div className={styles.grid}>
            <label>
              {form.sourceType === 'upload' && form.videoFile ? 'Or upload a thumbnail image' : 'Thumbnail image'}
              <input
                key={thumbnailInputKey}
                type="file"
                accept="image/*"
                onChange={(event) => updateThumbnailFile(event.target.files?.[0] || null)}
              />
              {isEditMode && (
                <span className={styles.fieldHint}>
                  Leave empty to keep the current thumbnail.
                </span>
              )}
              <span className={styles.fieldHint}>
                Image file only. Maximum upload size: 5 MB.
              </span>
              {form.sourceType === 'upload' ? (
                !form.videoFile && (
                  <span className={styles.fieldHint}>
                    Select a video file to pick a thumbnail from one of its frames.
                  </span>
                )
              ) : (
                <span className={styles.fieldHint}>
                  Frame selection works only for uploaded video files. The browser cannot read
                  frames from Q-Tube or bridge videos, so upload a thumbnail image here.
                </span>
              )}
            </label>
            <label>
              Published date
              <input
                type="date"
                value={form.publishedDate}
                onChange={(event) => updateField('publishedDate', event.target.value)}
              />
            </label>
          </div>

          <div className={styles.grid}>
            <label>
              Title
              <input
                type="text"
                value={form.title}
                onChange={(event) => updateField('title', event.target.value)}
                placeholder="Video title"
              />
            </label>
            <label>
              Performer
              <input
                type="text"
                value={form.performer}
                onChange={(event) => updateField('performer', event.target.value)}
                placeholder="Performer or creator"
              />
            </label>
          </div>

          <div className={styles.grid}>
            <label>
              Playlist
              <select value={form.playlist} onChange={(event) => updateField('playlist', event.target.value)}>
                <option value="">No playlist</option>
                {playlistOptions.map((playlist) => (
                  <option key={playlist} value={playlist}>
                    {playlist}
                  </option>
                ))}
              </select>
            </label>
            <label>
              New playlist
              <input
                type="text"
                value={form.newPlaylist}
                onChange={(event) => updateField('newPlaylist', event.target.value)}
                placeholder="Create a playlist"
              />
            </label>
          </div>

          <div className={styles.fieldGroup}>
            <span>Description</span>
            <RichTextEditor
              value={form.descriptionHtml}
              enhanced
              disabled={isPublishing}
              onChange={(value, attachments) => setForm((current) => ({ ...current, descriptionHtml: value, attachments }))}
              placeholder="Add notes, links, or context"
            />
          </div>

          {crossPublishName && (
            <CrossPublishPanel
              kind="video"
              title={form.title}
              selections={activeSelections}
              quitterText={form.quitterText}
              link={crossPublishLink}
              unavailable={unavailable}
              disabled={isPublishing}
              onChange={updateCrossPublish}
              onPreview={() => previewCrossPublish({
                kind: 'video', item: previewItem(), form, authorName: crossPublishName, isEdit: isEditMode,
              })}
            />
          )}

          {error && <p className={styles.error}>{error}</p>}

          <div className={styles.actions}>
            <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={isPublishing}>
              Cancel
            </button>
            <button type="submit" className={styles.primaryButton} disabled={isPublishing}>
              {isPublishing ? 'Saving...' : isEditMode ? 'Save changes' : 'Publish'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default VideoPublishModal;
