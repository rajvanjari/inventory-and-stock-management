export default function LoadingWorkspace() {
  return <div className="workspace-loading" role="status" aria-label="Loading workspace content">
    <div className="skeleton-heading" aria-hidden="true" /><div className="surface skeleton-content" aria-hidden="true" />
  </div>;
}
