import { useEffect, useId, useRef, useState } from 'react';
import {
  captureVideoFrameJpeg, clampFrameTime, getFrameSliderRange, getInitialFrameTime,
} from '../../utils/videoFrame';
import styles from './VideoPublishModal.module.css';

const formatTime = (seconds) => {
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
};

const waitForSeek = (video) => (video.seeking
  ? new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }))
  : Promise.resolve());

// Lets the owner pick a thumbnail from a frame of a local video file. Only local files work:
// frames of videos from another origin (Q-Tube, bridge) cannot be read from a canvas.
function VideoFramePicker({ file, isSelected, onFrame, onDuration, disabled }) {
  const videoRef = useRef(null);
  const sliderId = useId();
  const [videoUrl, setVideoUrl] = useState('');
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [chosenUrl, setChosenUrl] = useState('');
  const [error, setError] = useState('');
  const [isCapturing, setIsCapturing] = useState(false);

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    setDuration(0);
    setTime(0);
    setError('');
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => { if (chosenUrl) URL.revokeObjectURL(chosenUrl); }, [chosenUrl]);

  useEffect(() => {
    if (!isSelected) setChosenUrl('');
  }, [isSelected]);

  const range = getFrameSliderRange(duration);

  const handleMetadata = () => {
    const video = videoRef.current;
    setDuration(video.duration);
    onDuration?.(Number.isFinite(video.duration) ? video.duration : 0);
    const start = getInitialFrameTime(video.duration);
    video.currentTime = start;
    setTime(start);
  };

  const seek = (value) => {
    const next = clampFrameTime(value, duration);
    setTime(next);
    if (videoRef.current) videoRef.current.currentTime = next;
  };

  const captureFrame = async () => {
    setError('');
    setIsCapturing(true);
    try {
      const video = videoRef.current;
      await waitForSeek(video);
      const frame = await captureVideoFrameJpeg(video);
      setChosenUrl(URL.createObjectURL(frame));
      onFrame(frame);
    } catch (failure) {
      setError(failure?.message || 'The video frame could not be captured.');
    } finally {
      setIsCapturing(false);
    }
  };

  if (!file) return null;

  return (
    <div className={styles.framePicker}>
      <span className={styles.framePickerTitle}>Thumbnail from a video frame</span>
      <video
        ref={videoRef}
        className={styles.framePreview}
        src={videoUrl || undefined}
        muted
        playsInline
        preload="auto"
        onLoadedMetadata={handleMetadata}
        onError={() => setError('This video cannot be previewed here. Upload a thumbnail image instead.')}
        aria-label="Frame preview"
      />
      <label htmlFor={sliderId} className={styles.frameSliderLabel}>
        Frame position: {formatTime(time)} / {formatTime(range.max)}
      </label>
      <input
        id={sliderId}
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={time}
        disabled={disabled || range.disabled}
        onChange={(event) => seek(event.target.value)}
      />
      <div className={styles.frameActions}>
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={disabled || range.disabled || isCapturing}
          onClick={captureFrame}
        >
          {isCapturing ? 'Capturing...' : 'Use this frame as thumbnail'}
        </button>
        {isSelected && chosenUrl && (
          <span className={styles.frameChosen}>
            <img src={chosenUrl} alt="Chosen thumbnail frame" />
            Selected as thumbnail
          </span>
        )}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}

export default VideoFramePicker;
