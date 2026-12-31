import { Icon } from "./Icon";

interface GroupHeaderProps {
  label: string;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
}

export function GroupHeader({
  label,
  count,
  collapsed,
  onToggle,
}: GroupHeaderProps) {
  return (
    <div className="bases-live-feed-group">
      <button
        type="button"
        className="clickable-icon bases-live-feed-toggle"
        aria-expanded={!collapsed}
        aria-label={`${collapsed ? "Expand" : "Collapse"} group: ${label}`}
        onClick={onToggle}
      >
        <Icon
          name={collapsed ? "lucide-chevron-right" : "lucide-chevron-down"}
        />
      </button>
      <span
        role="heading"
        aria-level={2}
        className="bases-live-feed-group-label"
      >
        {label}
      </span>
      <span className="bases-live-feed-count">
        {count} {count === 1 ? "note" : "notes"}
      </span>
    </div>
  );
}
