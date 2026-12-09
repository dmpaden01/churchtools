const LABELS = {
  draft: ['Draft', 'is-draft'],
  published: ['Published', 'is-published'],
  changed: ['Published · changes not sent', 'is-changed'],
};

export default function StatusBadge({ status }) {
  const [label, cls] = LABELS[status] || LABELS.draft;
  return <span className={`list-status ${cls}`}>{label}</span>;
}
