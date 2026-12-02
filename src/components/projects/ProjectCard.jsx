import { FaExternalLinkAlt } from 'react-icons/fa';
import { getDevelopmentStatusLabel, getReleaseStatusLabel } from '../../utils/projectStatus';
import styles from './ProjectCard.module.css';

const truncate = (value = '', max = 220) => {
  if (value.length <= max) return value;
  return `${value.slice(0, max).trim()}...`;
};

function ProjectCard({ onOpenDetail, project }) {
  const handleKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpenDetail(project);
    }
  };

  return (
    <article
      className={styles.card}
      onClick={() => onOpenDetail(project)}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
    >
      <div className={styles.cover}>
        {project.coverUrl ? (
          <img src={project.coverUrl} alt={project.title || 'Project cover'} />
        ) : (
          <div className={styles.coverPlaceholder}>Project</div>
        )}
        <div className={styles.statuses}>
          <span className={`${styles.status} ${styles[`release_${project.releaseStatus}`] || ''}`}>
            {getReleaseStatusLabel(project.releaseStatus)}
          </span>
          <span className={`${styles.status} ${styles[`dev_${project.developmentStatus}`] || ''}`}>
            {getDevelopmentStatusLabel(project.developmentStatus)}
          </span>
        </div>
      </div>

      <div className={styles.body}>
        <h2>{project.title || 'Untitled project'}</h2>
        {project.role && <p className={styles.role}>{project.role}</p>}
        <p>{truncate(project.summary || project.descriptionText || 'No summary added yet.')}</p>
      </div>

      <div className={styles.footer}>
        <span>{project.type === 'collaboration' ? 'Collaboration' : 'Own project'}</span>
        {project.links.length > 0 && (
          <span className={styles.linkHint}>
            <FaExternalLinkAlt />
            {project.links.length}
          </span>
        )}
      </div>
    </article>
  );
}

export default ProjectCard;
